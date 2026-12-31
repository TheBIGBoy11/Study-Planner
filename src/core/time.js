// Dates, recorded time, the timer and deadline collisions. Pure functions, like model.js.
// A "day" is a plain local date such as 2027-01-09, so daylight saving never shifts anything.

const DAY = 864e5;
export const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / DAY;
export const dayString = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/** True for a real date in this century. A half-typed year such as 0002 is not accepted. */
export const isDay = (v) => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && Number.isFinite(dayNumber(v)) && dayString(dayNumber(v)) === v;
/** Day number of the Monday of that week. */
export const mondayOf = (n) => n - ((((n + 3) % 7) + 7) % 7);
/** ISO calendar week: the week belongs to the year of its Thursday. */
export function isoWeek(n) {
  const thursday = mondayOf(n) + 3;
  return Math.floor((thursday - dayNumber(`${dayString(thursday).slice(0, 4)}-01-01`)) / 7) + 1;
}

/* ---------- Recorded time ---------- */
/** One day can have 25 hours when the clocks change. */
export const MAX_ENTRY_SECONDS = 25 * 3600;

/** Every entry carries its assignment, so one that belongs to a task is still only counted once further up. */
export const entriesOfModule = (state, moduleId) => {
  const ids = new Set(state.assignments.filter((a) => a.moduleId === moduleId).map((a) => a.id));
  return state.timeEntries.filter((e) => ids.has(e.assignmentId));
};
export const entriesOfAssignment = (state, id) => state.timeEntries.filter((e) => e.assignmentId === id);
export const entriesOfStep = (state, id) => state.timeEntries.filter((e) => e.stepId === id);

/** Seconds in total, or null when nothing was recorded, so the UI never shows a made-up zero. */
export const timeTotal = (entries) => (entries.length ? entries.reduce((n, e) => n + e.seconds, 0) : null);

/** Recorded seconds per day, oldest first. Days without entries are simply absent. */
export function workDays(entries) {
  const days = new Map();
  for (const e of entries) days.set(e.date, (days.get(e.date) || 0) + e.seconds);
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

export function formatDuration(seconds) {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}

/* ---------- Timer ---------- */
// Only the start is stored. The duration always comes from the clock, so it survives a reload or restart.
export const elapsedSeconds = (timer, now = new Date()) => Math.floor((now - new Date(timer.startedAt)) / 1000);

export function startTimer(state, { assignmentId, stepId = null }, now = new Date()) {
  if (state.timer) throw new Error('A timer is already running. Stop it first.');
  return { ...state, timer: { assignmentId, stepId: stepId || null, startedAt: now.toISOString() } };
}

/** Splits a period at local midnight. The parts always add up to the whole duration. */
export function splitByDay(start, end) {
  const total = Math.floor((end - start) / 1000);
  const parts = [];
  let used = 0;
  for (let from = start; used < total;) {
    const midnight = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
    const until = Math.min(total, Math.floor((midnight - start) / 1000));
    if (until > used) parts.push({ date: localDay(from), seconds: until - used });
    used = until;
    from = midnight;
  }
  return parts;
}

/** Ends the timer and records its time. Less than one second records nothing. */
export function stopTimer(state, now = new Date(), newId = () => globalThis.crypto.randomUUID()) {
  const { timer } = state;
  if (!timer) throw new Error('No timer is running.');
  if (elapsedSeconds(timer, now) < 0) throw new Error('The clock of this PC is earlier than the start of the timer. Discard the timer and enter the time by hand.');
  const at = now.toISOString();
  const added = splitByDay(new Date(timer.startedAt), now).map((part) => ({
    id: newId(), assignmentId: timer.assignmentId, stepId: timer.stepId, ...part, note: '', source: 'timer', createdAt: at, updatedAt: at,
  }));
  return { ...state, timer: null, timeEntries: [...state.timeEntries, ...added] };
}

/* ---------- Deadline collisions ---------- */
/** Weeks (Monday to Sunday) with open deadlines from at least two different modules. */
export function collisions(assignments) {
  const weeks = new Map();
  for (const a of assignments) {
    if (a.status === 'completed' || !isDay(a.deadline)) continue;
    const monday = mondayOf(dayNumber(a.deadline));
    weeks.set(monday, [...(weeks.get(monday) || []), a]);
  }
  const due = (a) => `${a.deadline} ${a.deadlineTime || '24:00'}`;
  return [...weeks]
    .map(([monday, list]) => ({ monday, moduleCount: new Set(list.map((a) => a.moduleId)).size, assignments: list.sort((a, b) => due(a).localeCompare(due(b))) }))
    .filter((w) => w.moduleCount > 1)
    .sort((a, b) => a.monday - b.monday);
}
