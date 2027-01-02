// The timetable page. It only draws the classes that were entered.
import { dayLayout, hourRange, overlaps } from '../core/timetable.js';
import { locale, tr } from './i18n.js';
import { html } from './html.js';

const HOUR = 64; // pixels per hour, the grid lines in styles.css use the same height

/** 1 is Monday, 7 is Sunday. 1 January 2024 was a Monday. */
export const weekday = (day, style = 'long') => new Date(Date.UTC(2024, 0, day)).toLocaleDateString(locale(), { weekday: style, timeZone: 'UTC' });
export const weekdayOf = (date) => date.getDay() || 7;

export function timetableView(state, { act, empty, today = weekdayOf(new Date()) }) {
  const name = (l) => l.title || state.modules.find((m) => m.id === l.moduleId).name;
  const weekend = state.showWeekend;
  const days = [1, 2, 3, 4, 5, ...(weekend ? [6, 7] : [])];
  const shown = state.lessons.filter((l) => days.includes(l.day));
  const hidden = state.lessons.length - shown.length;
  const clashes = overlaps(state.lessons);
  const { first, last } = hourRange(shown);
  const block = ({ lesson: l, from, to, lane, lanes }) => {
    const module = l.title && state.modules.find((m) => m.id === l.moduleId)?.name;
    const text = [name(l), `${weekday(l.day)}, ${l.start} – ${l.end}`, l.room, l.teacher, module, l.note].filter(Boolean);
    return html`<button class="lesson c-${l.color}" data-act="edit-lesson" data-id="${l.id}" data-arg="" title="${text.join('\n')}" aria-label="${text.join(', ')}"
      data-top="${((from - first * 60) / 60) * HOUR}" data-height="${((to - from) / 60) * HOUR - 2}" data-lane="${lane}" data-lanes="${lanes}">
      <b>${name(l)}</b><span>${l.start} – ${l.end}</span>${l.room && html`<span>${l.room}</span>`}${l.teacher && html`<span>${l.teacher}</span>`}</button>`;
  };
  return html`<div class="head"><h1>${tr('Timetable')}</h1><div class="actions">${act('toggle-weekend', weekend ? tr('Hide weekend') : tr('Show weekend'))}${act('new-lesson', tr('Add class'), { cls: 'primary' })}</div></div>
    ${hidden ? html`<div class="notice"><span>${tr('Classes hidden on the weekend: {n}.', { n: hidden })}</span></div>` : ''}
    ${clashes.length ? html`<div class="notice clash-list"><div><b>${tr('These classes overlap:')}</b><ul>${clashes.map(([a, b]) => html`<li>${weekday(a.day)}: ${name(a)} (${a.start} – ${a.end}), ${name(b)} (${b.start} – ${b.end})</li>`)}</ul></div></div>` : ''}
    ${state.lessons.length ? '' : empty(tr('No classes yet'), tr('Add a class with weekday and time. It repeats every week.'))}
    <div class="timetable ${weekend ? 'seven' : ''}"><div class="t-head"></div>${days.map((d) => html`<div class="t-head ${d === today ? 'now' : ''}"><span>${weekday(d, weekend ? 'short' : 'long')}</span>${act('new-lesson', '+', { arg: d, cls: 'small', aria: tr('Add class on {day}', { day: weekday(d) }) })}</div>`)}
      <div class="t-hours" data-height="${(last - first) * HOUR}">${Array.from({ length: last - first }, (_, i) => html`<span data-top="${i * HOUR}">${String(first + i).padStart(2, '0')}:00</span>`)}</div>
      ${days.map((d) => html`<div class="t-day ${d === today ? 'now' : ''}">${dayLayout(shown, d).map(block)}</div>`)}</div>`;
}

/** Sizes are set here because the page does not allow inline styles. */
export function placeTimetable(root) {
  for (const el of root.querySelectorAll('.timetable [data-top], .timetable [data-height]')) {
    const { top, height, lane, lanes } = el.dataset;
    if (top) el.style.top = `${top}px`;
    if (height) el.style.height = `${height}px`;
    if (lanes) { el.style.left = `calc(${(lane / lanes) * 100}% + 2px)`; el.style.width = `calc(${100 / lanes}% - 4px)`; }
  }
}
