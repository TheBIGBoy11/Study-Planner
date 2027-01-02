// Pure data rules shared by the main process, the interface and the tests.
// Nothing here touches the disk, the network or any AI service.
import { inOrder } from './network.js';
import { checkLesson } from './timetable.js';
import { MAX_ENTRY_SECONDS, isDay } from './time.js';

export const SCHEMA_VERSION = 1;
export const STATUSES = ['not-started', 'in-progress', 'completed'];
export const STATUS_LABEL = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  completed: 'Completed',
};
export const ASSIGNMENT_TYPES = { assignment: 'Assignment', project: 'Project', hardware: 'Hardware', 'operating-systems': 'Operating systems' };
/** Optional notes per assignment: field name and heading. */
export const NEED_NOTES = { hardwareNotes: 'Hardware', osNotes: 'Operating system' };
export const AGENT_KINDS = { master: 'Master', sub: 'Sub-agent', single: 'Single agent' };
export const COLLECTIONS = ['modules', 'assignments', 'agents', 'steps', 'prompts', 'timeEntries', 'lessons'];
export const PROMPT_FIELDS = [
  ['goal', 'Goal'],
  ['context', 'Context'],
  ['tasks', 'Tasks and desired outcome'],
  ['constraints', 'Constraints'],
  ['criteria', 'Completion criteria'],
];

/** A GitHub repository as "owner/name". */
export const isRepo = (v) => typeof v === 'string' && /^\w[\w.-]*\/[\w.-]+$/.test(v) && !/\/\.+$/.test(v);
export const sameRepo = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();

export const emptyState = () => ({
  version: SCHEMA_VERSION, modules: [], assignments: [], agents: [], steps: [], prompts: [], timeEntries: [], timer: null, lessons: [], showWeekend: false,
});

/** Throws a readable error if the data is not something this app can safely use. */
export function validate(state) {
  const fail = (msg) => { throw new Error(msg); };
  if (!state || typeof state !== 'object' || Array.isArray(state)) fail('This is not a Study Planner file.');
  if (state.version !== SCHEMA_VERSION) fail(`Unsupported data version: ${state.version ?? 'missing'}.`);
  // Files from before time tracking simply have no entries yet. Everything else in them stays as it is.
  state.timeEntries ??= [];
  state.timer ??= null;
  // The same goes for files from before the timetable.
  state.lessons ??= [];
  state.showWeekend ??= false;
  const ids = {};
  for (const name of COLLECTIONS) {
    if (!Array.isArray(state[name])) fail(`The "${name}" list is missing.`);
    ids[name] = new Set();
    for (const item of state[name]) {
      if (!item || typeof item.id !== 'string' || !item.id) fail(`An entry in "${name}" has no id.`);
      if (ids[name].has(item.id)) fail(`Duplicate id in "${name}".`);
      ids[name].add(item.id);
    }
  }
  const text = (v, what) => { if (typeof v !== 'string' || !v.trim()) fail(`${what} is required.`); };
  const status = (v) => { if (!STATUSES.includes(v)) fail(`Unknown status: ${v}.`); };
  const amount = (v, what, max = Infinity) => {
    if (v !== null && v !== undefined && !(Number.isFinite(v) && v >= 0 && v <= max)) fail(`${what} is not a valid number.`);
  };
  for (const m of state.modules) text(m.name, 'Module name');
  for (const a of state.assignments) {
    text(a.title, 'Assignment title');
    status(a.status);
    if (!ids.modules.has(a.moduleId)) fail(`"${a.title}" belongs to a module that does not exist.`);
    if (a.deadline && !deadlineDate(a)) fail(`"${a.title}" has an invalid deadline.`);
    if (a.plannedStart) {
      if (!isDay(a.plannedStart)) fail(`"${a.title}" has an invalid planned date.`);
      if (!a.deadline) fail('A planned start needs a deadline as its end.');
      if (a.plannedStart > a.deadline) fail('The planned start is after the end.');
    }
    if (a.memory !== undefined && typeof a.memory !== 'string') fail(`"${a.title}" has an invalid memory log.`);
    for (const k of Object.keys(NEED_NOTES)) if (a[k] !== undefined && typeof a[k] !== 'string') fail(`"${a.title}" has an invalid note.`);
    if (a.repo && !isRepo(a.repo)) fail(`"${a.title}" has an invalid GitHub link.`);
    if (a.repoFolder && typeof a.repoFolder !== 'string') fail(`"${a.title}" has an invalid GitHub link.`);
    amount(a.effortHours, 'Planned effort');
    amount(a.actualHours, 'Actual time');
    amount(a.progress, 'Progress', 100);
  }
  for (const a of state.agents) {
    text(a.name, 'Agent name');
    status(a.status);
    if (!Object.hasOwn(AGENT_KINDS, a.kind)) fail(`Unknown agent type: ${a.kind}.`);
    if (!ids.assignments.has(a.assignmentId)) fail(`Agent "${a.name}" belongs to an assignment that does not exist.`);
    if (a.sessions !== undefined && !Array.isArray(a.sessions)) fail(`Agent "${a.name}" has invalid session data.`);
  }
  for (const s of state.steps) {
    text(s.title, 'Step title');
    status(s.status);
    if (!ids.assignments.has(s.assignmentId)) fail(`Step "${s.title}" belongs to an assignment that does not exist.`);
    if (s.agentId) {
      const agent = state.agents.find((a) => a.id === s.agentId);
      if (!agent || agent.assignmentId !== s.assignmentId) fail(`Step "${s.title}" is linked to an agent from elsewhere.`);
    }
    for (const day of [s.plannedStart, s.plannedEnd]) if (day && !isDay(day)) fail(`"${s.title}" has an invalid planned date.`);
    if (s.plannedStart && !s.plannedEnd) fail('Add an end or a duration to the planned start.');
    if (s.plannedStart && s.plannedStart > s.plannedEnd) fail('The planned start is after the end.');
    if (s.durationDays != null && !(Number.isInteger(s.durationDays) && s.durationDays > 0)) fail('The duration must be a whole number of days, at least 1.');
    if (s.predecessors !== undefined) {
      if (!Array.isArray(s.predecessors) || new Set(s.predecessors).size !== s.predecessors.length) fail(`"${s.title}" has invalid links.`);
      for (const id of s.predecessors) if (state.steps.find((x) => x.id === id)?.assignmentId !== s.assignmentId) fail(`"${s.title}" waits for a task from elsewhere.`);
    }
    amount(s.revisions, 'Revisions');
    amount(s.additions, 'Additions');
    if (!Array.isArray(s.files)) fail(`Step "${s.title}" has an invalid file list.`);
  }
  if (!inOrder(state.steps)) fail('These tasks would wait for each other in a circle. Remove one of the links.');
  for (const p of state.prompts) {
    text(p.title, 'Prompt title');
    if (p.moduleId && !ids.modules.has(p.moduleId)) fail(`Prompt "${p.title}" is linked to a missing module.`);
    if (p.assignmentId && !ids.assignments.has(p.assignmentId)) fail(`Prompt "${p.title}" is linked to a missing assignment.`);
    if (p.agentId && !ids.agents.has(p.agentId)) fail(`Prompt "${p.title}" is linked to a missing agent.`);
    if (!Array.isArray(p.handoffs) || (p.runs !== undefined && !Array.isArray(p.runs))) fail(`Prompt "${p.title}" has an invalid history.`);
  }
  const target = (t, what) => {
    if (!ids.assignments.has(t.assignmentId)) fail(`${what} belongs to an assignment that does not exist.`);
    if (t.stepId && state.steps.find((s) => s.id === t.stepId)?.assignmentId !== t.assignmentId) fail(`${what} belongs to a task from elsewhere.`);
  };
  for (const e of state.timeEntries) {
    target(e, 'A time entry');
    if (!isDay(e.date)) fail('A time entry has an invalid date.');
    if (!Number.isInteger(e.seconds) || e.seconds < 1 || e.seconds > MAX_ENTRY_SECONDS) fail('A time entry has an invalid duration.');
  }
  for (const l of state.lessons) checkLesson(l, ids.modules, fail);
  if (typeof state.showWeekend !== 'boolean') fail('The timetable has an invalid setting.');
  if (state.timer) {
    target(state.timer, 'The timer');
    if (!Number.isFinite(Date.parse(state.timer.startedAt))) fail('The timer has an invalid start.');
  }
  return state;
}

/** Local date/time a piece of work is due. A deadline without a time means the end of that day. */
export function deadlineDate({ deadline, deadlineTime }) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadline || '');
  if (!d) return null;
  const t = /^(\d{2}):(\d{2})$/.exec(deadlineTime || '');
  const date = t
    ? new Date(+d[1], d[2] - 1, +d[3], +t[1], +t[2])
    : new Date(+d[1], d[2] - 1, +d[3], 23, 59, 59);
  return date.getMonth() === d[2] - 1 && date.getDate() === +d[3] ? date : null;
}

export function dueInfo(assignment, now = new Date()) {
  const date = deadlineDate(assignment);
  if (!date) return { level: 'none', days: null, label: 'No deadline' };
  const day = (x) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5;
  const days = day(date) - day(now);
  if (assignment.status === 'completed') return { level: 'done', days, label: 'Done' };
  if (date < now) return { level: 'overdue', days, label: days === 0 ? 'Overdue today' : `${-days} ${days === -1 ? 'day' : 'days'} overdue` };
  if (days === 0) return { level: 'soon', days, label: 'Due today' };
  if (days === 1) return { level: 'soon', days, label: 'Tomorrow' };
  return { level: days <= 3 ? 'soon' : 'later', days, label: `${days} days left` };
}

const byText = (f) => (a, b) => f(a).localeCompare(f(b), undefined, { sensitivity: 'base', numeric: true });
export const sortModules = (modules) => [...modules].sort(byText((m) => m.name));

/** Default order: open work by nearest deadline (overdue first), then undated, then completed. */
export function sortAssignments(list, by = 'deadline', moduleName = () => '') {
  const byDeadline = (a, b) => {
    const done = (a.status === 'completed') - (b.status === 'completed');
    if (done) return done;
    const x = deadlineDate(a)?.getTime() ?? Infinity;
    const y = deadlineDate(b)?.getTime() ?? Infinity;
    return x === y ? byText((v) => v.title)(a, b) : x < y ? -1 : 1;
  };
  const order = {
    deadline: byDeadline,
    title: byText((a) => a.title),
    module: (a, b) => byText((v) => moduleName(v.moduleId))(a, b) || byDeadline(a, b),
    status: (a, b) => {
      const rank = { 'in-progress': 0, 'not-started': 1, completed: 2 };
      return rank[a.status] - rank[b.status] || byDeadline(a, b);
    },
  };
  return [...list].sort(order[by] || byDeadline);
}

const newest = (list) => [...list].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];

/** The step being worked on, otherwise the last one finished, otherwise the next one planned. */
export function focusStep(steps) {
  const pick = (s) => newest(steps.filter((x) => x.status === s));
  for (const [status, label] of [['in-progress', 'Current task'], ['completed', 'Last task'], ['not-started', 'Planned task']]) {
    const step = pick(status);
    if (step) return { label, step };
  }
  return null;
}

/** Revisions and additions are only ever what the user entered. */
export const changeCounts = (steps) => ({
  revisions: steps.reduce((n, s) => n + (s.revisions || 0), 0),
  additions: steps.reduce((n, s) => n + (s.additions || 0), 0),
});

/** Sums recorded sessions. Returns null when nothing was recorded, so the UI never shows a made-up zero. */
export function tokenTotals(agents) {
  const recorded = agents.flatMap((a) => a.sessions || []).map((s) => s.tokens).filter(Boolean);
  if (!recorded.length) return null;
  const sum = (k) => recorded.reduce((n, t) => n + t[k], 0);
  return { input: sum('input'), cacheWrite: sum('cacheWrite'), cacheRead: sum('cacheRead'), output: sum('output') };
}

const GERMAN_HEADINGS = { goal: 'Ziel', context: 'Kontext', tasks: 'Aufgaben und gewünschtes Ergebnis', constraints: 'Einschränkungen', criteria: 'Abschlusskriterien' };

/**
 * Builds the prompt text locally from the filled-in fields only. Headings use the language the prompt
 * was started in, so switching the interface never changes a saved prompt.
 */
export function composePrompt(prompt) {
  if (prompt.source === 'claude-code') return prompt.text;
  return PROMPT_FIELDS
    .filter(([key]) => prompt[key]?.trim())
    .map(([key, label]) => `## ${prompt.lang === 'de' ? GERMAN_HEADINGS[key] : label}\n${prompt[key].trim()}`)
    .join('\n\n');
}

/** Removes an item and what it contains. Prompts are kept and only unlinked. */
export function removeItem(state, collection, id) {
  const next = structuredClone(state);
  const drop = (name, test) => {
    const gone = new Set(next[name].filter(test).map((x) => x.id));
    next[name] = next[name].filter((x) => !gone.has(x.id));
    return gone;
  };
  const gone = { modules: new Set(), assignments: new Set(), agents: new Set() };
  if (['steps', 'prompts', 'timeEntries', 'lessons'].includes(collection)) {
    drop(collection, (x) => x.id === id);
    // Time recorded on a deleted task was still spent, so it stays on the assignment.
    if (collection === 'steps') for (const s of next.steps) if (s.predecessors) s.predecessors = s.predecessors.filter((p) => p !== id);
    if (collection === 'steps') for (const t of [...next.timeEntries, next.timer]) if (t?.stepId === id) t.stepId = null;
    return next;
  }
  if (collection === 'modules') gone.modules = drop('modules', (x) => x.id === id);
  gone.assignments = drop('assignments', (x) => (collection === 'assignments' && x.id === id) || gone.modules.has(x.moduleId));
  gone.agents = drop('agents', (x) => (collection === 'agents' && x.id === id) || gone.assignments.has(x.assignmentId));
  // Deleting only an agent keeps its logged work on the assignment.
  drop('steps', (x) => gone.assignments.has(x.assignmentId));
  drop('timeEntries', (x) => gone.assignments.has(x.assignmentId));
  if (next.timer && gone.assignments.has(next.timer.assignmentId)) next.timer = null;
  for (const s of next.steps) if (gone.agents.has(s.agentId)) s.agentId = null;
  // Classes stay in the timetable under the name they were shown with.
  for (const l of next.lessons) if (gone.modules.has(l.moduleId)) { l.title ||= state.modules.find((m) => m.id === l.moduleId).name; l.moduleId = null; }
  for (const p of next.prompts) {
    if (gone.modules.has(p.moduleId)) p.moduleId = null;
    if (gone.assignments.has(p.assignmentId)) p.assignmentId = null;
    if (gone.agents.has(p.agentId)) p.agentId = null;
  }
  return next;
}

/** Attaches an imported session to an agent. Importing the same session again refreshes it. */
export function attachSession(state, agentId, session, now = new Date().toISOString()) {
  const next = structuredClone(state);
  const agent = next.agents.find((a) => a.id === agentId);
  if (!agent) throw new Error('That agent no longer exists.');
  const owner = next.agents.find((a) => a.id !== agentId && (a.sessions || []).some((s) => s.sessionId === session.sessionId));
  if (owner) throw new Error(`This session is already linked to "${owner.name}". Linking it twice would double-count its tokens.`);
  const assignment = next.assignments.find((a) => a.id === agent.assignmentId);
  const { prompts, ...summary } = session;
  agent.sessions = [...(agent.sessions || []).filter((s) => s.sessionId !== session.sessionId), { ...summary, promptCount: prompts.length, importedAt: now }];
  const known = new Set(next.prompts.filter((p) => p.sessionId === session.sessionId).map((p) => p.externalId));
  for (const p of prompts) {
    if (known.has(p.externalId)) continue;
    next.prompts.push({
      id: globalThis.crypto.randomUUID(), source: 'claude-code', sessionId: session.sessionId, externalId: p.externalId,
      title: p.text.trim().split('\n')[0].slice(0, 80), text: p.text, moduleId: assignment.moduleId,
      assignmentId: assignment.id, agentId, handoffs: [], createdAt: p.at || now, updatedAt: p.at || now,
    });
  }
  return next;
}

/** Unlinks a session and removes the prompts that came with it. */
export function detachSession(state, agentId, sessionId) {
  const next = structuredClone(state);
  const agent = next.agents.find((a) => a.id === agentId);
  agent.sessions = (agent.sessions || []).filter((s) => s.sessionId !== sessionId);
  next.prompts = next.prompts.filter((p) => p.sessionId !== sessionId);
  return next;
}
