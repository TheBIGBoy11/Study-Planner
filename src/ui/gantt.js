// The schedule page. It only draws what was entered: plans, deadlines and recorded time.
import { dueInfo, sortAssignments, sortModules } from '../core/model.js';
import {
  collisions, dayNumber, dayString, entriesOfAssignment, entriesOfModule, entriesOfStep, formatDuration, isDay, isoWeek, localDay, mondayOf, timeTotal, workDays,
} from '../core/time.js';
import { locale, plural, tr, trMessage } from './i18n.js';
import { html, icon } from './html.js';

/** Pixels per day. The grid lines in styles.css use the same widths. */
export const SCALE = { week: 44, month: 12 };
const REACH = 730; // days shown before and after today at most, so a mistyped year cannot blow up the page

const format = (n, options) => new Date(n * 864e5).toLocaleDateString(locale(), { timeZone: 'UTC', ...options });
export const dayText = (day) => format(dayNumber(day), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const weekText = (monday) => `${format(monday, { day: 'numeric', month: 'short' })} – ${format(monday + 6, { day: 'numeric', month: 'short', year: 'numeric' })}`;
export const timeText = (entries) => { const t = timeTotal(entries); return t === null ? tr('Not recorded') : formatDuration(t); };
export const stepOverdue = (s, today = localDay()) => s.status !== 'completed' && Boolean(s.plannedEnd) && s.plannedEnd < today;

/** First and last day of the chart, in whole weeks. */
export function chartRange(state, zoom, today = dayNumber(localDay())) {
  const days = [
    ...state.assignments.flatMap((a) => [a.plannedStart, a.deadline]), ...state.steps.flatMap((s) => [s.plannedStart, s.plannedEnd]), ...state.timeEntries.map((e) => e.date),
  ].filter(Boolean).map((d) => (isDay(d) ? dayNumber(d) : NaN));
  const shown = days.filter((n) => Math.abs(n - today) <= REACH);
  return {
    start: mondayOf(Math.min(today - 7, ...shown)) - 7,
    end: mondayOf(Math.max(today + (zoom === 'week' ? 21 : 84), ...shown)) + 13,
    hidden: days.length - shown.length,
  };
}

export function ganttView({ state, zoom, collapsed, act, go }) {
  const today = dayNumber(localDay());
  const { start, end, hidden } = chartRange(state, zoom, today);
  const px = SCALE[zoom];
  const at = (n) => (n - start) * px;
  const weeks = [];
  for (let n = start; n <= end; n += 7) weeks.push(n);
  const clashes = collisions(state.assignments);
  const clashOf = new Map(clashes.map((w) => [w.monday, w]));

  // Positions are applied by app.js, because the page allows no inline styles.
  const place = (from, to) => html`data-x="${at(from)}" data-w="${(to - from + 1) * px}"`;
  const visible = (from, to = from) => to >= start && from <= end;
  const bar = (from, to, cls, label) => visible(from, to) && html`<span class="bar ${cls}" role="img" title="${label}" aria-label="${label}" ${place(Math.max(from, start), Math.min(to, end))}></span>`;
  const milestone = (day, cls, label) => isDay(day) && visible(dayNumber(day)) && html`<span class="milestone ${cls}" role="img" title="${label}" aria-label="${label}" ${place(dayNumber(day), dayNumber(day))}></span>`;
  const worked = (entries) => workDays(entries).map(([day, seconds]) => bar(dayNumber(day), dayNumber(day), 'actual', tr('Worked {time} on {day}', { time: formatDuration(seconds), day: dayText(day) })));
  const deadlineMark = (a) => {
    const level = dueInfo(a).level;
    return milestone(a.deadline, level === 'overdue' ? 'overdue' : level === 'done' ? 'done' : '', `${tr('Milestone')}: ${a.title}, ${tr('Deadline')} ${dayText(a.deadline)}${a.deadlineTime ? `, ${a.deadlineTime}` : ''}${level === 'overdue' ? ` (${tr('Overdue')})` : ''}`);
  };
  const plan = (from, to, item, late) => isDay(from) && isDay(to) && bar(dayNumber(from), dayNumber(to), `planned ${late ? 'overdue' : item.status === 'completed' ? 'done' : ''}`,
    `${tr('Activity, planned')}: ${item.title}, ${dayText(from)} – ${dayText(to)}${late ? ` (${tr('Overdue')})` : ''}`);

  const toggle = (item, name) => act('toggle-row', icon('caret'), { id: item.id, cls: `caret ${collapsed.has(item.id) ? '' : 'open'}`, aria: tr(collapsed.has(item.id) ? 'Expand {name}' : 'Collapse {name}', { name }) });
  const running = (assignmentId, stepId = null) => state.timer?.assignmentId === assignmentId && state.timer.stepId === stepId;
  const play = (item, assignmentId, stepId) => (running(assignmentId, stepId)
    ? act('stop-timer', icon('stop'), { id: item.id, cls: 'play on', aria: tr('Stop timer') })
    : item.status !== 'completed' && act('start-timer', icon('play'), { id: assignmentId, arg: stepId || '', cls: 'play', aria: tr('Start timer for {name}', { name: item.title }) }));
  const row = (level, caret, name, info, late, entries, button, marks) => html`<div class="g-row ${level}">
    <div class="g-label">${caret || html`<span class="caret"></span>`}<div>${name}<span class="sub">${late ? html`<b class="late">${info}</b>` : info}${info && ' · '}${tr('Actual')}: ${timeText(entries)}</span></div>${button}</div>
    <div class="g-track">${marks}${worked(entries)}</div></div>`;

  const rows = sortModules(state.modules).map((m) => {
    const list = sortAssignments(state.assignments.filter((a) => a.moduleId === m.id));
    const closed = collapsed.has(m.id);
    return [
      row('g-module', list.length > 0 && toggle(m, m.name), go('module', m.id, m.name, 'link name'), plural(list.length, 'assignment'), false, entriesOfModule(state, m.id), '', closed && list.map(deadlineMark)),
      !closed && list.map((a) => {
        const due = dueInfo(a);
        const steps = state.steps.filter((s) => s.assignmentId === a.id)
          .sort((x, y) => (x.plannedStart || x.plannedEnd || '9').localeCompare(y.plannedStart || y.plannedEnd || '9') || x.title.localeCompare(y.title));
        return [
          row('g-assignment', steps.length > 0 && toggle(a, a.title), go('assignment', a.id, a.title, 'link name'), trMessage(due.label), due.level === 'overdue', entriesOfAssignment(state, a.id), play(a, a.id, null),
            [plan(a.plannedStart, a.deadline, a, due.level === 'overdue'), deadlineMark(a)]),
          !collapsed.has(a.id) && steps.map((s) => {
            const late = stepOverdue(s);
            const info = late ? tr('Overdue') : s.status === 'completed' ? tr('Completed') : s.plannedEnd ? '' : tr('Not planned');
            return row('g-step', '', act('edit-step', s.title, { id: s.id, cls: 'link name' }), info, late, entriesOfStep(state, s.id), play(s, a.id, s.id),
              s.plannedStart ? plan(s.plannedStart, s.plannedEnd, s, late) : milestone(s.plannedEnd, `small ${late ? 'overdue' : s.status === 'completed' ? 'done' : ''}`, `${tr('Milestone')}: ${s.title}, ${tr('Planned end')} ${s.plannedEnd && dayText(s.plannedEnd)}${late ? ` (${tr('Overdue')})` : ''}`));
          }),
        ];
      }),
    ];
  });

  const weekCell = (n) => {
    const label = tr('Week {n}', { n: isoWeek(n) });
    const clash = clashOf.get(n);
    return html`<div class="g-cell" ${place(n, n + 6)}>${clash ? act('collision', html`⚠ ${label}`, { arg: n, cls: 'clash', aria: tr('Deadlines from {n} modules in week {week}. Show details', { n: clash.moduleCount, week: isoWeek(n) }) }) : label}
      ${zoom === 'week' && html`<span>${format(n + 3, { month: 'long', year: 'numeric' })}</span>`}</div>`;
  };
  const months = [];
  for (let n = start; n <= end;) {
    const [y, m] = dayString(n).split('-').map(Number);
    const next = Date.UTC(y, m, 1) / 864e5;
    const last = Math.min(next - 1, end);
    months.push(html`<div class="g-cell" ${place(n, last)}>${last - n > 5 && format(n, { month: 'long', year: 'numeric' })}</div>`);
    n = next;
  }
  const days = () => Array.from({ length: end - start + 1 }, (_, i) => html`<div class="g-cell day ${start + i === today ? 'now' : ''}" ${place(start + i, start + i)}>${format(start + i, { weekday: 'short' }).slice(0, 2)} ${format(start + i, { day: 'numeric' }).replace('.', '')}</div>`);

  return html`${clashes.length > 0 && html`<div class="notice" role="note"><b>⚠ ${tr('Deadlines from several modules fall in the same week:')}</b>
      <div class="actions">${clashes.map((w) => act('collision', `${tr('Week {n}', { n: isoWeek(w.monday) })}, ${weekText(w.monday)}`, { arg: w.monday, cls: 'small' }))}</div></div>`}
    <div class="gantt zoom-${zoom}" tabindex="0" role="region" aria-label="${tr('Schedule')}"><div class="g-body" data-w="${at(end + 1)}" data-label>
      <div class="g-row g-head"><div class="g-label">${tr('Module, assignment, task')}</div>
        <div class="g-track"><div class="g-line">${zoom === 'week' ? weeks.map(weekCell) : months}</div><div class="g-line">${zoom === 'week' ? days() : weeks.map(weekCell)}</div></div></div>
      <div class="g-back">${clashes.filter((w) => visible(w.monday, w.monday + 6)).map((w) => html`<span class="g-clash" ${place(w.monday, w.monday + 6)}></span>`)}<span class="g-today" data-x="${at(today) + px / 2}"></span></div>
      ${rows}</div></div>
    <div class="legend">${[[['bar planned'], 'Activity, planned'], [['bar actual'], 'Actual work, one section per day'], [['milestone'], 'Milestone (deadline or planned end), open'], [['bar planned done', 'milestone done'], 'Completed'], [['bar planned overdue', 'milestone overdue'], 'Overdue'], [['g-today'], 'Today']]
      .map(([marks, label]) => html`<span>${marks.map((cls) => html`<i class="${cls}"></i>`)}${tr(label)}</span>`)}</div>
    ${hidden > 0 && html`<p class="muted">${tr('Dates more than two years from today are not drawn: {n}.', { n: hidden })}</p>`}`;
}
