import {
  AGENT_KINDS, ASSIGNMENT_TYPES, NEED_NOTES, PROMPT_FIELDS, STATUSES, STATUS_LABEL, attachSession, changeCounts, composePrompt, deadlineDate, detachSession,
  dueInfo, emptyState, focusStep, removeItem, sameRepo, sortAssignments, sortModules, tokenTotals, validate,
} from '../core/model.js';
import {
  collisions, dayNumber, dayString, elapsedSeconds, entriesOfAssignment, entriesOfModule, entriesOfStep, formatDuration, isDay, isoWeek, localDay, startTimer, stopTimer,
} from '../core/time.js';
import { SCALE, chartRange, dayText, ganttView, timeText, weekText } from './gantt.js';
import { LESSON_COLORS } from '../core/timetable.js';
import { placeTimetable, timetableView, weekday } from './timetable.js';
import { commitList, commitView, fileLabel, gitPanel, repoRows, repoSection, repoView, reposView } from './github.js';
import { networkView } from './network.js';
import { language, locale, plural, setLanguage, tr, trMessage } from './i18n.js';
import { markdown } from './markdown.js';
import { confirmDialog, field, formDialog, html, icon, openDialog, toast } from './html.js';

const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
let state = emptyState();
let dataFile = '';
let broken = null; // set when the data file could not be read
let route = { view: 'overview' };
let sortBy = 'deadline';
let promptModule = '';
let draft = null; // the prompt being edited
let draftDirty = false;
const remembered = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let zoom = remembered('zoom', 'month') === 'week' ? 'week' : 'month';
const collapsed = new Set(remembered('collapsed', []));
let hub = {}; // the repository list: data or error, kept until refreshed
let repoFilter = '';
const repoInfo = new Map(); // per repository: data or error
const commitInfo = new Map(); // per "repository@commit": data or error. A commit never changes, so it is kept
const gitInfo = new Map(); // per folder: status or error
const gitBusy = new Map(); // per folder: what is being done right now
let chartPlace = null; // the day at the left edge of the chart and its vertical position; null centres today

/* ---------- Data access ---------- */
async function call(name, arg) {
  const { value, error } = await window.planner[name](arg);
  if (error) throw new Error(error);
  return value;
}
const stamp = () => new Date().toISOString();
const get = (collection, id) => state[collection].find((x) => x.id === id);
let pending = Promise.resolve();

/** Applies a change only after it has been written to disk. Changes run one at a time. */
function commit(change) {
  const run = pending.then(async () => {
    const next = validate(change(structuredClone(state)));
    await call('save', next).catch((e) => { throw new Error(`Not saved. ${e.message}`); });
    state = next;
  });
  pending = run.catch(() => {});
  return run;
}
const put = (collection, item) => commit((s) => {
  const now = stamp();
  const i = s[collection].findIndex((x) => x.id === item.id);
  if (i < 0) s[collection].push({ ...item, createdAt: now, updatedAt: now });
  else s[collection][i] = { ...s[collection][i], ...item, updatedAt: now };
  return s;
});

const agentsOf = (assignmentId) => state.agents.filter((a) => a.assignmentId === assignmentId);
const stepsOf = (key, id) => state.steps.filter((s) => s[key] === id);
const number = (n) => n.toLocaleString(locale());
const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : tr('Not recorded'));
const deadlineText = (a) => {
  const d = deadlineDate(a);
  if (!d) return '';
  return d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + (a.deadlineTime ? `, ${a.deadlineTime}` : '');
};

/* ---------- Shared pieces ---------- */
const status = (s) => html`<span class="status ${s}">${tr(STATUS_LABEL[s])}</span>`;
const nothing = (text = tr('Not recorded')) => html`<span class="nothing">${text}</span>`;
const go = (view, id, label, cls = 'link') => html`<button class="${cls}" data-act="go" data-view="${view}" data-id="${id || ''}">${label}</button>`;
const act = (name, label, { id = '', cls = '', arg = '', aria } = {}) => html`<button class="${cls}" data-act="${name}" data-id="${id}" data-arg="${arg}" ${aria ? html`aria-label="${aria}"` : ''}>${label}</button>`;
const crumbs = (...items) => html`<div class="crumbs">${go('overview', '', tr('Overview'))}${items.map((i) => html`<span>/</span>${i}`)}</div>`;
const empty = (title, text, action) => html`<div class="empty"><h3>${title}</h3><p>${text}</p>${action}</div>`;
const fact = (label, value, src, wide) => html`<div class="${wide ? 'wide' : ''}"><dt>${label}</dt><dd>${value}${src && html`<span class="src">${src}</span>`}</dd></div>`;
const statusSelect = (collection, item) => html`<label class="inline-label">${tr('Status')} <select class="inline" data-change="status" data-arg="${collection}" data-id="${item.id}">${STATUSES.map((s) => html`<option value="${s}" ${s === item.status ? html`selected` : ''}>${tr(STATUS_LABEL[s])}</option>`)}</select></label>`;
const focusText = (steps) => {
  const f = focusStep(steps);
  return f ? html`${f.step.title}<span class="sub">${tr(f.label)}: ${tr(STATUS_LABEL[f.step.status])}</span>` : nothing(tr('No task logged'));
};
const agentSummary = (agents) => {
  if (!agents.length) return '0';
  const parts = Object.entries({ master: ['master'], sub: ['sub-agent'], single: ['single', 'single'] })
    .map(([k, w]) => [agents.filter((a) => a.kind === k).length, w]).filter(([n]) => n).map(([n, w]) => plural(n, ...w));
  return `${agents.length} (${parts.join(', ')})`;
};
const tokenFact = (agents) => {
  const t = tokenTotals(agents);
  return t
    ? fact(tr('Token usage'), tr('{a} in, {b} out', { a: number(t.input + t.cacheWrite), b: number(t.output) }), tr('Imported from Claude Code. Also {n} read from cache. Sub-agent files not included.', { n: number(t.cacheRead) }))
    : fact(tr('Token usage'), nothing(), tr('Import a Claude Code session to add it'));
};
/** Recorded time is always the sum of the time entries. An older hand-entered total is shown apart and never added. */
const timeFact = (entries) => fact(tr('Actual time spent'), entries.length ? timeText(entries) : nothing(), entries.length ? tr('Sum of your time entries') : '');
const targetName = ({ assignmentId, stepId }) => get('assignments', assignmentId).title + (stepId ? ` › ${get('steps', stepId).title}` : '');
const timerButton = (assignmentId, stepId = '', cls = '') => (state.timer?.assignmentId === assignmentId && (state.timer.stepId || '') === stepId
  ? act('stop-timer', tr('Stop timer'), { id: stepId || assignmentId, cls })
  : act('start-timer', tr('Start timer'), { id: assignmentId, arg: stepId, cls }));
const countFacts = (steps) => {
  const c = changeCounts(steps);
  return [
    fact(tr('Revisions'), c.revisions, tr('Existing work changed. Entered by you.')),
    fact(tr('Additions'), c.additions, tr('New work added. Entered by you.')),
  ];
};

function assignmentRow(a, showModule = true) {
  const due = dueInfo(a);
  const agents = agentsOf(a.id);
  const effort = [a.effortHours != null && tr('{n} h planned', { n: number(a.effortHours) }), a.progress != null && tr('{n}% done', { n: number(a.progress) }),
    a.status === 'completed' && `${tr('Actual')}: ${timeText(entriesOfAssignment(state, a.id))}`].filter(Boolean).join(', ');
  return html`<div class="row assignment">
    <div class="due ${due.level}"><b>${trMessage(due.label)}</b><span class="sub">${deadlineText(a)}</span></div>
    <div>${go('assignment', a.id, a.title, 'link name')}<span class="sub">${showModule ? get('modules', a.moduleId).name : tr(ASSIGNMENT_TYPES[a.type] || 'Assignment')}</span></div>
    <div class="focus">${focusText(stepsOf('assignmentId', a.id))}</div>
    <div>${status(a.status)}</div>
    <div class="extra"><span class="sub">${plural(agents.length, 'agent')}</span>${effort && html`<span class="sub">${effort}</span>`}${a.progress != null && html`<progress max="100" value="${a.progress}" aria-label="${tr('Progress')}"></progress>`}</div>
  </div>`;
}

const agentRow = (a) => html`<div class="row agent">
  <div>${go('agent', a.id, a.name, 'link name')}<span class="sub">${tr(AGENT_KINDS[a.kind])}${a.role && `, ${a.role}`}</span></div>
  <div>${focusText(stepsOf('agentId', a.id))}</div>
  <div>${status(a.status)}</div>
  <span class="sub">${(({ revisions, additions }) => `${plural(revisions, 'revision')}, ${plural(additions, 'addition')}`)(changeCounts(stepsOf('agentId', a.id)))}</span>
</div>`;

const promptRow = (p) => {
  const links = [p.moduleId && get('modules', p.moduleId).name, p.assignmentId && get('assignments', p.assignmentId).title, p.agentId && get('agents', p.agentId).name].filter(Boolean);
  return html`<div class="row prompt-row">
    <div>${go('prompt', p.id, p.title, 'link name')}</div>
    <span class="sub">${links.length ? links.join(' / ') : tr('Not linked')}</span>
    <span class="sub">${p.runs?.length ? tr('Sent {n}×', { n: p.runs.length }) : p.source === 'claude-code' ? tr('Imported') : p.handoffs.length ? tr('Copied {n}×', { n: p.handoffs.length }) : tr('Draft')}</span>
    <span class="sub">${dateTime(p.updatedAt)}</span>
  </div>`;
};
const newestFirst = (list) => [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

function promptSection(list, key, id) {
  return html`<section><div class="head"><h2>${tr('Prompt history')}</h2>${act('new-prompt', tr('Write prompt'), { id, arg: key })}</div>
    ${list.length ? html`<div class="list">${newestFirst(list).map(promptRow)}</div>` : empty(tr('No prompts yet'), tr('Prompts you write for this, or import from a Claude Code session, are listed here.'))}</section>`;
}

function workSection(steps, assignmentId, agentId = '') {
  const counter = (s, key, one) => html`<span class="counter">${plural(s[key], one)} ${act('bump', '+1', { id: s.id, arg: key, cls: 'small', aria: tr('{what} +1 for {title}', { what: tr(key === 'revisions' ? tr('Revisions') : tr('Additions')), title: s.title }) })}</span>`;
  return html`<section><div class="head"><h2>${tr('Work log')}</h2>${act('new-step', tr('Log a task'), { id: assignmentId, arg: agentId })}</div>
    ${steps.length ? html`<div class="list">${newestFirst(steps).map((s) => html`<div class="row step">
      <div>${act('edit-step', s.title, { id: s.id, cls: 'link name' })}
        <span class="sub">${s.agentId && !agentId ? `${get('agents', s.agentId).name}, ` : ''}${tr('updated {when}', { when: dateTime(s.updatedAt) })}</span>
        <span class="sub">${s.plannedEnd && `${tr('Planned')}: ${s.plannedStart ? `${dayText(s.plannedStart)} – ` : ''}${dayText(s.plannedEnd)} · `}${!s.plannedEnd && s.durationDays && `${tr('Duration')}: ${plural(s.durationDays, 'day')} · `}${tr('Actual')}: ${timeText(entriesOfStep(state, s.id))}</span>
        ${s.result && html`<p class="result">${s.result}</p>`}
        ${s.files.length ? html`<ul class="files">${s.files.map((f) => html`<li>${f}</li>`)}</ul>` : ''}</div>
      <div class="actions end">${status(s.status)}${s.status !== 'completed' && timerButton(assignmentId, s.id, 'small')}${counter(s, 'revisions', 'revision')}${counter(s, 'additions', 'addition')}</div>
    </div>`)}</div>` : empty(tr('Nothing logged yet'), tr('Log a task to record what is being worked on, its result, changed files, and how much was revised or added.'))}</section>`;
}

function timeSection(assignmentId) {
  const list = entriesOfAssignment(state, assignmentId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return html`<section><div class="head"><h2>${tr('Time entries')}</h2>${act('new-time', tr('Enter time'), { id: assignmentId })}</div>
    ${list.length ? html`<div class="list">${list.map((e) => html`<div class="row step"><div><h3>${dayText(e.date)}: ${formatDuration(e.seconds)}</h3>
      <span class="sub">${e.stepId ? get('steps', e.stepId).title : tr('Without a task')}, ${tr(e.source === 'timer' ? 'Timer' : 'Entered by you')}</span>${e.note && html`<p class="result">${e.note}</p>`}</div>
      <div class="actions">${act('edit-time', tr('Edit'), { id: e.id, cls: 'small' })}${act('delete-time', tr('Delete'), { id: e.id, cls: 'small' })}</div></div>`)}</div>`
      : empty(tr('No time recorded yet'), tr('Start the timer while you work, or enter the time afterwards.'))}</section>`;
}

/* ---------- Views ---------- */
const views = {
  overview() {
    if (!state.modules.length) {
      return html`<h1>${tr('Overview')}</h1><section>${empty(tr('Start with your first module'), tr('A module is a course or subject. Assignments and projects go inside it, and each of those can have its own agents.'), act('new-module', tr('Add module'), { cls: 'primary' }))}</section>`;
    }
    const name = (id) => get('modules', id).name;
    const sorts = { deadline: tr('Deadline'), title: tr('Title'), module: tr('Module'), status: tr('Status') };
    return html`<div class="head"><h1>${tr('Overview')}</h1><div class="actions">${act('new-module', tr('Add module'))}${act('new-assignment', tr('Add assignment'), { cls: 'primary' })}</div></div>
      <section><div class="head"><h2>${tr('Assignments and projects')}</h2><label class="inline-label">${tr('Sort by')} <select class="inline" data-change="sort">${Object.entries(sorts).map(([k, l]) => html`<option value="${k}" ${k === sortBy ? html`selected` : ''}>${l}</option>`)}</select></label></div>
      ${state.assignments.length ? html`<div class="list">${sortAssignments(state.assignments, sortBy, name).map((a) => assignmentRow(a))}</div>` : empty(tr('No assignments yet'), tr('Add one with a deadline and it appears here, nearest deadline first.'), act('new-assignment', tr('Add assignment')))}</section>
      <section><div class="head"><h2>${tr('Modules')}</h2><small>${tr('Alphabetical')}</small></div><div class="modules">${sortModules(state.modules).map((m) => {
        const list = state.assignments.filter((a) => a.moduleId === m.id);
        const agents = list.reduce((n, a) => n + agentsOf(a.id).length, 0);
        return go('module', m.id, html`<span class="badge-icon">${icon(m.icon)}</span><span><b>${m.name}</b><span class="sub">${tr('{list}, {n} completed', { list: plural(list.length, 'assignment'), n: list.filter((a) => a.status === 'completed').length })}</span><span class="sub">${plural(agents, 'agent')}</span></span>`, 'module');
      })}</div></section>`;
  },

  timetable: () => timetableView(state, { act, empty }),

  schedule() {
    const head = (buttons) => html`<div class="head"><h1>${tr('Schedule')}</h1><div class="actions">${buttons}</div></div>`;
    if (!state.modules.length) return html`${head()}<section>${empty(tr('Nothing to schedule yet'), tr('Add a module first. Its assignments and projects then appear here on a timeline.'), act('new-module', tr('Add module'), { cls: 'primary' }))}</section>`;
    if (!state.assignments.length) return html`${head()}<section>${empty(tr('Nothing to schedule yet'), tr('Add an assignment or project with a deadline. It then appears here on a timeline.'), act('new-assignment', tr('Add assignment'), { cls: 'primary' }))}</section>`;
    return html`${head([
      html`<div class="switch" role="group" aria-label="${tr('Zoom')}">${['week', 'month'].map((z) => html`<button data-act="zoom" data-id="" data-arg="${z}" aria-pressed="${z === zoom}">${tr(z === 'week' ? 'Week' : 'Month')}</button>`)}</div>`,
      act('today', tr('Today')), act('new-time', tr('Enter time')), act('new-step', tr('Plan a task'), { cls: 'primary' }),
    ])}${ganttView({ state, zoom, collapsed, act, go })}`;
  },

  github: () => reposView(hub, repoFilter, repoTools()),
  repo: (name) => repoView(name, repoInfo.get(name), repoTools()),
  commit: (id) => commitView(id.split('@')[0], commitInfo.get(id), { act, go, crumbs, fact, empty }),

  module(id) {
    const m = get('modules', id);
    const list = state.assignments.filter((a) => a.moduleId === id);
    const agents = list.flatMap((a) => agentsOf(a.id));
    return html`${crumbs(m.name)}
      <div class="head"><div class="title"><span class="badge-icon">${icon(m.icon)}</span><h1>${m.name}</h1></div>
        <div class="actions">${act('delete', tr('Delete'), { id, arg: 'modules' })}${act('edit-module', tr('Edit'), { id })}${act('new-assignment', tr('Add assignment'), { id, cls: 'primary' })}</div></div>
      ${m.notes && html`<p class="result">${m.notes}</p>`}
      <dl class="facts">${fact(tr('Assignments and projects'), list.length)}${STATUSES.map((s) => fact(tr(STATUS_LABEL[s]), list.filter((a) => a.status === s).length))}${timeFact(entriesOfModule(state, id))}${fact(tr('Agents'), agentSummary(agents))}</dl>
      <section><h2 class="head">${tr('Assignments and projects')}</h2>${list.length ? html`<div class="list">${sortAssignments(list).map((a) => assignmentRow(a, false))}</div>` : empty(tr('No assignments in this module'), tr('Add an assignment or project to start planning it.'))}</section>
      ${promptSection(state.prompts.filter((p) => p.moduleId === id), 'moduleId', id)}`;
  },

  assignment(id) {
    const a = get('assignments', id);
    const m = get('modules', a.moduleId);
    const agents = agentsOf(id).sort((x, y) => (x.kind === 'sub') - (y.kind === 'sub') || x.name.localeCompare(y.name));
    const steps = stepsOf('assignmentId', id);
    const due = dueInfo(a);
    return html`${crumbs(go('module', m.id, m.name), a.title)}
      <div class="head"><h1>${a.title}</h1><div class="actions">${statusSelect('assignments', a)}${a.status !== 'completed' && timerButton(id)}${act('delete', tr('Delete'), { id, arg: 'assignments' })}${act('edit-assignment', tr('Edit'), { id })}</div></div>
      ${a.notes && html`<p class="result">${a.notes}</p>`}
      <dl class="facts">${fact(tr('Type'), tr(ASSIGNMENT_TYPES[a.type] || 'Assignment'))}
        ${fact(tr('Deadline'), html`<span class="due ${due.level}"><b>${trMessage(due.label)}</b></span>`, deadlineText(a))}
        ${fact(tr('Task'), focusText(steps), '', true)}
        ${fact(tr('Progress'), a.progress != null ? `${a.progress}%` : nothing(), a.progress != null && tr('Entered by you'))}
        ${fact(tr('Planned effort'), a.effortHours != null ? `${number(a.effortHours)} h` : nothing(), a.effortHours != null && tr('Entered by you'))}
        ${timeFact(entriesOfAssignment(state, id))}
        ${a.actualHours != null ? fact(tr('Earlier total entered by hand'), `${number(a.actualHours)} h`, tr('Not part of the recorded time')) : ''}
        ${a.plannedStart ? fact(tr('Planned start'), dayText(a.plannedStart), tr('Entered by you')) : ''}
        ${a.status === 'completed' ? fact(tr('Completed'), dateTime(a.completedAt), tr('When you set the status')) : ''}
        ${fact(tr('Agents'), agentSummary(agents))}${countFacts(steps)}${tokenFact(agents)}
      </dl>
      ${Object.entries(NEED_NOTES).map(([k, label]) => html`<section><div class="head"><h2>${tr(label)}</h2>${act('edit-need', a[k] ? tr('Edit note') : tr('Add note'), { id, arg: k })}</div>
        ${a[k] ? html`<div class="list note">${markdown(a[k])}</div>` : empty(tr('Nothing noted yet'), k === 'osNotes' ? tr('Write down which operating system this needs, for example the version and settings.') : tr('Write down which hardware this needs, for example devices, memory or cables.'))}</section>`)}
      <section><div class="head"><h2>${tr('Agents')}</h2>${act('new-agent', tr('Add agent'), { id })}</div>${agents.length ? html`<div class="list">${agents.map(agentRow)}</div>` : empty(tr('No agents yet'), tr('Add a master and its sub-agents, or a single agent. Each one is counted individually.'))}</section>
      ${workSection(steps, id)}
      <section><div class="head"><h2>${tr('Memory log')}</h2>${act('edit-memory', a.memory ? tr('Edit text') : tr('Paste text'), { id })}</div>
        ${a.memory ? html`<div class="list note">${markdown(a.memory)}</div>` : empty(tr('No memory log yet'), tr('Paste a text here, for example a memory note from Claude. It is only stored and shown.'))}</section>
      ${repoSection(a, gitPart(a), { act, go, empty })}
      <section><h2 class="head">${tr('Network plan')}</h2>${networkView(steps, { act, empty })}</section>
      ${timeSection(id)}
      ${promptSection(state.prompts.filter((p) => p.assignmentId === id), 'assignmentId', id)}`;
  },

  agent(id) {
    const g = get('agents', id);
    const a = get('assignments', g.assignmentId);
    const m = get('modules', a.moduleId);
    const steps = stepsOf('agentId', id);
    const sessions = g.sessions || [];
    const files = [...new Set(sessions.flatMap((s) => s.files))];
    return html`${crumbs(go('module', m.id, m.name), go('assignment', a.id, a.title), g.name)}
      <div class="head"><h1>${g.name}</h1><div class="actions">${statusSelect('agents', g)}${act('delete', tr('Delete'), { id, arg: 'agents' })}${act('edit-agent', tr('Edit'), { id })}</div></div>
      <dl class="facts">${fact(tr('Type'), tr(AGENT_KINDS[g.kind]))}${fact(tr('Role'), g.role || nothing())}${fact(tr('Task'), focusText(steps), '', true)}
        ${fact(tr('Completed tasks'), steps.filter((s) => s.status === 'completed').length)}${countFacts(steps)}${tokenFact([g])}</dl>
      <section><div class="head"><h2>${tr('Claude Code sessions')}</h2>${act('import-session', tr('Import session'), { id })}</div>
        ${sessions.length ? html`<div class="list">${sessions.map((s) => html`<div class="row step"><div><h3>${s.title || tr('Untitled session')}</h3>
          <span class="sub">${tr('{prompts}. First entry {first}, last entry {last}. Imported {when}.', { prompts: plural(s.promptCount, 'prompt'), first: dateTime(s.firstAt), last: dateTime(s.lastAt), when: dateTime(s.importedAt) })}</span></div>
          <div class="actions">${act('refresh-session', tr('Refresh'), { id, arg: s.sessionId, cls: 'small' })}${act('unlink-session', tr('Unlink'), { id, arg: s.sessionId, cls: 'small' })}</div></div>`)}</div>`
          : empty(tr('No session linked'), tr('Import a session from this PC to add its prompts, token usage and changed files. The original is only read, never changed.'))}
        ${sessions.length ? html`<div class="list note"><h3>${tr('Changed files')}</h3>${files.length ? html`<ul class="files">${files.map((f) => html`<li>${f}</li>`)}</ul>` : nothing()}<small>${tr("Only files changed with Claude Code's own edit tools. Changes made through terminal commands are not listed.")}</small></div>` : ''}</section>
      ${workSection(steps, a.id, id)}
      ${promptSection(state.prompts.filter((p) => p.agentId === id), 'agentId', id)}`;
  },

  prompts() {
    const list = state.prompts.filter((p) => !promptModule || p.moduleId === promptModule);
    return html`<div class="head"><h1>${tr('Prompts')}</h1><div class="actions">
      <label class="inline-label">${tr('Module')} <select class="inline" data-change="prompt-module"><option value="">${tr('All')}</option>${sortModules(state.modules).map((m) => html`<option value="${m.id}" ${m.id === promptModule ? html`selected` : ''}>${m.name}</option>`)}</select></label>
      ${act('new-prompt', tr('Write prompt'), { cls: 'primary' })}</div></div>
      <p class="muted">${tr('Writing and saving prompts stays on this PC and uses no AI.')}</p>
      <section>${list.length ? html`<div class="list">${newestFirst(list).map(promptRow)}</div>` : empty(tr('No prompts here'), tr('Write a prompt step by step, link it to your work, and copy it when you are ready.'))}</section>`;
  },

  prompt() {
    const p = draft;
    const saved = Boolean(get('prompts', p.id));
    const head = html`${crumbs(go('prompts', '', tr('Prompts')), saved ? get('prompts', p.id).title : tr('New prompt'))}`;
    const buttons = html`${saved ? act('delete', tr('Delete'), { id: p.id, arg: 'prompts' }) : ''}`;
    const handoffs = saved && html`<section><h2 class="head">${tr('Copy history')}</h2>${p.handoffs.length ? html`<div class="list">${[...p.handoffs].reverse().map((h, i) => html`<div class="row step"><div><h3>${tr('Copied for {target}', { target: tr(h.target) })}</h3><span class="sub">${tr('{when}. Whether it was sent is not tracked.', { when: dateTime(h.at) })}</span></div>${act('show-handoff', tr('View text'), { arg: p.handoffs.length - 1 - i, cls: 'small' })}</div>`)}</div>` : html`<p class="muted">${tr('Not copied yet. The exact text is kept here each time you copy it.')}</p>`}</section>`;
    if (p.source === 'claude-code') {
      return html`${head}<div class="head"><h1>${p.title}</h1><div class="actions">${buttons}${act('reuse', tr('Use as new draft'))}${act('handoff', tr('Copy prompt…'))}${act('send', tr('Send to Claude Code…'), { cls: 'primary' })}</div></div>
        <p class="muted">${tr('Imported from Claude Code, {when}. Read-only.', { when: dateTime(p.createdAt) })}</p><pre tabindex="0">${p.text}</pre><div id="runs">${runSection(p.id)}</div>${handoffs}`;
    }
    return html`${head}<div class="head"><h1>${saved ? tr('Edit prompt') : tr('New prompt')}</h1><div class="actions">${buttons}${act('save-prompt', tr('Save'))}${act('handoff', tr('Copy prompt…'))}${act('send', tr('Send to Claude Code…'), { cls: 'primary' })}</div></div>
      <div class="builder"><form id="prompt-form" class="fields">
        ${field({ name: 'title', label: tr('Title'), placeholder: tr('So you can find it again') }, p.title)}
        ${PROMPT_FIELDS.map(([name, label]) => field({ name, label: tr(label), type: 'textarea', rows: name === 'tasks' ? 5 : 3, placeholder: {
          goal: tr('What should be true when this is finished?'), context: tr('Background, existing files, course requirements'), tasks: tr('The steps, and what each should produce'),
          constraints: tr('What to avoid, limits, tools to use'), criteria: tr('How you will check that it is done') }[name] }, p[name]))}
        <div class="field" id="links">${linkFields(p)}</div>
      </form>
      <div class="preview"><h2>${tr('Exact prompt')}</h2><pre id="preview" tabindex="0">${composePrompt(p) || tr('Fill in a field to see the prompt.')}</pre><div id="runs">${runSection(p.id)}</div></div></div>${handoffs}`;
  },

  data() {
    const rows = [
      [tr('Modules, assignments, agents, tasks'), tr('Entered by you'), tr('Saved in your data file.')],
      [tr('Revisions and additions'), tr('Entered by you'), tr('Automatic tracking is unavailable: session files do not reliably show whether a change replaced or added content.')],
      [tr('Planned dates, planned effort, progress'), tr('Entered by you'), tr('Never calculated or moved by the app. Empty values show as “Not recorded”.')],
      [tr('Recorded time'), tr('Timer or entered by you'), tr('The sum of your time entries. A running timer counts once you stop it.')],
      [tr('Past prompts, token usage, changed files'), tr('Imported on request'), tr('Read from a Claude Code session on this PC that you pick. The file format is internal to Claude Code and may change.')],
      [tr('Sub-agent sessions'), tr('Not implemented'), tr('Only main sessions are imported. Add sub-agents by hand.')],
      [tr('Sending directly to Claude Code'), tr('Only after you confirm'), tr('Uses the Claude Code CLI on this PC. It must be installed and signed in. Copying works without it.')],
      [tr('GitHub repositories'), tr('Loaded when you open the GitHub page'), tr('Uses the sign-in of Git on this PC. The planner does not store it. Only the link and the folder are saved with an assignment.')],
      [tr('Mammut and other AI tools'), tr('Copy only'), tr('There is no integration.')],
      [tr('Live sync, sync between devices'), tr('Not implemented'), tr('Imports happen only when you ask. Data stays on this PC.')],
    ];
    return html`<h1>${tr('Data and sources')}</h1>
      <section><h2 class="head">${tr('Your data file')}</h2><div class="list"><div class="row step"><div><ul class="files"><li>${dataFile}</li></ul><span class="sub">${tr('Every change is saved right away. The previous version and one copy per day (last 14 days used) are kept in the backups folder.')}</span></div>
        <div class="actions">${act('show-folder', tr('Open folder'))}${act('export', tr('Export'))}${act('import', tr('Import'))}${act('backups', tr('Restore backup'))}</div></div></div></section>
      <section><h2 class="head">${tr('Where information comes from')}</h2><table><thead><tr><th>${tr('Information')}</th><th>${tr('Source')}</th><th>${tr('Details')}</th></tr></thead><tbody>${rows.map((r) => html`<tr>${r.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></section>`;
  },
};

const RUN_STATUS = { running: 'Claude Code is working', completed: 'Finished', failed: 'Failed', cancelled: 'Stopped', interrupted: 'Interrupted' };
const MODE_LABEL = { plan: 'Read and plan only', acceptEdits: 'May change files in this folder' };

function runSection(promptId) {
  const runs = [...(get('prompts', promptId)?.runs || [])].reverse();
  if (!runs.length) return '';
  return html`<section><h2 class="head">${tr('Claude Code runs')}</h2><div class="list">${runs.map((r) => html`<div class="row step"><div>
    <h3>${tr(RUN_STATUS[r.status])}</h3>
    <span class="sub">${tr('Started {when}', { when: dateTime(r.at) })}${r.endedAt && `, ${tr('ended {when}', { when: dateTime(r.endedAt) })}`}. ${tr(MODE_LABEL[r.mode])}.</span>
    <ul class="files"><li>${r.folder}</li></ul>
    ${r.status === 'interrupted' ? html`<p class="result">${tr('The app closed before the result arrived. Check the folder for changes.')}</p>` : ''}
    ${r.error && html`<p class="result">${trMessage(r.error)}</p>`}${r.result && markdown(r.result)}
    ${r.status === 'completed' || r.status === 'failed' ? html`<span class="sub">${tr('Tokens: {tokens}. Cost: {cost}.', {
      tokens: r.tokens ? tr('{a} in, {b} out', { a: number(r.tokens.input + r.tokens.cacheWrite), b: number(r.tokens.output) }) : tr('Not recorded'),
      cost: r.costUsd != null ? tr('{n} US dollars, estimated by Claude Code', { n: number(r.costUsd) }) : tr('Not recorded') })}
      ${r.denied ? tr('Actions denied for missing permission: {n}.', { n: r.denied }) : ''}</span>` : ''}
    </div><div class="actions">${r.status === 'running' ? act('stop-run', tr('Stop'), { cls: 'small danger' }) : ''}${act('show-run', tr('View prompt'), { id: r.id, arg: promptId, cls: 'small' })}</div></div>`)}</div></section>`;
}

function linkFields(p) {
  const opt = (list, label) => [['', tr('None')], ...list.map((x) => [x.id, x[label]])];
  const assignments = sortAssignments(state.assignments.filter((a) => a.moduleId === p.moduleId));
  return html`${field({ name: 'moduleId', label: tr('Module (optional)'), type: 'select', options: opt(sortModules(state.modules), 'name') }, p.moduleId)}
    ${field({ name: 'assignmentId', label: tr('Assignment (optional)'), type: 'select', options: opt(assignments, 'title') }, p.assignmentId)}
    ${field({ name: 'agentId', label: tr('Agent (optional)'), type: 'select', options: opt(agentsOf(p.assignmentId), 'name') }, p.agentId)}`;
}

function recoveryView() {
  return html`<h1>${tr('Your data could not be loaded')}</h1><p class="muted">${trMessage(broken.error)} ${tr('Nothing has been overwritten. Whatever you choose, the current file is kept in the backups folder.')}</p>
    <section><div class="list">${broken.backups.map((b) => html`<div class="row step"><div><h3>${tr('Backup from {when}', { when: dateTime(b.savedAt) })}</h3><span class="sub">${b.name}</span></div>${act('restore', tr('Restore'), { arg: b.name })}</div>`)}
    <div class="row step"><div><h3>${broken.backups.length ? tr('Other options') : tr('No usable backup was found')}</h3></div><div class="actions">${act('show-folder', tr('Open folder'))}${act('import', tr('Import a file'))}${act('start-empty', tr('Start empty'))}</div></div></div></section>`;
}

/* ---------- Rendering and navigation ---------- */
function render(moved = false) {
  document.documentElement.lang = language();
  const lang = document.querySelector('#lang');
  lang.setAttribute('aria-label', language() === 'de' ? 'Switch to English' : 'Auf Deutsch umschalten');
  lang.innerHTML = html`${['de', 'en'].map((l) => html`<span class="${l === language() ? 'on' : ''}">${l.toUpperCase()}</span>`)}`;
  renderTimer();
  if (broken) { nav.innerHTML = '<strong>Study Planner</strong>'; main.innerHTML = recoveryView(); return; }
  const item = (view, id, ic, label, cls = '') => html`<button class="${cls}" data-act="go" data-view="${view}" data-id="${id}" ${route.view === view && (route.id || '') === id ? html`aria-current="page"` : ''}>${icon(ic)}<span>${label}</span></button>`;
  nav.innerHTML = html`<strong>Study Planner</strong>${item('overview', '', 'home', tr('Overview'))}${item('schedule', '', 'schedule', tr('Schedule'))}${item('timetable', '', 'timetable', tr('Timetable'))}${item('prompts', '', 'prompt', tr('Prompts'))}${item('github', '', 'branch', 'GitHub')}
    <h2>${tr('Modules')}</h2>${sortModules(state.modules).map((m) => item('module', m.id, m.icon, m.name))}
    <button data-act="new-module">${icon('plus')}<span>${tr('Add module')}</span></button>${item('data', '', 'data', tr('Data and sources'), 'last')}`;

  const active = main.contains(document.activeElement) ? document.activeElement : null;
  const selector = active?.dataset.act ? `[data-act="${active.dataset.act}"][data-id="${active.dataset.id}"][data-arg="${active.dataset.arg}"]`
    : active?.dataset.change ? `[data-change="${active.dataset.change}"]` : null;
  main.innerHTML = views[route.view](route.id);
  placeChart();
  placeTimetable(main);
  if (moved) loadRemote();
  if (moved) { main.scrollTop = 0; main.focus(); } else if (selector) main.querySelector(selector)?.focus();
}

const barWidth = (el) => el.clientWidth - el.querySelector('.g-label').offsetWidth;

/** Puts bars where they belong and keeps the visible part of the chart when the page is redrawn. */
function placeChart() {
  const chart = main.querySelector('.gantt');
  if (!chart) return;
  for (const el of chart.querySelectorAll('[data-x], [data-w]')) {
    if (el.dataset.x) el.style.left = `${el.dataset.x}px`;
    if (el.dataset.w) el.style.width = 'label' in el.dataset ? `calc(var(--label) + ${el.dataset.w}px)` : `${el.dataset.w}px`;
  }
  const { start } = chartRange(state, zoom);
  const px = SCALE[zoom];
  chartPlace ??= { day: dayNumber(localDay()) + 0.5 - barWidth(chart) / 2 / px, top: 0 };
  chart.scrollLeft = (chartPlace.day - start) * px;
  chart.scrollTop = chartPlace.top;
  // A scroll event can still arrive after the chart was redrawn, so an old chart is ignored.
  chart.addEventListener('scroll', () => { if (chart.isConnected) chartPlace = { day: start + chart.scrollLeft / px, top: chart.scrollTop }; });
}

/* ---------- Timer ---------- */
const clock = () => {
  const s = Math.max(0, elapsedSeconds(state.timer));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':');
};
function renderTimer() {
  const el = document.querySelector('#timer');
  if (broken || !state.assignments.length) el.innerHTML = '';
  else if (!state.timer) el.innerHTML = act('pick-timer', tr('Start timer'));
  else {
    el.innerHTML = html`<span class="clock" title="${tr('Started {when}', { when: dateTime(state.timer.startedAt) })}">${clock()}</span>${go('assignment', state.timer.assignmentId, targetName(state.timer), 'link target')}
      ${act('stop-timer', tr('Stop'), { cls: 'primary' })}${act('discard-timer', tr('Discard'))}`;
  }
}
let shownDay = localDay();
setInterval(() => {
  const el = document.querySelector('#timer .clock');
  if (el && state.timer) el.textContent = clock();
  // The today line and the deadlines move on at midnight. A prompt being written is left alone.
  if (shownDay !== localDay() && route.view !== 'prompt' && !document.querySelector('dialog[open]')) { shownDay = localDay(); render(); }
}, 1000);

const timerTarget = (value) => {
  const step = get('steps', value);
  return step ? { assignmentId: step.assignmentId, stepId: step.id } : { assignmentId: value, stepId: null };
};
/** Assignments and their tasks in one list. Ids are unique, so the value alone tells which one is meant. */
const targetField = (keep = '', open = false) => {
  const wanted = (x) => !open || x.status !== 'completed' || x.id === keep;
  return { name: 'target', label: tr('Assignment or task'), type: 'select', options: sortAssignments(state.assignments).filter(wanted)
    .flatMap((a) => [[a.id, `${get('modules', a.moduleId).name} / ${a.title}`], ...stepsOf('assignmentId', a.id).filter(wanted).map((s) => [s.id, `${get('modules', a.moduleId).name} / ${a.title} › ${s.title}`])]) };
};

async function beginTimer(target) {
  if (state.timer) {
    if (!await confirmDialog(tr('Switch the timer?'), tr('The timer for “{old}” is stopped and its time is saved. Then it starts for “{next}”.', { old: targetName(state.timer), next: targetName(target) }), tr('Switch'), false)) return;
  }
  await commit((s) => startTimer(s.timer ? stopTimer(s) : s, target));
  render();
}

async function endTimer() {
  const known = new Set(state.timeEntries.map((e) => e.id));
  await commit((s) => stopTimer(s));
  render();
  const added = state.timeEntries.filter((e) => !known.has(e.id));
  toast(added.length ? tr('{time} recorded for “{name}”.', { time: timeText(added), name: targetName(added[0]) }) : tr('Less than one second, so nothing was recorded.'));
}

async function editTime(id, assignmentId) {
  const old = get('timeEntries', id);
  const newId = id || crypto.randomUUID();
  const target = old ? old.stepId || old.assignmentId : assignmentId;
  const minutes = old && Math.floor(old.seconds / 60);
  const done = await formDialog({
    title: old ? tr('Edit time entry') : tr('Enter time'), values: old ? { ...old, target, hours: Math.floor(minutes / 60), minutes: minutes % 60 } : { target, date: localDay() },
    fields: [
      targetField(target), { name: 'date', label: tr('Date'), type: 'date', required: true },
      { name: 'hours', label: tr('Hours'), type: 'number', half: true, max: 24 }, { name: 'minutes', label: tr('Minutes'), type: 'number', half: true },
      { name: 'note', label: tr('Note (optional)'), type: 'textarea', rows: 2 },
    ],
    onSubmit: (v) => {
      if (!isDay(v.date)) throw new Error(tr('{what} is not complete or not valid.', { what: tr('Date') }));
      if (v.date > localDay()) throw new Error(tr('The date is in the future. Only work already done can be recorded.'));
      for (const [k, label] of [['hours', 'Hours'], ['minutes', 'Minutes']]) if (v[k] !== null && (!Number.isInteger(v[k]) || v[k] < 0)) throw new Error(tr('{what} must be a whole number.', { what: tr(label) }));
      const entered = (v.hours || 0) * 60 + (v.minutes || 0);
      // The form has no seconds, so an unchanged duration keeps those the timer measured.
      const seconds = old && entered === minutes ? old.seconds : entered * 60;
      if (!seconds) throw new Error(tr('Enter a duration of at least one minute.'));
      if (seconds > 24 * 3600 && seconds !== old?.seconds) throw new Error(tr('One entry covers one day, so it can have 24 hours at most.'));
      return put('timeEntries', { id: newId, ...timerTarget(v.target), date: v.date, seconds, note: v.note, source: old?.source || 'manual' });
    },
  });
  if (done) render();
}

/** Says how long finished work took, or that nothing was recorded. */
function announceDone(collection, id, before) {
  const item = get(collection, id);
  if (before === 'completed' || item?.status !== 'completed' || collection === 'agents') return;
  const own = collection === 'steps' ? entriesOfStep(state, id) : entriesOfAssignment(state, id);
  const on = state.timer && (collection === 'steps' ? state.timer.stepId : state.timer.assignmentId) === id;
  toast(`${tr('“{name}” completed. Actual time: {time}.', { name: item.title, time: timeText(own) })}${on ? ` ${tr('The timer is still running and not included.')}` : ''}`);
}

async function leaveDraft() {
  if (!draftDirty) return true;
  if (!await confirmDialog(tr('Discard unsaved changes?'), tr('This prompt has changes that are not saved yet.'), tr('Discard changes'))) return false;
  draftDirty = false;
  return true;
}

async function open(view, id = '') {
  if (!await leaveDraft()) return;
  if (view === 'prompt') draft = structuredClone(get('prompts', id));
  route = { view, id };
  render(true);
}

function setState(next) {
  state = next; broken = null; draft = null; draftDirty = false; promptModule = ''; chartPlace = null; route = { view: 'overview' };
  render(true);
}

/* ---------- Forms ---------- */
const statusField = () => ({ name: 'status', label: tr('Status'), type: 'select', half: true, options: Object.entries(STATUS_LABEL).map(([k, l]) => [k, tr(l)]) });
const withCompletion = (next, old) => ({ ...next, completedAt: next.status === 'completed' ? (old?.status === 'completed' ? old.completedAt : stamp()) : null });

async function editModule(id) {
  const old = get('modules', id);
  const newId = id || crypto.randomUUID();
  const done = await formDialog({
    title: old ? tr('Edit module') : tr('Add module'), submit: old ? tr('Save') : tr('Add module'), values: old,
    fields: [{ name: 'name', label: tr('Name'), required: true }, { name: 'icon', label: tr('Icon'), type: 'icons' }, { name: 'notes', label: tr('Notes'), type: 'textarea' }],
    onSubmit: (v) => put('modules', { id: newId, ...v }),
  });
  if (done) old ? render() : open('module', newId);
}

async function editAssignment(id, moduleId) {
  const old = get('assignments', id);
  const newId = id || crypto.randomUUID();
  const done = await formDialog({
    title: old ? tr('Edit assignment') : tr('Add assignment or project'), submit: old ? tr('Save') : tr('Add'), values: old || { moduleId, status: 'not-started' },
    fields: [
      { name: 'title', label: tr('Title'), required: true },
      { name: 'moduleId', label: tr('Module'), type: 'select', half: true, options: sortModules(state.modules).map((m) => [m.id, m.name]) },
      { name: 'type', label: tr('Type'), type: 'select', half: true, options: Object.entries(ASSIGNMENT_TYPES).map(([k, l]) => [k, tr(l)]) },
      { name: 'plannedStart', label: tr('Planned start (optional)'), type: 'date', hint: tr('With a deadline, this becomes a bar in the schedule. Without it, only the deadline is shown.') },
      { name: 'deadline', label: tr('Deadline'), type: 'date', half: true },
      { name: 'deadlineTime', label: tr('Time (optional)'), type: 'time', half: true },
      statusField(),
      { name: 'progress', label: tr('Progress in % (optional)'), type: 'number', max: 100, half: true },
      { name: 'effortHours', label: tr('Planned effort in hours (optional)'), type: 'number', step: 'any', half: true },
      { name: 'notes', label: tr('Notes'), type: 'textarea' },
    ],
    onSubmit: (v) => {
      if (v.deadlineTime && !v.deadline) throw new Error(tr('Add a date for the deadline, or clear the time.'));
      return commit((s) => {
        const now = stamp();
        const i = s.assignments.findIndex((x) => x.id === newId);
        const item = { ...old, id: newId, ...withCompletion(v, old), createdAt: old?.createdAt || now, updatedAt: now };
        if (i < 0) s.assignments.push(item); else s.assignments[i] = item;
        // Linked prompts follow the assignment to its new module.
        for (const p of s.prompts) if (p.assignmentId === newId) p.moduleId = v.moduleId;
        return s;
      });
    },
  });
  if (!done) return;
  if (old) render(); else await open('assignment', newId);
  announceDone('assignments', newId, old?.status);
}

async function editLesson(id, day) {
  const old = get('lessons', id);
  const done = await formDialog({
    title: old ? tr('Edit class') : tr('Add class'), submit: old ? tr('Save') : tr('Add'), extra: old && tr('Delete'),
    values: old ? { ...old, day: String(old.day) } : { day: day || '1', color: 'blue' },
    fields: [
      { name: 'moduleId', label: tr('Module (optional)'), type: 'select', options: [['', tr('None')], ...sortModules(state.modules).map((m) => [m.id, m.name])] },
      { name: 'title', label: tr('Title'), hint: tr('Leave it empty to show the name of the module.') },
      { name: 'day', label: tr('Weekday'), type: 'select', options: [1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), weekday(d)]) },
      { name: 'start', label: tr('Start'), type: 'time', half: true }, { name: 'end', label: tr('End'), type: 'time', half: true },
      { name: 'room', label: tr('Room (optional)'), half: true }, { name: 'teacher', label: tr('Teacher (optional)'), half: true },
      { name: 'color', label: tr('Color'), type: 'colors', options: Object.entries(LESSON_COLORS).map(([k, l]) => [k, tr(l)]) },
      { name: 'note', label: tr('Notes'), type: 'textarea' },
    ],
    onSubmit: (v) => put('lessons', { id: id || crypto.randomUUID(), ...v, moduleId: v.moduleId || null, day: Number(v.day) }),
  });
  if (!done) return;
  if (done === 'extra') {
    if (!await confirmDialog(tr('Delete “{name}”?', { name: old.title || get('modules', old.moduleId).name }), tr('The class is removed from the timetable.'), tr('Delete'))) return;
    await commit((s) => removeItem(s, 'lessons', id));
  }
  render();
}

async function editAgent(id, assignmentId) {
  const old = get('agents', id);
  const newId = id || crypto.randomUUID();
  const done = await formDialog({
    title: old ? tr('Edit agent') : tr('Add agent'), submit: old ? tr('Save') : tr('Add agent'), values: old || { kind: 'single', status: 'not-started' },
    fields: [
      { name: 'name', label: tr('Name'), required: true },
      { name: 'kind', label: tr('Type'), type: 'select', half: true, options: Object.entries(AGENT_KINDS).map(([k, l]) => [k, tr(l)]) }, statusField(),
      { name: 'role', label: tr('Role (optional)'), placeholder: tr('For example: writes the tests') },
    ],
    onSubmit: (v) => put('agents', { id: newId, assignmentId: old?.assignmentId || assignmentId, ...v }),
  });
  if (done) render();
}

async function editStep(id, assignmentId, agentId) {
  const old = get('steps', id);
  const owner = old?.assignmentId || assignmentId;
  if (!owner && !state.assignments.length) return;
  const planned = owner ? [] : [{ name: 'owner', label: tr('Assignment'), type: 'select', options: sortAssignments(state.assignments).map((a) => [a.id, `${get('modules', a.moduleId).name} / ${a.title}`]) }];
  const values = old ? { ...old, days: old.durationDays, agentId: old.agentId || '', files: old.files.join('\n') } : { agentId, status: owner ? 'in-progress' : 'not-started', revisions: 0, additions: 0 };
  const newId = id || crypto.randomUUID();
  const waitsFor = (assignment) => {
    const others = stepsOf('assignmentId', assignment).filter((s) => s.id !== id);
    return html`<legend>${tr('Waits for (network plan)')}</legend>${others.length
      ? others.map((s) => html`<label><input type="checkbox" name="predecessor" value="${s.id}" ${old?.predecessors?.includes(s.id) ? html`checked` : ''}><span>${s.title}</span></label>`)
      : html`<small>${tr('This assignment has no other tasks yet.')}</small>`}`;
  };
  const done = await openDialog({
    title: old ? tr('Edit task') : owner ? tr('Log a task') : tr('Plan a task'), submit: tr('Save'), extra: old && tr('Delete task'),
    body: html`<div class="fields">${[
      { name: 'title', label: tr('Task') }, ...planned, statusField(),
      ...(owner ? [] : [{ name: 'days', label: tr('Duration in days'), type: 'number', half: true, hint: tr('With a start, this sets the end') }]),
      { name: 'plannedStart', label: tr('Planned start (optional)'), type: 'date', half: true }, { name: 'plannedEnd', label: tr('Planned end (optional)'), type: 'date', half: true },
      ...(owner ? [{ name: 'days', label: tr('Duration in days'), type: 'number', half: true, hint: tr('With a start, this sets the end') }] : []),
      owner && { name: 'agentId', label: tr('Agent'), type: 'select', half: true, options: [['', tr('None')], ...agentsOf(owner).map((a) => [a.id, a.name])] },
      { waits: true },
      { name: 'result', label: tr('Result'), type: 'textarea' },
      { name: 'files', label: tr('Changed files'), type: 'textarea', rows: 2, hint: tr('One per line') },
      { name: 'revisions', label: tr('Revisions'), type: 'number', half: true, hint: tr('Existing content changed or replaced') },
      { name: 'additions', label: tr('Additions'), type: 'number', half: true, hint: tr('New content, nothing replaced') },
    ].filter(Boolean).map((f) => (f.waits ? html`<fieldset class="checks">${waitsFor(owner || planned[0].options[0][0])}</fieldset>` : field(f, values[f.name])))}</div>`,
    onReady: (form) => {
      const { plannedStart: from, plannedEnd: to, days } = form.elements;
      let byDays = false; // whichever of end and duration was entered last stays fixed
      const sync = () => {
        const n = Number(days.value);
        if (byDays) { if (isDay(from.value) && Number.isInteger(n) && n > 0) to.value = dayString(dayNumber(from.value) + n - 1); } else {
          const span = isDay(from.value) && isDay(to.value) ? dayNumber(to.value) - dayNumber(from.value) + 1 : 0;
          if (span > 0) days.value = span;
        }
      };
      form.addEventListener('input', (e) => { if (e.target === days || e.target === to) byDays = e.target === days; if ([from, to, days].includes(e.target)) sync(); });
      sync();
      form.elements.owner?.addEventListener('change', (e) => { form.querySelector('.checks').innerHTML = waitsFor(e.target.value); });
    },
    onSubmit: async (form, button) => {
      if (button === 'extra') return 'delete';
      const v = Object.fromEntries(new FormData(form));
      if (!v.title.trim()) throw new Error('Task is required.');
      const count = (k, label) => {
        const n = Number(v[k]);
        if (form.elements[k].validity.badInput || !Number.isInteger(n) || n < 0) throw new Error(tr('{what} must be a whole number.', { what: label }));
        return n;
      };
      for (const [k, label] of [['plannedStart', 'Planned start'], ['plannedEnd', 'Planned end']]) {
        if (form.elements[k].validity.badInput || (v[k] && !isDay(v[k]))) throw new Error(tr('{what} is not complete or not valid.', { what: tr(label) }));
      }
      if (form.elements.days.validity.badInput || (v.days && !(Number.isInteger(Number(v.days)) && Number(v.days) > 0))) throw new Error(tr('The duration must be a whole number of days, at least 1.'));
      if (v.plannedStart && !v.plannedEnd && v.days) v.plannedEnd = dayString(dayNumber(v.plannedStart) + Number(v.days) - 1);
      await put('steps', { id: newId, assignmentId: owner || v.owner, title: v.title.trim(), status: v.status, agentId: v.agentId || null, plannedStart: v.plannedStart, plannedEnd: v.plannedEnd, durationDays: v.days ? Number(v.days) : null,
        predecessors: new FormData(form).getAll('predecessor'), result: v.result.trim(),
        files: v.files.split('\n').map((f) => f.trim()).filter(Boolean), revisions: count('revisions', tr('Revisions')), additions: count('additions', tr('Additions')) });
    },
  });
  if (!done) return;
  if (done === 'delete') {
    const spent = entriesOfStep(state, id).length > 0 || state.timer?.stepId === id;
    if (!await confirmDialog(tr('Delete “{name}”?', { name: old.title }), spent ? tr('Its recorded time stays on the assignment.') : tr('The task is removed from the work log, the schedule and the network plan.'), tr('Delete'))) return;
    await commit((s) => removeItem(s, 'steps', id));
  }
  render();
  announceDone('steps', newId, old?.status);
}

/* ---------- Prompts ---------- */
async function newPrompt(key, id, from = {}) {
  if (!await leaveDraft()) return;
  const links = { moduleId: null, assignmentId: null, agentId: null };
  if (key) links[key] = id;
  if (links.agentId) links.assignmentId = get('agents', id).assignmentId;
  if (links.assignmentId) links.moduleId = get('assignments', links.assignmentId).moduleId;
  draft = { id: crypto.randomUUID(), source: 'manual', lang: language(), title: '', handoffs: [], ...links, ...from };
  draftDirty = Boolean(from.tasks);
  route = { view: 'prompt', id: draft.id };
  render(true);
}

async function savePrompt() {
  if (draft.source !== 'claude-code') {
    if (!composePrompt(draft)) throw new Error(tr('Fill in at least one field first.'));
    draft.title = draft.title.trim() || PROMPT_FIELDS.map(([k]) => draft[k]?.trim()).find(Boolean).split('\n')[0].slice(0, 80);
  }
  // Runs are written on their own when they finish, so an older copy here must not replace them.
  const { runs, ...rest } = draft;
  await put('prompts', rest);
  draft = structuredClone(get('prompts', draft.id));
  draftDirty = false;
}

async function handoff() {
  if (draftDirty || !get('prompts', draft.id)) await savePrompt();
  render();
  const text = composePrompt(draft);
  const targets = ['Claude Code', 'Mammut', 'another AI tool'];
  const label = (x) => tr(x)[0].toUpperCase() + tr(x).slice(1);
  const done = await openDialog({
    title: tr('Copy this prompt'), wide: true, submit: tr('Copy prompt'), extra: tr('Copy and open Claude Code'),
    body: html`<div class="field"><label for="f-target">${tr('For')}</label><select id="f-target" name="target">${targets.map((x) => html`<option value="${x}">${label(x)}</option>`)}</select></div>
      <div class="field"><label>${tr('Exact text to be copied')}</label><pre tabindex="0">${text}</pre></div>
      <p class="muted" id="handoff-note"></p>`,
    onReady: (form) => {
      const sync = () => {
        const claude = form.elements.target.value === 'Claude Code';
        form.querySelector('[value=extra]').hidden = !claude;
        form.querySelector('#handoff-note').textContent = tr('Copying sends nothing. You paste the text yourself.') + (claude ? ` ${tr('The second option also opens claude.ai/code in your browser.')}` : '');
      };
      form.addEventListener('change', sync); sync();
    },
    onSubmit: async (form, button) => {
      const openClaude = button === 'extra';
      const target = form.elements.target.value;
      await call('handoff', { text, openClaude });
      draft.handoffs.push({ at: stamp(), target, text });
      try { await savePrompt(); } catch (e) {
        draft.handoffs.pop();
        throw new Error(`The prompt was copied, but its history entry failed. ${e.message}`);
      }
      return openClaude ? tr('Copied. Paste it into Claude Code to send it.') : tr('Copied. Paste it where you need it.');
    },
  });
  if (done) { render(); toast(done); }
}

/* ---------- Direct handoff to the Claude Code CLI ---------- */
const refreshRuns = () => { const el = document.querySelector('#runs'); if (el && draft) el.innerHTML = runSection(draft.id); };

async function claudeReady() {
  for (;;) {
    const info = await call('claudeStatus');
    if (info.installed && info.loggedIn) return info;
    const again = await openDialog({
      title: info.installed ? tr('Sign in to Claude Code first') : tr('Claude Code is not installed'), wide: true, submit: tr('Check again'),
      body: html`<p>${tr('Run this in PowerShell yourself, then check again. The app does not install anything or handle your sign-in.')}</p>
        ${info.installed ? '' : html`<div class="field"><label>${tr('Install')}</label><pre tabindex="0">irm https://claude.ai/install.ps1 | iex</pre></div>`}
        <div class="field"><label>${tr('Sign in')}</label><pre tabindex="0">& "${info.file || '$env:USERPROFILE\\.local\\bin\\claude.exe'}" auth login</pre></div>
        <p class="muted">${tr('You need a paid Claude plan or a Console account. Until then you can copy the prompt.')}</p>`,
    });
    if (!again) return null;
  }
}

async function sendToClaude() {
  if (draftDirty || !get('prompts', draft.id)) await savePrompt();
  render();
  if (state.prompts.some((p) => p.runs?.some((r) => r.status === 'running'))) throw new Error('Claude Code is already working on a prompt. Wait for it or stop it first.');
  const info = await claudeReady();
  if (!info) return;
  const { id: promptId, assignmentId } = draft;
  const text = composePrompt(draft);
  // Suggest the folder last used for this prompt or its assignment.
  const last = state.prompts.filter((p) => p.id === promptId || (assignmentId && p.assignmentId === assignmentId)).flatMap((p) => p.runs || []).sort((a, b) => b.at.localeCompare(a.at))[0];
  let folder = last?.folder || '';
  const methods = { 'claude.ai': 'your Claude plan', api_key: 'an API key, billed by usage' };
  const run = await openDialog({
    title: tr('Send to Claude Code?'), wide: true, submit: tr('Send and start'), guard: false,
    body: html`<div class="field"><label>${tr('Project folder')}</label><div class="actions"><span id="folder" class="files"></span><button type="button" id="pick-folder">${tr('Choose folder')}</button></div></div>
      ${field({ name: 'mode', label: tr('Allowed actions'), type: 'select', options: Object.entries(MODE_LABEL).map(([k, l]) => [k, tr(l)]) }, 'plan')}
      <div class="field"><label>${tr('Exact text to be sent')}</label><pre tabindex="0">${text}</pre></div>
      <p id="mode-note"></p>
      <p class="muted">${tr('This starts Claude Code and uses tokens. Signed in with: {method}.', { method: methods[info.method] ? tr(methods[info.method]) : info.method || tr('Unknown') })} ${tr('Only choose a folder you trust: its hooks and MCP servers run without another question.')}</p>`,
    onReady: (form) => {
      const show = () => {
        form.querySelector('#folder').textContent = folder || tr('No folder chosen');
        form.querySelector('#mode-note').textContent = form.elements.mode.value === 'plan'
          ? tr('Claude Code reads the folder and answers, but does not edit files.')
          : tr('Claude Code can create, change and delete files in this folder without asking again. Other commands are denied unless your Claude Code settings allow them.');
      };
      form.querySelector('#pick-folder').addEventListener('click', () => guard(async () => { folder = await call('chooseFolder', folder) || folder; form.querySelector('.form-error').textContent = ''; show(); }));
      form.addEventListener('change', show); show();
    },
    onSubmit: async (form) => {
      const job = { text, folder, mode: form.elements.mode.value };
      const id = await call('startRun', job);
      try {
        await commit((s) => { const p = s.prompts.find((x) => x.id === promptId); (p.runs ??= []).push({ id, ...job, at: stamp(), status: 'running' }); return s; });
      } catch (e) { await call('cancelRun'); throw e; }
      return id;
    },
  });
  if (!run) return;
  refreshRuns();
  toast(tr('Sent. The result will appear on this prompt.'));
  const result = await call('waitRun', run);
  await commit((s) => {
    const entry = s.prompts.flatMap((p) => p.runs || []).find((r) => r.id === run);
    if (entry) Object.assign(entry, result, { endedAt: stamp() });
    return s;
  });
  refreshRuns();
  toast(tr({ completed: 'Claude Code has finished.', failed: 'Claude Code could not finish the prompt.', cancelled: 'Claude Code was stopped.' }[result.status]), result.status === 'failed');
}

/* ---------- GitHub and Git ---------- */
const gitPart = (a) => gitPanel(a, gitInfo.get(a.repoFolder), gitBusy.get(a.repoFolder), { act, go, fact });
const shows = (view, id = '') => !broken && route.view === view && (route.id || '') === id;

/** Loads what the opened page needs. Lists from GitHub are kept, the state of a folder is always read again. */
function loadRemote() {
  if (shows('github') && !hub.data && !hub.error) guard(loadRepos);
  if (route.view === 'repo' && !repoInfo.has(route.id)) guard(() => loadRepo(route.id));
  if (route.view === 'commit' && !commitInfo.get(route.id)?.data) guard(() => loadCommit(route.id));
  if (route.view === 'assignment') guard(() => readGit(route.id));
}
async function loadRepos() {
  if (hub.loading) return hub.loading;
  const loading = call('githubRepos').then((data) => ({ data, at: stamp() }), (e) => ({ error: e.message }));
  hub = { loading };
  if (shows('github')) render();
  hub = await loading;
  if (shows('github')) render();
}
async function loadRepo(name) {
  repoInfo.delete(name);
  if (shows('repo', name)) render();
  repoInfo.set(name, await call('githubRepo', name).then((data) => ({ data }), (e) => ({ error: e.message })));
  if (shows('repo', name)) render();
}
async function loadCommit(key) {
  const [repo, id] = key.split('@');
  commitInfo.delete(key);
  if (shows('commit', key)) render();
  commitInfo.set(key, await call('githubCommit', { repo, id }).then((data) => ({ data }), (e) => ({ error: e.message })));
  if (shows('commit', key)) render();
}
async function olderCommits(name) {
  const { data } = repoInfo.get(name);
  if (data.loading) return;
  data.loading = true;
  try {
    const next = await call('githubCommits', { repo: name, page: data.page + 1 });
    // A commit uploaded in the meantime moves the pages, so known ones are left out.
    const known = new Set(data.commits.map((c) => c.sha));
    Object.assign(data, { page: next.page, more: next.more, commits: [...data.commits, ...next.commits.filter((c) => !known.has(c.sha))] });
  } finally { data.loading = false; }
  if (shows('repo', name)) render();
}
function paintGit(folder) {
  const a = route.view === 'assignment' && get('assignments', route.id);
  const el = document.querySelector('#git');
  if (!el || a?.repoFolder !== folder) return;
  const next = gitPart(a);
  // Compared as text, so an unchanged state does not take the focus away from a button.
  if (el.dataset.shown !== String(next)) { el.innerHTML = next; el.dataset.shown = next; }
}
async function readGit(id) {
  const folder = get('assignments', id)?.repoFolder;
  if (!folder) return null;
  const info = await call('gitStatus', folder).catch((e) => ({ error: e.message }));
  gitInfo.set(folder, info);
  paintGit(folder);
  return info;
}
/** Reads the state again right before something is confirmed. */
async function freshGit(id) {
  const info = await readGit(id);
  if (info.error) throw new Error(info.error);
  const { repo } = get('assignments', id);
  if (repo && info.repo && !sameRepo(repo, info.repo)) throw new Error(tr('This folder belongs to {a}, not to {b}.', { a: info.repo, b: repo }));
  return info;
}
async function whileBusy(id, text, run) {
  const { repoFolder: folder } = get('assignments', id);
  if (gitBusy.has(folder)) throw new Error('Git is still working in this folder.');
  gitBusy.set(folder, text);
  paintGit(folder);
  try { await run(folder); } finally { gitBusy.delete(folder); await readGit(id); }
}

async function linkRepo(id) {
  if (!hub.data) await loadRepos();
  if (hub.error) throw new Error(hub.error);
  if (!hub.data.repos.length) throw new Error(tr('There are no repositories in your GitHub account yet.'));
  const done = await formDialog({
    title: tr('Link repository'), submit: tr('Link'),
    fields: [{ name: 'repo', label: tr('Repository'), type: 'select', options: hub.data.repos.map((r) => [r.name, r.name]), hint: tr('This only saves the link. Nothing is changed on GitHub.') }],
    onSubmit: (v) => put('assignments', { id, repo: v.repo, repoFolder: null }),
  });
  if (done) render();
}

const withRepo = (name) => sortAssignments(state.assignments.filter((a) => sameRepo(a.repo, name)));
const repoTools = () => ({ act, go, crumbs, fact, empty, withRepo, modules: sortModules(state.modules) });

/** Creates a project for a repository inside the chosen module. Everything else can be filled in later. */
async function repoToModule(repo, moduleId) {
  const title = repo.split('/')[1];
  await commit((s) => {
    if (s.assignments.some((a) => a.moduleId === moduleId && sameRepo(a.repo, repo))) return s;
    const now = stamp();
    s.assignments.push({ id: crypto.randomUUID(), title, moduleId, type: 'project', deadline: '', deadlineTime: '', status: 'not-started', progress: null, effortHours: null, notes: '', completedAt: null, repo, repoFolder: null, createdAt: now, updatedAt: now });
    return s;
  });
  render();
  toast(tr('“{name}” now belongs to the module “{module}”.', { name: title, module: get('modules', moduleId).name }));
}

async function linkAssignment(repo) {
  const list = sortAssignments(state.assignments);
  if (!list.length) throw new Error(tr('Add an assignment first.'));
  let target;
  const done = await formDialog({
    title: tr('Link to an assignment'), submit: tr('Link'),
    fields: [{ name: 'id', label: tr('Assignment'), type: 'select', options: list.map((a) => [a.id, `${get('modules', a.moduleId).name} / ${a.title}${a.repo ? ` (${a.repo})` : ''}`]), hint: tr('A repository already linked there is replaced. Its files stay as they are.') }],
    onSubmit: (v) => { target = v.id; const old = get('assignments', v.id); return put('assignments', { id: v.id, repo, repoFolder: sameRepo(old.repo, repo) ? old.repoFolder : null }); },
  });
  if (done) await open('assignment', target);
}

async function chooseGitFolder(id) {
  const old = get('assignments', id);
  const folder = await call('chooseFolder', old.repoFolder);
  if (!folder) return;
  const info = await call('gitStatus', folder);
  if (old.repo && !info.repo) throw new Error('This folder is not connected to a GitHub repository.');
  if (old.repo && !sameRepo(old.repo, info.repo)) throw new Error(tr('This folder belongs to {a}, not to {b}.', { a: info.repo, b: old.repo }));
  await put('assignments', { id, repo: old.repo || info.repo, repoFolder: info.folder });
  gitInfo.set(info.folder, info);
  render();
}

let cloning = false;
async function cloneRepo(id) {
  const { repo } = get('assignments', id);
  if (cloning) throw new Error(tr('A repository is already being copied.'));
  const parent = await call('chooseFolder');
  if (!parent) return;
  if (!await confirmDialog(tr('Copy the repository to this PC?'), tr('{repo} is downloaded into a new folder inside {parent}.', { repo, parent }), tr('Copy to this PC'), false)) return;
  cloning = true;
  try {
    toast(tr('Copying {repo}. This can take a while.', { repo }));
    const folder = await call('gitClone', { repo, parent });
    if (!sameRepo(get('assignments', id)?.repo, repo)) return;
    await put('assignments', { id, repoFolder: folder });
    if (shows('assignment', id)) { render(); await readGit(id); }
    toast(tr('Copied to {folder}.', { folder }));
  } finally { cloning = false; }
}

async function commitFiles(id) {
  const info = await freshGit(id);
  if (!info.files.length) throw new Error(tr('There is nothing to commit.'));
  const done = await openDialog({
    title: tr('Commit changes'), wide: true, submit: tr('Commit'),
    body: html`${field({ name: 'message', label: tr('What did you change?'), placeholder: tr('For example: adds the search') })}
      <fieldset class="checks tall"><legend>${tr('Files in this commit')}</legend>${info.files.map((f) => html`<label><input type="checkbox" name="file" value="${f.path}" checked><span>${fileLabel(f)}</span></label>`)}</fieldset>
      <p class="muted">${tr('A commit is saved on this PC only. Check that no passwords or private files are ticked before you upload it later.')}</p>`,
    onSubmit: async (form) => {
      await call('gitCommit', { folder: info.folder, message: form.elements.message.value, files: new FormData(form).getAll('file') });
      await readGit(id); // before the dialog closes, so the page never shows the old state
    },
  });
  if (done) toast(tr('Committed on this PC.'));
}

async function pushCommits(id) {
  const info = await freshGit(id);
  const isPrivate = await call('githubIsPrivate', info.repo);
  const done = await openDialog({
    title: tr('Upload to GitHub?'), wide: true, submit: tr('Upload'),
    body: html`<dl class="facts">${fact(tr('Repository'), info.repo)}${fact(tr('Branch'), info.branch)}${fact(tr('Visibility'), isPrivate ? tr('Private') : tr('Public'))}</dl>
      ${isPrivate ? '' : html`<p class="notice"><b>${tr('This repository is public. Everyone can see what you upload.')}</b></p>`}
      ${info.waiting.length ? html`<h3>${plural(info.ahead, 'commit')}</h3>${commitList(info.waiting)}` : html`<p>${tr('The branch is created on GitHub. It has no new commits.')}</p>`}
      ${info.ahead > info.waiting.length ? html`<p class="muted">${tr('And {n} more.', { n: info.ahead - info.waiting.length })}</p>` : ''}
      ${info.files.length ? html`<p class="muted">${tr('Files that are not committed yet are not uploaded.')}</p>` : ''}`,
    onSubmit: async () => {
      await call('gitPush', { folder: info.folder, repo: info.repo, branch: info.branch, head: info.head });
      repoInfo.clear();
      await readGit(id);
    },
  });
  if (done) toast(tr('Uploaded to GitHub.'));
}

/* ---------- Claude Code import ---------- */
async function importSession(agentId) {
  const sessions = await call('listSessions');
  if (!sessions.length) {
    await openDialog({ title: tr('No sessions found'), cancel: tr('Close'), body: html`<p>${tr('There are no Claude Code sessions stored on this PC. You can still log tasks and write prompts by hand.')}</p>` });
    return;
  }
  let picked = null;
  await openDialog({
    title: tr('Import a Claude Code session'), submit: tr('Preview'), wide: true,
    body: html`${field({ name: 'key', label: tr('Session'), type: 'select', options: sessions.map((s) => [s.key, `${s.title || tr('Untitled session')} (${plural(s.promptCount, 'prompt')}, ${dateTime(s.lastAt)})`]) })}<p class="muted">${tr("Sessions are read from Claude Code's folder on this PC. Nothing is uploaded.")}</p>`,
    onSubmit: async (form) => { picked = await call('readSession', form.elements.key.value); picked.key = form.elements.key.value; },
  });
  if (!picked) return;
  const t = picked.tokens;
  const done = await openDialog({
    title: tr('Import this session?'), submit: tr('Import'), wide: true,
    body: html`<dl class="facts">${fact(tr('Session'), picked.title || nothing(tr('Untitled')), '', true)}${fact(tr('Prompts'), picked.prompts.length)}${fact(tr('Changed files'), picked.files.length || nothing())}
      ${fact(tr('Token usage'), t ? tr('{a} in, {b} out', { a: number(t.input + t.cacheWrite), b: number(t.output) }) : nothing(), t && tr('{n} read from cache', { n: number(t.cacheRead) }))}</dl>
      ${picked.prompts.length ? html`<div class="field"><label>${tr('Prompts to be saved in your data file')}</label><pre tabindex="0">${picked.prompts.map((p) => p.text).join('\n\n———\n\n')}</pre></div>` : ''}
      ${picked.skippedLines ? html`<p class="muted">${tr('{lines} could not be read and will be left out.', { lines: plural(picked.skippedLines, 'line') })}</p>` : ''}
      <p class="muted">${tr('Revisions and additions cannot be detected reliably. Enter them in the work log.')}</p>`,
    onSubmit: () => commit((s) => attachSession(s, agentId, picked)),
  });
  if (done) { render(); toast(tr('Session imported.')); }
}

/* ---------- Actions ---------- */
const actions = {
  go: (id, _, el) => open(el.dataset.view, id),
  'new-module': () => editModule(), 'edit-module': (id) => editModule(id),
  'new-assignment': (id) => editAssignment(null, id), 'edit-assignment': (id) => editAssignment(id),
  'new-agent': (id) => editAgent(null, id), 'edit-agent': (id) => editAgent(id),
  'new-step': (id, agentId) => editStep(null, id, agentId), 'edit-step': (id) => editStep(id),
  zoom(_, next) {
    // Whatever is in the middle stays in the middle.
    const half = barWidth(main.querySelector('.gantt')) / 2;
    chartPlace.day += half / SCALE[zoom] - half / SCALE[next];
    zoom = next;
    localStorage.setItem('zoom', JSON.stringify(zoom));
    render();
  },
  today: () => { chartPlace = null; render(); },
  'toggle-row': (id) => { if (!collapsed.delete(id)) collapsed.add(id); localStorage.setItem('collapsed', JSON.stringify([...collapsed])); render(); },
  collision(_, monday) {
    const week = collisions(state.assignments).find((w) => w.monday === Number(monday));
    const modules = sortModules([...new Set(week.assignments.map((a) => a.moduleId))].map((id) => get('modules', id)));
    return openDialog({
      title: tr('Week {n}: deadlines from {count} modules', { n: isoWeek(week.monday), count: week.moduleCount }), cancel: tr('Close'),
      body: html`<p class="muted">${weekText(week.monday)}. ${tr('This is only a notice. No dates are changed.')}</p>
        ${modules.map((m) => html`<div class="clash-list"><h3>${m.name}</h3><ul>${week.assignments.filter((a) => a.moduleId === m.id).map((a) => html`<li><span>${a.title}</span><span class="sub">${deadlineText(a)}</span></li>`)}</ul></div>`)}`,
    });
  },
  async 'edit-memory'(id) {
    const done = await formDialog({
      title: tr('Memory log'), values: get('assignments', id),
      fields: [{ name: 'memory', label: tr('Text'), type: 'textarea', rows: 14, hint: tr('To replace the old text, select it all and paste the new one. An empty field removes it.') }],
      onSubmit: (v) => put('assignments', { id, ...v }),
    });
    if (done) render();
  },
  async 'edit-need'(id, key) {
    const done = await formDialog({
      title: tr(NEED_NOTES[key]), values: get('assignments', id),
      fields: [{ name: key, label: tr('Notes'), type: 'textarea', rows: 10, hint: tr('An empty field removes the note.') }],
      onSubmit: (v) => put('assignments', { id, ...v }),
    });
    if (done) render();
  },
  'new-lesson': (_, day) => editLesson(null, day), 'edit-lesson': (id) => editLesson(id),
  async 'toggle-weekend'() { await commit((s) => ({ ...s, showWeekend: !s.showWeekend })); render(); },
  'new-time': (id) => editTime(null, id), 'edit-time': (id) => editTime(id),
  async 'delete-time'(id) {
    const e = get('timeEntries', id);
    if (!await confirmDialog(tr('Delete this time entry?'), `${dayText(e.date)}: ${formatDuration(e.seconds)}, ${targetName(e)}`, tr('Delete'))) return;
    await commit((s) => removeItem(s, 'timeEntries', id));
    render();
  },
  'start-timer': (assignmentId, stepId) => beginTimer({ assignmentId, stepId: stepId || null }),
  async 'pick-timer'() {
    const f = targetField('', true);
    if (!f.options.length) throw new Error(tr('All assignments are completed. Reopen one or add a new one first.'));
    let target;
    await formDialog({ title: tr('Start timer'), submit: tr('Start timer'), fields: [f], onSubmit: (v) => { target = timerTarget(v.target); } });
    if (target) await beginTimer(target);
  },
  'stop-timer': endTimer,
  async 'discard-timer'() {
    if (!await confirmDialog(tr('Discard the running timer?'), tr('The time since {when} is not recorded.', { when: dateTime(state.timer.startedAt) }), tr('Discard'))) return;
    await commit((s) => ({ ...s, timer: null }));
    render();
  },
  async bump(id, key) {
    await commit((s) => { const x = s.steps.find((y) => y.id === id); x[key] += 1; return s; });
    render();
  },
  async delete(id, collection) {
    const item = get(collection, id);
    const text = {
      modules: () => { const list = state.assignments.filter((a) => a.moduleId === id); return tr('This also deletes {a} and {b} with their work logs. Prompts are kept.', { a: plural(list.length, 'assignment'), b: plural(list.reduce((n, a) => n + agentsOf(a.id).length, 0), 'agent') }); },
      assignments: () => tr('This also deletes {a} and {b}. Prompts are kept.', { a: plural(agentsOf(id).length, 'agent'), b: plural(stepsOf('assignmentId', id).length, 'logged task') }),
      agents: () => tr('Linked session data such as token usage is removed. Its logged tasks stay on the assignment, and prompts are kept.'),
      prompts: () => tr('The prompt and its copy history are deleted.'),
    }[collection]();
    const lost = collection === 'modules' ? entriesOfModule(state, id) : collection === 'assignments' ? entriesOfAssignment(state, id) : [];
    const timed = state.timer && [state.timer.assignmentId, get('assignments', state.timer.assignmentId).moduleId].includes(id);
    const more = [lost.length && tr('Recorded time that is deleted too: {time}.', { time: timeText(lost) }), timed && tr('The running timer is discarded.'),
      collection === 'modules' && state.lessons.some((l) => l.moduleId === id) && tr('Its classes stay in the timetable.')].filter(Boolean);
    if (!await confirmDialog(tr('Delete “{name}”?', { name: item.name || item.title }), [text, ...more].join(' '), tr('Delete'))) return;
    await commit((s) => removeItem(s, collection, id));
    draftDirty = false;
    if (promptModule === id) promptModule = '';
    const parent = { modules: ['overview'], assignments: ['module', item.moduleId], agents: ['assignment', item.assignmentId], prompts: ['prompts'] }[collection];
    await open(...parent);
  },
  'new-prompt': (id, key) => newPrompt(key, id),
  reuse: () => newPrompt('', '', { tasks: draft.text, title: draft.title, moduleId: draft.moduleId, assignmentId: draft.assignmentId, agentId: draft.agentId }),
  async 'save-prompt'() { await savePrompt(); render(); toast(tr('Prompt saved.')); },
  handoff,
  send: sendToClaude,
  'stop-run': () => call('cancelRun'),
  'show-run': (id, promptId) => openDialog({ title: tr('Prompt sent to Claude Code'), wide: true, cancel: tr('Close'), body: html`<pre tabindex="0">${get('prompts', promptId).runs.find((r) => r.id === id).text}</pre>` }),
  'show-handoff': (_, i) => openDialog({ title: tr('Copied for {target}', { target: tr(draft.handoffs[i].target) }), wide: true, cancel: tr('Close'), body: html`<pre tabindex="0">${draft.handoffs[i].text}</pre>` }),
  'import-session': importSession,
  async 'refresh-session'(agentId, sessionId) {
    const { key } = get('agents', agentId).sessions.find((s) => s.sessionId === sessionId);
    const fresh = await call('readSession', key).catch(() => { throw new Error(tr('The original session file is no longer available. Your imported copy is unchanged.')); });
    await commit((s) => attachSession(s, agentId, { ...fresh, key }));
    render(); toast(tr('Session refreshed.'));
  },
  async 'unlink-session'(agentId, sessionId) {
    if (!await confirmDialog(tr('Unlink this session?'), tr('Its token usage, file list and imported prompts are removed from the planner. The original session is not touched.'), tr('Unlink'))) return;
    await commit((s) => detachSession(s, agentId, sessionId));
    render();
  },
  'reload-repos': loadRepos, 'reload-repo': loadRepo, 'reload-commit': () => loadCommit(route.id), 'older-commits': olderCommits, 'open-github': (repo) => call('openOnGithub', repo),
  'link-repo': linkRepo, 'link-assignment': linkAssignment, 'repo-to-module': repoToModule, 'git-folder': chooseGitFolder, 'git-clone': cloneRepo,
  'git-commit': commitFiles, 'git-push': pushCommits, 'git-refresh': readGit,
  'open-folder': (id) => call('openFolder', get('assignments', id).repoFolder),
  async 'git-fetch'(id) {
    await whileBusy(id, 'Asking GitHub for news…', async (folder) => { await freshGit(id); await call('gitFetch', folder); });
    toast(tr('Checked. The numbers are up to date.'));
  },
  async 'git-pull'(id) {
    let before;
    await whileBusy(id, 'Getting changes from GitHub…', async (folder) => { before = (await freshGit(id)).head; await call('gitPull', folder); });
    const { head } = gitInfo.get(get('assignments', id).repoFolder);
    toast(head === before ? tr('Nothing new. You already have the latest version.') : tr('The changes from GitHub are now on this PC.'));
  },
  async 'unlink-repo'(id) {
    if (!await confirmDialog(tr('Unlink this repository?'), tr('Only the link in the planner is removed. The folder and GitHub stay as they are.'), tr('Unlink'), false)) return;
    await put('assignments', { id, repo: null, repoFolder: null });
    render();
  },
  'show-folder': () => call('showDataFolder'),
  async export() { const file = await call('exportData', state); if (file) toast(tr('Exported to {file}', { file })); },
  async import() {
    if (!broken && !await confirmDialog(tr('Replace all data?'), tr('The file you choose replaces everything in the planner. Your current data is kept in the backups folder.'), tr('Choose file'))) return;
    const next = await call('importData');
    if (next) { setState(next); toast(tr('Data imported.')); }
  },
  async backups() {
    const list = await call('listBackups');
    if (!list.length) { toast(tr('There are no backups yet. The first one is made with your next change.')); return; }
    let next;
    await openDialog({
      title: tr('Restore a backup'), submit: tr('Restore'), danger: true,
      body: html`${field({ name: 'name', label: tr('Backup'), type: 'select', options: list.map((b) => [b.name, `${dateTime(b.savedAt)} (${b.name})`]) })}<p class="muted">${tr('This replaces everything in the planner. Your current data is kept in the backups folder.')}</p>`,
      onSubmit: async (form) => { next = await call('restoreBackup', form.elements.name.value); },
    });
    if (next) { setState(next); toast(tr('Backup restored.')); }
  },
  async restore(_, name) { setState(await call('restoreBackup', name)); toast(tr('Backup restored.')); },
  async 'start-empty'() {
    if (await confirmDialog(tr('Start with an empty planner?'), tr('The file that could not be read is kept in the backups folder.'), tr('Start empty'))) setState(await call('startEmpty', emptyState()));
  },
};

function useLanguage(next) {
  setLanguage(next);
  localStorage.setItem('language', next);
  return call('setLanguage', next);
}
document.querySelector('#lang').addEventListener('click', () => guard(async () => {
  const done = useLanguage(language() === 'de' ? 'en' : 'de');
  render();
  await done;
}));

const guard = async (run) => { try { await run(); } catch (e) { toast(trMessage(e.message), true); } };

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) guard(() => actions[el.dataset.act](el.dataset.id || '', el.dataset.arg || '', el));
});

// An open menu closes when something else is clicked.
document.addEventListener('click', (e) => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false; });

document.addEventListener('change', (e) => {
  const { change, id, arg } = e.target.dataset;
  if (change === 'sort') { sortBy = e.target.value; render(); }
  if (change === 'prompt-module') { promptModule = e.target.value; render(); }
  if (change === 'status') {
    const old = get(arg, id);
    const next = { id, status: e.target.value };
    guard(async () => { try { await put(arg, arg === 'assignments' ? withCompletion(next, old) : next); } finally { render(); } announceDone(arg, id, old.status); });
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'repo-filter') { repoFilter = e.target.value; document.querySelector('#repo-list').innerHTML = repoRows(hub.data.repos, repoFilter, repoTools()); }
  const form = e.target.closest('#prompt-form');
  if (!form) return;
  const { name, value } = e.target;
  draftDirty = true;
  if (!name.endsWith('Id')) draft[name] = value;
  else {
    draft[name] = value || null;
    if (name === 'moduleId') draft.assignmentId = null;
    if (name !== 'agentId') draft.agentId = null;
    form.querySelector('#links').innerHTML = linkFields(draft);
    form.elements[name].focus();
  }
  document.querySelector('#preview').textContent = composePrompt(draft) || tr('Fill in a field to see the prompt.');
});
document.addEventListener('submit', (e) => { if (e.target.id === 'prompt-form') { e.preventDefault(); guard(actions['save-prompt']); } });
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 's' && route.view === 'prompt' && draft.source !== 'claude-code' && !document.querySelector('dialog[open]')) { e.preventDefault(); guard(actions['save-prompt']); }
});
// Files may have been changed in another program meanwhile.
window.addEventListener('focus', () => { if (!broken && route.view === 'assignment') guard(() => readGit(route.id)); });
window.addEventListener('beforeunload', (e) => { if (draftDirty || document.querySelector('dialog[open] form.changed')) e.preventDefault(); });

guard(async () => {
  await useLanguage(localStorage.getItem('language') || navigator.language.slice(0, 2));
  const result = await call('load');
  dataFile = result.dataFile;
  if (result.error) broken = result; else state = result.state;
  // A run cannot survive the app closing, so its outcome is unknown.
  if (!broken && state.prompts.some((p) => p.runs?.some((r) => r.status === 'running'))) {
    await commit((s) => { for (const p of s.prompts) for (const r of p.runs || []) if (r.status === 'running') r.status = 'interrupted'; return s; });
  }
  render();
});
