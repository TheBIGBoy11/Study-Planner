// The weekly timetable: the same week every week, with free times.
export const LESSON_COLORS = { blue: 'Blue', green: 'Green', orange: 'Orange', red: 'Red', purple: 'Purple', grey: 'Grey' };

/** Minutes since midnight, or null if this is not a time like "08:15". */
export function minutes(time) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || '');
  return m ? m[1] * 60 + +m[2] : null;
}

export function checkLesson(l, moduleIds, fail) {
  for (const k of ['title', 'room', 'teacher', 'note']) if (l[k] !== undefined && typeof l[k] !== 'string') fail('A class in the timetable has an invalid text.');
  if (l.moduleId && !moduleIds.has(l.moduleId)) fail('A class in the timetable belongs to a module that does not exist.');
  if (!l.title?.trim() && !l.moduleId) fail('Enter a title or choose a module.');
  if (!Number.isInteger(l.day) || l.day < 1 || l.day > 7) fail('A class in the timetable has an invalid weekday.');
  if (minutes(l.start) === null || minutes(l.end) === null) fail('Enter a start and an end time.');
  if (minutes(l.start) >= minutes(l.end)) fail('The end must be after the start, on the same day.');
  if (!Object.hasOwn(LESSON_COLORS, l.color)) fail('A class in the timetable has an unknown color.');
}

/** Classes of one day in order. Overlapping ones share the width: each gets a lane out of `lanes`. */
export function dayLayout(lessons, day) {
  const list = lessons.filter((l) => l.day === day).map((lesson) => ({ lesson, from: minutes(lesson.start), to: minutes(lesson.end) }))
    .sort((a, b) => a.from - b.from || b.to - a.to);
  let group = [], end = -1;
  const close = () => { const lanes = Math.max(0, ...group.map((x) => x.lane + 1)); for (const x of group) x.lanes = lanes; group = []; };
  for (const x of list) {
    if (x.from >= end) close();
    const taken = new Set(group.filter((g) => g.to > x.from).map((g) => g.lane));
    x.lane = 0;
    while (taken.has(x.lane)) x.lane += 1;
    group.push(x);
    end = Math.max(end, x.to);
  }
  close();
  return list;
}

/** Pairs of classes that take place at the same time. Touching ones do not count. */
export function overlaps(lessons) {
  const pairs = [];
  for (let day = 1; day <= 7; day += 1) {
    const list = dayLayout(lessons, day);
    list.forEach((a, i) => { for (const b of list.slice(i + 1)) if (b.from < a.to) pairs.push([a.lesson, b.lesson]); });
  }
  return pairs;
}

/** First and last full hour to draw: 8 to 16, or more if a class needs it. */
export const hourRange = (lessons) => ({
  first: Math.min(8, ...lessons.map((l) => Math.floor(minutes(l.start) / 60))),
  last: Math.max(16, ...lessons.map((l) => Math.ceil(minutes(l.end) / 60))),
});
