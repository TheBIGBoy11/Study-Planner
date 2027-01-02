import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as m from '../src/core/model.js';
import { DE, plural, setLanguage, tr, trMessage } from '../src/ui/i18n.js';
import { ClaudeRunner, parseResult } from '../src/core/claude.js';
import { markdown } from '../src/ui/markdown.js';
import * as git from '../src/core/git.js';
import { parseStatus } from '../src/core/git.js';
import { githubCommit, githubCommits, githubRepo, githubRepos } from '../src/core/github.js';
import { gitSandbox } from './git-sandbox.js';
import { networkPlan } from '../src/core/network.js';
import * as time from '../src/core/time.js';
import { dayLayout, hourRange, overlaps } from '../src/core/timetable.js';
import { chartRange } from '../src/ui/gantt.js';
import { Store } from '../src/core/store.js';
import { parseTranscript, readSession } from '../src/core/transcript.js';

const now = new Date(2026, 4, 10, 12, 0);
const work = (id, over = {}) => ({ id, moduleId: 'm1', title: id, deadline: '', status: 'not-started', ...over });
const sample = () => ({
  ...m.emptyState(),
  modules: [{ id: 'm1', name: 'Algebra', icon: 'sigma' }],
  assignments: [work('a1')],
  agents: [
    { id: 'g1', assignmentId: 'a1', name: 'Lead', kind: 'master', status: 'in-progress' },
    { id: 'g2', assignmentId: 'a1', name: 'Tester', kind: 'sub', status: 'not-started' },
  ],
  steps: [
    { id: 's1', assignmentId: 'a1', agentId: 'g1', title: 'Draft', status: 'completed', revisions: 1, additions: 2, files: [], updatedAt: '2026-01-02' },
    { id: 's2', assignmentId: 'a1', agentId: null, title: 'Fix', status: 'in-progress', revisions: 1, additions: 0, files: [], updatedAt: '2026-01-01' },
  ],
  prompts: [{ id: 'p1', title: 'P', moduleId: 'm1', assignmentId: 'a1', agentId: 'g1', handoffs: [] }],
});

test('default order: overdue, nearest, undated, completed', () => {
  const list = [
    work('undated'), work('done', { deadline: '2026-05-01', status: 'completed' }),
    work('later', { deadline: '2026-06-01' }), work('overdue', { deadline: '2026-05-09' }),
    work('evening', { deadline: '2026-05-11' }), work('morning', { deadline: '2026-05-11', deadlineTime: '09:00' }),
  ];
  assert.deepEqual(m.sortAssignments(list).map((a) => a.id), ['overdue', 'morning', 'evening', 'later', 'undated', 'done']);
});

test('deadline labels respect time of day and completion', () => {
  const label = (o) => m.dueInfo(work('x', o), now).label;
  assert.equal(label({ deadline: '2026-05-10' }), 'Due today');
  assert.equal(label({ deadline: '2026-05-10', deadlineTime: '11:00' }), 'Overdue today');
  assert.equal(label({ deadline: '2026-05-11' }), 'Tomorrow');
  assert.equal(label({ deadline: '2026-05-08' }), '2 days overdue');
  assert.equal(label({ deadline: '2026-05-08', status: 'completed' }), 'Done');
  assert.equal(label({}), 'No deadline');
  const level = (deadline) => m.dueInfo(work('x', { deadline }), now).level;
  assert.deepEqual(['2026-05-13', '2026-05-14'].map(level), ['soon', 'later']);
  assert.equal(m.deadlineDate({ deadline: '2026-02-31' }), null);
});

test('revisions and additions are counted separately; current task wins over newer finished work', () => {
  const s = sample();
  assert.deepEqual(m.changeCounts(s.steps), { revisions: 2, additions: 2 });
  assert.equal(m.focusStep(s.steps).step.id, 's2');
  assert.equal(m.focusStep(s.steps).label, 'Current task');
  assert.equal(m.focusStep([]), null);
});

test('missing token data stays missing', () => {
  assert.equal(m.tokenTotals(sample().agents), null);
});

test('prompt text only contains filled fields', () => {
  assert.equal(m.composePrompt({ goal: ' Learn ', context: '  ', criteria: 'Tests pass' }), '## Goal\nLearn\n\n## Completion criteria\nTests pass');
});

test('deleting a module removes its contents but keeps prompts', () => {
  const next = m.validate(m.removeItem(sample(), 'modules', 'm1'));
  assert.deepEqual([next.assignments, next.agents, next.steps].map((x) => x.length), [0, 0, 0]);
  assert.deepEqual([next.prompts[0].moduleId, next.prompts[0].assignmentId, next.prompts[0].agentId], [null, null, null]);
});

test('deleting an agent keeps its logged work on the assignment', () => {
  const next = m.validate(m.removeItem(sample(), 'agents', 'g1'));
  assert.equal(next.steps.length, 2);
  assert.deepEqual(m.changeCounts(next.steps), { revisions: 2, additions: 2 });
});

test('validation rejects broken links and bad values', () => {
  const broken = sample(); broken.agents[0].assignmentId = 'nope';
  assert.throws(() => m.validate(broken), /does not exist/);
  const negative = sample(); negative.steps[0].revisions = -1;
  assert.throws(() => m.validate(negative), /not a valid number/);
  assert.throws(() => m.validate({ version: 99 }), /Unsupported/);
});

const row = (o) => JSON.stringify({ sessionId: 'S', isSidechain: false, timestamp: '2026-05-01T10:00:00Z', ...o });
const usage = { input_tokens: 2, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 50 };
const edit = (id, file) => ({ type: 'tool_use', id, name: 'Edit', input: { file_path: file } });
const transcript = [
  row({ type: 'user', uuid: 'u1', origin: { kind: 'human' }, message: { content: [{ type: 'text', text: '<system-reminder>hidden</system-reminder>Build it' }] } }),
  row({ type: 'assistant', message: { id: 'r1', usage, content: [{ type: 'text', text: 'ok' }] } }),
  row({ type: 'assistant', message: { id: 'r1', usage, content: [edit('t1', 'a.js')] } }),
  row({ type: 'user', uuid: 'u2', toolUseResult: {}, message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } }),
  row({ type: 'assistant', message: { id: 'r2', usage, content: [edit('t2', 'failed.js')] } }),
  row({ type: 'user', uuid: 'u3', message: { content: [{ type: 'tool_result', tool_use_id: 't2', is_error: true }] } }),
  row({ type: 'user', uuid: 'u4', isMeta: true, message: { content: 'automatic' } }),
  '{broken',
].join('\n');

test('import counts each reply once and ignores failed edits and automatic messages', () => {
  const s = parseTranscript(transcript);
  assert.deepEqual(s.tokens, { input: 4, cacheWrite: 20, cacheRead: 200, output: 100 });
  assert.deepEqual(s.files, ['a.js']);
  assert.deepEqual(s.prompts.map((p) => p.text), ['Build it']);
  assert.equal(s.skippedLines, 1);
  assert.equal(parseTranscript(row({ type: 'user', uuid: 'x', message: { content: 'hi' } })).tokens, null);
});

test('re-import does not duplicate; a session cannot belong to two agents; unlink removes its prompts', () => {
  const s = parseTranscript(transcript);
  const once = m.attachSession(sample(), 'g1', s);
  const twice = m.validate(m.attachSession(once, 'g1', s));
  assert.equal(twice.prompts.length, 2);
  assert.equal(twice.agents[0].sessions.length, 1);
  assert.equal(m.tokenTotals(twice.agents).output, 100);
  assert.equal(twice.steps.length, 2, 'import never creates revisions or additions');
  assert.throws(() => m.attachSession(once, 'g2', s), /already linked/);
  assert.equal(m.detachSession(twice, 'g1', 'S').prompts.length, 1);
});

test('session reader cannot leave its folder', async () => {
  await assert.rejects(readSession('C:/x/projects', '../../secret.jsonl'), /Invalid session/);
});

test('store: save, reload, protect a damaged file, restore', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'planner-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = new Store(dir);
  assert.equal((await store.load()).isNew, true);
  await store.save(sample());
  const second = sample(); second.modules[0].name = 'Changed';
  await Promise.all([store.save(sample()), store.save(second)]);
  assert.equal((await new Store(dir).load()).state.modules[0].name, 'Changed');
  await assert.rejects(store.save({ version: 1 }), /missing/);
  assert.equal((await store.load()).state.modules[0].name, 'Changed', 'a rejected save changes nothing');

  await fs.writeFile(store.file, '{oops');
  const damaged = new Store(dir);
  const result = await damaged.load();
  assert.match(result.error, /damaged/);
  await assert.rejects(damaged.save(sample()), /paused/);
  assert.equal(await fs.readFile(store.file, 'utf8'), '{oops');
  await damaged.replace(await damaged.readBackup(result.backups[0].name));
  assert.equal((await new Store(dir).load()).state.modules[0].name, 'Algebra');
  const kept = (await fs.readdir(store.backups)).find((f) => f.startsWith('replaced-'));
  assert.equal(await fs.readFile(path.join(store.backups, kept), 'utf8'), '{oops');
});

test('every interface text has a German translation with the same placeholders', async () => {
  for (const name of ['app', 'html', 'gantt', 'network', 'github', 'timetable']) {
    const code = await fs.readFile(new URL(`../src/ui/${name}.js`, import.meta.url), 'utf8');
    for (const [, a, b] of code.matchAll(/\btr\((?:'([^']+)'|"([^"]+)")/g)) assert.ok(Object.hasOwn(DE, a ?? b), `Missing: ${a ?? b}`);
  }
  const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const [en, de] of Object.entries(DE)) assert.equal(slots(de), slots(en), en);
});

const lesson = (id, over = {}) => ({ id, title: id, moduleId: null, day: 1, start: '08:00', end: '09:30', color: 'blue', ...over });

test('timetable: overlapping classes share the width, touching ones do not', () => {
  const list = [lesson('a'), lesson('b', { start: '09:00', end: '10:00' }), lesson('c', { start: '09:30', end: '10:30' }), lesson('d', { start: '10:30', end: '11:00' }), lesson('e', { day: 2 })];
  assert.deepEqual(dayLayout(list, 1).map((x) => [x.lesson.id, x.lane, x.lanes]), [['a', 0, 2], ['b', 1, 2], ['c', 0, 2], ['d', 0, 1]]);
  assert.deepEqual(overlaps(list).map((p) => p.map((l) => l.id)), [['a', 'b'], ['b', 'c']]);
  assert.deepEqual([hourRange([]), hourRange([lesson('x', { start: '07:15', end: '20:05' })])], [{ first: 8, last: 16 }, { first: 7, last: 21 }]);
});

test('timetable: entries are checked, older files load, and deleting a module keeps its classes', () => {
  const { lessons, showWeekend, ...old } = sample();
  const loaded = m.validate(structuredClone(old));
  assert.deepEqual([loaded.lessons, loaded.showWeekend], [[], false]);
  const bad = (over, message) => assert.throws(() => m.validate({ ...sample(), lessons: [lesson('l', over)] }), message);
  bad({ title: '' }, /title or choose a module/);
  bad({ moduleId: 'gone' }, /does not exist/);
  bad({ start: '' }, /start and an end/);
  bad({ end: '24:00' }, /start and an end/);
  bad({ end: '08:00' }, /after the start/);
  bad({ day: 8 }, /weekday/);
  bad({ color: 'x' }, /color/);
  const s = m.validate({ ...sample(), lessons: [lesson('l', { title: '', moduleId: 'm1' }), lesson('own', { moduleId: 'm1' })] });
  assert.deepEqual(m.validate(m.removeItem(s, 'modules', 'm1')).lessons.map((l) => [l.title, l.moduleId]), [['Algebra', null], ['own', null]]);
  assert.deepEqual(m.removeItem(s, 'lessons', 'l').lessons.map((l) => l.id), ['own']);
});

test('German messages, plurals and prompt headings', (t) => {
  setLanguage('de');
  t.after(() => setLanguage('en'));
  assert.equal(trMessage('Not saved. Module name is required.'), 'Nicht gespeichert. „Modulname“ fehlt noch.');
  assert.equal(trMessage('something unknown'), 'something unknown');
  assert.equal(plural(2, 'agent'), '2 Agenten');
  assert.deepEqual(Object.values(m.ASSIGNMENT_TYPES).map((s) => tr(s)), ['Abgabe', 'Projekt', 'Hardware', 'Betriebssysteme']);
  for (const s of [...Object.values(m.STATUS_LABEL), ...m.PROMPT_FIELDS.map((f) => f[1])]) assert.notEqual(tr(s), s);
  assert.equal(m.composePrompt({ lang: 'de', goal: 'Lernen' }), '## Ziel\nLernen');
});

test('direct handoff: exact prompt, chosen folder and limited permission reach the CLI', async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'planner-run-')));
  process.env.STUDY_PLANNER_CLAUDE = fileURLToPath(new URL('./fake-claude.js', import.meta.url));
  t.after(async () => { delete process.env.STUDY_PLANNER_CLAUDE; await fs.rm(dir, { recursive: true, force: true }); });
  const runner = new ClaudeRunner();
  const text = '--help & del "x" %PATH% $(whoami)\nÜbung – "zwei"';
  const go = async (o) => runner.wait(await runner.start({ text, folder: dir, mode: 'plan', ...o }));
  const done = await go({});
  const seen = JSON.parse(done.result);
  assert.equal(seen.prompt, text);
  assert.equal(seen.cwd.toLowerCase(), dir.toLowerCase());
  assert.deepEqual(seen.args, ['-p', '--output-format', 'json', '--permission-mode', 'plan']);
  assert.deepEqual([done.status, done.costUsd, done.denied, done.tokens.output], ['completed', 0.0123, 1, 6]);

  const limit = await go({ text: 'LIMIT' });
  assert.deepEqual([limit.status, limit.result], ['failed', 'Rate limit reached']);
  const crash = await go({ text: 'CRASH' });
  assert.deepEqual([crash.status, crash.error, crash.tokens, crash.costUsd], ['failed', 'boom', null, null]);

  const id = await runner.start({ text: 'HANG', folder: dir, mode: 'acceptEdits' });
  await assert.rejects(runner.start({ text, folder: dir, mode: 'plan' }), /already working/);
  runner.cancel();
  assert.equal((await runner.wait(id)).status, 'cancelled');
  assert.equal(runner.active, false);

  await assert.rejects(go({ mode: 'bypassPermissions' }), /Unknown permission/);
  await assert.rejects(go({ folder: os.homedir() }), /single project folder/);
  await assert.rejects(go({ folder: 'C:\\' }), /single project folder/);
  await assert.rejects(go({ folder: path.join(dir, 'nope') }), /does not exist/);
  assert.equal(parseResult({ code: 0, out: 'not json', err: '' }).status, 'failed');
});

test('answers are formatted, and never add their own markup', () => {
  const show = (s) => String(markdown(s)).replace(/^<div class="answer">|<\/div>$/g, '');
  assert.equal(show('## Titel\nEin **fetter** und *schräger* `a*b*c` Text'), '<h4 class="big">Titel</h4><p>Ein <strong>fetter</strong> und <em>schräger</em> <code>a*b*c</code> Text</p>');
  assert.equal(show('| A | B |\n|---|---|\n| **1** | `x|y` |\n| 2 |  |\nEnde'), '<div class="table" tabindex="0"><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><strong>1</strong></td><td><code>x|y</code></td></tr><tr><td>2</td><td></td></tr></tbody></table></div><p>Ende</p>');
  assert.equal(show('- eins\n  - zwei\n- drei\n\n1. a\n2. b'), '<ul><li>eins<ul><li>zwei</li></ul></li><li>drei</li></ul><ol start="1"><li>a</li><li>b</li></ol>');
  assert.equal(show('```js\n**kein** <b>\n```'), '<pre tabindex="0">**kein** &#60;b&#62;</pre>');
  assert.equal(show('snake_case_name, 2 * 3 * 4, **offen'), '<p>snake_case_name, 2 * 3 * 4, **offen</p>');
  const evil = show('<img src=x onerror=alert(1)> [klick](javascript:alert(1)) **<script>**');
  assert.doesNotMatch(evil, /<(img|a|script)\b/);
  for (const s of ['', '|', '- ', '```', '>', '**', '| a |\n|---|']) assert.doesNotThrow(() => show(s));
});

/* ---------- Schedule and recorded time ---------- */
const entry = (id, over = {}) => ({ id, assignmentId: 'a1', stepId: null, date: '2026-05-04', seconds: 600, note: '', source: 'manual', createdAt: 'x', updatedAt: 'x', ...over });

test('collision: open deadlines of two modules in one Monday-to-Sunday week', () => {
  const due = (id, moduleId, deadline, over = {}) => work(id, { moduleId, deadline, ...over });
  const weeks = (...list) => time.collisions(list).map((w) => [time.dayString(w.monday), w.moduleCount, w.assignments.map((a) => a.id)]);
  // 4 May 2026 is a Monday, 10 May a Sunday.
  assert.deepEqual(weeks(due('b', 'm2', '2026-05-10'), due('a', 'm1', '2026-05-04')), [['2026-05-04', 2, ['a', 'b']]]);
  assert.deepEqual(weeks(due('a', 'm1', '2026-05-05'), due('b', 'm1', '2026-05-06')), [], 'same module');
  assert.deepEqual(weeks(due('a', 'm1', '2026-05-10'), due('b', 'm2', '2026-05-11')), [], 'Sunday and the next Monday');
  assert.deepEqual(weeks(due('a', 'm1', '2026-05-05'), due('b', 'm2', '2026-05-06', { status: 'completed' })), [], 'completed work');
  assert.deepEqual(weeks(due('a', 'm1', ''), due('b', 'm2', '')), [], 'no deadline');
  assert.deepEqual(weeks(due('a', 'm1', '2026-12-31'), due('b', 'm2', '2027-01-03')), [['2026-12-28', 2, ['a', 'b']]], 'across New Year');
  assert.deepEqual(weeks(due('a', 'm1', '2026-05-05'), due('b', 'm1', '2026-05-06'), due('c', 'm2', '2026-05-07'))[0].slice(1), [2, ['a', 'b', 'c']]);
  assert.deepEqual(['2026-12-31', '2027-01-03', '2027-01-04', '2024-12-30'].map((d) => time.isoWeek(time.dayNumber(d))), [53, 53, 1, 1]);
});

test('time totals: each entry counts once per level, and none stays none', () => {
  const s = sample();
  s.modules.push({ id: 'm2', name: 'Other' });
  s.assignments.push(work('a2'), work('a3', { moduleId: 'm2' }));
  s.timeEntries = [entry('t1', { stepId: 's1' }), entry('t2', { seconds: 90 }), entry('t3', { assignmentId: 'a2', date: '2026-05-06', seconds: 30 })];
  m.validate(s);
  assert.equal(time.timeTotal(time.entriesOfStep(s, 's1')), 600);
  assert.equal(time.timeTotal(time.entriesOfAssignment(s, 'a1')), 690);
  assert.equal(time.timeTotal(time.entriesOfModule(s, 'm1')), 720);
  assert.equal(time.timeTotal(time.entriesOfModule(s, 'm2')), null);
  assert.deepEqual(time.workDays(time.entriesOfModule(s, 'm1')), [['2026-05-04', 690], ['2026-05-06', 30]], 'the free day in between stays free');
  assert.deepEqual([40, 60, 3600, 5430].map(time.formatDuration), ['40 s', '1 min', '1 h', '1 h 30 min']);
});

test('timer: only one, measured by the clock, saved once', () => {
  const start = new Date(2026, 4, 4, 10, 0, 0, 500);
  const s = time.startTimer(sample(), { assignmentId: 'a1', stepId: 's1' }, start);
  assert.throws(() => time.startTimer(s, { assignmentId: 'a1' }), /already running/);
  const reloaded = m.validate(JSON.parse(JSON.stringify(s)));
  const done = m.validate(time.stopTimer(reloaded, new Date(+start + 5025_900)));
  assert.deepEqual(done.timeEntries.map((e) => [e.assignmentId, e.stepId, e.date, e.seconds, e.source]), [['a1', 's1', '2026-05-04', 5025, 'timer']]);
  assert.equal(done.timer, null);
  assert.throws(() => time.stopTimer(done), /No timer/);
  assert.equal(time.stopTimer(s, new Date(+start + 400)).timeEntries.length, 0);
  assert.throws(() => time.stopTimer(s, new Date(+start - 5000)), /clock/);
});

test('timer past midnight: one entry per day, nothing lost', () => {
  const parts = time.splitByDay(new Date(2026, 4, 4, 23, 30, 0, 700), new Date(2026, 4, 6, 1, 0, 0, 900));
  assert.deepEqual(parts.map((p) => p.date), ['2026-05-04', '2026-05-05', '2026-05-06']);
  assert.equal(parts.reduce((n, p) => n + p.seconds, 0), 25.5 * 3600);
  assert.equal(parts[1].seconds, 86400);
});

test('deleting: time of a task stays on its assignment, time of an assignment goes with it', () => {
  const s = { ...sample(), timeEntries: [entry('t1', { stepId: 's1' }), entry('t2')], timer: { assignmentId: 'a1', stepId: 's1', startedAt: '2026-05-04T10:00:00Z' } };
  const noStep = m.validate(m.removeItem(s, 'steps', 's1'));
  assert.deepEqual([time.timeTotal(time.entriesOfAssignment(noStep, 'a1')), noStep.timer.stepId], [1200, null]);
  assert.equal(m.removeItem(s, 'timeEntries', 't2').timeEntries.length, 1);
  const none = m.validate(m.removeItem(s, 'assignments', 'a1'));
  assert.deepEqual([none.timeEntries, none.timer], [[], null]);
});

test('planned dates and time entries are checked; older files load unchanged', () => {
  const bad = (change, message) => { const s = sample(); change(s); assert.throws(() => m.validate(s), message); };
  bad((s) => { s.steps[0].plannedStart = '2026-05-04'; }, /Add an end/);
  bad((s) => { Object.assign(s.steps[0], { plannedStart: '2026-05-04', plannedEnd: '2026-05-03' }); }, /after the end/);
  bad((s) => { s.steps[0].plannedEnd = '2026-02-30'; }, /invalid planned date/);
  bad((s) => { s.assignments[0].plannedStart = '2026-05-04'; }, /needs a deadline/);
  bad((s) => { s.assignments[0].memory = 5; }, /invalid memory log/);
  bad((s) => { s.assignments[0].hardwareNotes = 5; }, /invalid note/);
  bad((s) => { s.timeEntries = [entry('t', { seconds: 0 })]; }, /invalid duration/);
  bad((s) => { s.timeEntries = [entry('t', { assignmentId: 'gone' })]; }, /does not exist/);
  const { timeEntries, timer, ...old } = sample();
  old.assignments[0].actualHours = 3;
  const loaded = m.validate(structuredClone(old));
  assert.deepEqual([loaded.timeEntries, loaded.timer], [[], null]);
  assert.deepEqual({ ...loaded, timeEntries: undefined, timer: undefined }, { ...old, timeEntries: undefined, timer: undefined });
});

test('chart covers all dates in whole weeks, but not a mistyped year', () => {
  const s = sample(), today = time.dayNumber('2026-05-10');
  s.assignments[0].deadline = '2026-09-01';
  s.timeEntries = [entry('t', { date: '2026-01-15' })];
  s.steps[0].plannedEnd = '2099-01-01';
  const { start, end, hidden } = chartRange(s, 'month', today);
  assert.ok(start <= time.dayNumber('2026-01-15') && end >= time.dayNumber('2026-09-01') && end < today + 800);
  assert.deepEqual([time.mondayOf(start), (end - start + 1) % 7, hidden], [start, 0, 1]);
});

/* ---------- Network plan ---------- */
const task = (id, durationDays, predecessors = [], over = {}) => ({ id, assignmentId: 'a1', agentId: null, title: id, status: 'not-started', revisions: 0, additions: 0, files: [], durationDays, predecessors, ...over });
const values = (plan) => Object.fromEntries(plan.nodes.map((n) => [n.id, [n.faz, n.fez, n.saz, n.sez, n.gp, n.fp]]));

test('network plan: earliest and latest times, floats and critical path', () => {
  const plan = networkPlan([task('D', 1, ['B', 'C']), task('A', 2), task('B', 5, ['A']), task('C', 3, ['A']), task('free', 90)]);
  assert.equal(plan.total, 8);
  assert.deepEqual(values(plan), { A: [0, 2, 0, 2, 0, 0], B: [2, 7, 2, 7, 0, 0], C: [2, 5, 4, 7, 2, 2], D: [7, 8, 7, 8, 0, 0] });
  assert.deepEqual(plan.nodes.filter((n) => n.critical).map((n) => n.id), ['A', 'B', 'D']);
  assert.deepEqual(plan.unlinked.map((s) => s.id), ['free'], 'an unlinked task does not change the result');
});

test('network plan: free float differs from total float, and several ends are possible', () => {
  const plan = networkPlan([task('A', 1), task('B', 6, ['A']), task('C', 1, ['A']), task('E', 2, ['C'])]);
  assert.deepEqual(values(plan), { A: [0, 1, 0, 1, 0, 0], B: [1, 7, 1, 7, 0, 0], C: [1, 2, 4, 5, 3, 0], E: [2, 4, 5, 7, 3, 3] });
});

test('network plan: planned dates win over the duration, and a missing duration stops the calculation', () => {
  const dated = networkPlan([task('A', 9, [], { plannedStart: '2026-05-04', plannedEnd: '2026-05-06' }), task('B', 1, ['A'])]);
  assert.equal(dated.total, 4);
  const open = networkPlan([task('A', null), task('B', 1, ['A'])]);
  assert.deepEqual([open.total, open.missing.map((n) => n.id), open.nodes[1].faz], [null, ['A'], undefined]);
  assert.deepEqual(networkPlan(sample().steps).nodes, [], 'tasks from before have no links');
});

test('network links: circles and foreign tasks are refused, deleting a task removes its links', () => {
  const s = (...steps) => ({ ...sample(), assignments: [work('a1'), work('a2')], steps });
  assert.throws(() => m.validate(s(task('A', 1, ['B']), task('B', 1, ['A']))), /circle/);
  assert.throws(() => m.validate(s(task('A', 1, ['A']))), /circle/);
  assert.throws(() => m.validate(s(task('A', 1, ['X']), task('X', 1, [], { assignmentId: 'a2' }))), /elsewhere/);
  assert.throws(() => m.validate(s(task('A', 0))), /at least 1/);
  const next = m.validate(m.removeItem(s(task('A', 1), task('B', 1, ['A'])), 'steps', 'A'));
  assert.deepEqual(next.steps[0].predecessors, []);
});

test('git status output: branch, kinds of change, odd file names', () => {
  const s = parseStatus(['# branch.oid abc', '# branch.head main', '# branch.upstream origin/main', '# branch.ab +2 -1',
    '1 .M N... 100644 100644 100644 a b my file.txt', '1 A. N... 0 1 1 a b new.txt', '1 .D N... 1 1 0 a b gone.txt',
    '2 R. N... 1 1 1 a b R100 to here.txt', 'from here.txt', 'u UU N... 1 1 1 1 a b c both.txt', '? ünï – code.md', ''].join('\0'));
  assert.deepEqual([s.branch, s.upstream, s.ahead, s.behind, s.empty], ['main', 'origin/main', 2, 1, false]);
  assert.deepEqual(s.files, [{ path: 'my file.txt', kind: 'changed' }, { path: 'new.txt', kind: 'new' }, { path: 'gone.txt', kind: 'deleted' },
    { path: 'to here.txt', kind: 'renamed', from: 'from here.txt' }, { path: 'both.txt', kind: 'conflict' }, { path: 'ünï – code.md', kind: 'new' }]);
});

test('only github.com addresses count as GitHub, and links are checked', () => {
  for (const u of ['https://github.com/me/My.Repo.git', 'https://me@github.com/me/My.Repo', 'git@github.com:me/My.Repo.git', 'ssh://git@github.com/me/My.Repo.git']) assert.equal(git.repoOf(u), 'me/My.Repo');
  for (const u of ['', 'https://github.com.evil.com/me/x', 'https://example.com/github.com/me/x', 'https://github.com/me', 'C:/me/x']) assert.equal(git.repoOf(u), null);
  for (const r of ['me/..', '../x', 'me/x/y', '-u/x', 'me/x?y', '', null]) assert.equal(m.isRepo(r), false, String(r));
  const s = sample();
  Object.assign(s.assignments[0], { repo: 'me/Demo', repoFolder: 'C:\\work\\Demo' });
  assert.equal(m.validate(s).assignments[0].repo, 'me/Demo');
  s.assignments[0].repo = 'https://github.com/me/Demo';
  assert.throws(() => m.validate(s), /invalid GitHub link/);
});

test('git: copy, commit chosen files, upload what was confirmed, get changes, never merge or force', async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'planner-git-')));
  const box = await gitSandbox(dir);
  t.after(async () => { box.restore(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const folder = await git.gitClone({ repo: 'me/Demo', parent: dir });
  assert.equal(folder, path.join(dir, 'Demo'));
  await assert.rejects(git.gitClone({ repo: 'me/Demo', parent: dir }), /already exists/);
  const write = (f, text) => fs.writeFile(path.join(folder, f), text);
  const state = () => git.gitStatus(folder);
  const push = (s) => git.gitPush({ folder, repo: s.repo, branch: s.branch, head: s.head });
  let s = await state();
  assert.deepEqual([s.repo, s.branch, s.upstream, s.ahead, s.files.length], ['me/Demo', 'main', 'origin/main', 0, 0]);

  await write('a [1].txt', 'a'); await write('*.txt', 'x').catch(() => {}); await write('private.txt', 'p'); await write('README.md', '# Changed\n');
  await assert.rejects(git.gitCommit({ folder, message: ' ', files: ['README.md'] }), /Describe/);
  await assert.rejects(git.gitCommit({ folder, message: 'x', files: [] }), /at least one/);
  await assert.rejects(git.gitCommit({ folder, message: 'x', files: ['README.md', '../other/README.md'] }), /in the meantime/);
  await git.gitCommit({ folder, message: '-m "Ä" $(whoami)', files: ['a [1].txt', 'README.md'] });
  s = await state();
  assert.equal(s.waiting[0].title, '-m "Ä" $(whoami)');
  assert.ok(s.files.some((f) => f.path === 'private.txt'), 'a file that was not chosen stays uncommitted');
  assert.equal(box.run(folder, 'show', '--name-only', '--format=', 'HEAD').includes('private'), false);

  box.run(folder, 'mv', 'a [1].txt', 'b.txt'); await write('c.txt', 'c');
  assert.equal((await state()).files.find((f) => f.path === 'b.txt').from, 'a [1].txt');
  await assert.rejects(push(s = { ...s, head: '0'.repeat(40) }), /in the meantime/);
  await git.gitCommit({ folder, message: 'Rename', files: ['b.txt'] });
  assert.deepEqual((await state()).files.map((f) => f.path).filter((f) => /^[abc]/.test(f)), ['c.txt']);
  await push(await state());
  s = await state();
  assert.deepEqual([s.ahead, box.run(box.demo, 'rev-parse', 'main')], [0, s.head]);

  box.run(box.other, 'pull', '-q'); await box.elsewhere('new.txt', 'n');
  await git.gitFetch(folder);
  assert.equal((await state()).behind, 1);
  await git.gitPull(folder);
  assert.equal(await fs.readFile(path.join(folder, 'new.txt'), 'utf8'), 'n');

  await box.elsewhere('theirs.txt', 't');
  await git.gitCommit({ folder, message: 'Mine', files: ['c.txt'] });
  s = await state();
  const remote = box.run(box.demo, 'rev-parse', 'main');
  await assert.rejects(push(s), /not on this PC yet/);
  await assert.rejects(git.gitPull(folder), /both have new commits/);
  assert.deepEqual([(await state()).head, box.run(box.demo, 'rev-parse', 'main')], [s.head, remote], 'nothing changed on either side');

  box.run(folder, 'switch', '-q', '-c', 'idea');
  s = await state();
  assert.deepEqual([s.upstream, s.ahead], [null, 1]);
  await push(s);
  assert.equal((await state()).upstream, 'origin/idea');

  await fs.mkdir(path.join(folder, 'inner')); await fs.mkdir(path.join(dir, 'plain'));
  await assert.rejects(git.gitStatus(path.join(folder, 'inner')), /main folder/);
  await assert.rejects(git.gitStatus(path.join(dir, 'plain')), /not a Git project/);
  const fresh = path.join(dir, 'fresh');
  box.run(dir, 'init', '-q', fresh);
  await fs.writeFile(path.join(fresh, 'first.txt'), '1');
  assert.deepEqual([(await git.gitStatus(fresh)).empty, (await git.gitStatus(fresh)).repo], [true, null]);
  await git.gitCommit({ folder: fresh, message: 'First', files: ['first.txt'] });
  assert.equal((await git.gitStatus(fresh)).recent[0].title, 'First');
});

test('GitHub: a commit shows its files and the README of that time, and older commits come in pages', async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'planner-log-')));
  const box = await gitSandbox(dir);
  const real = globalThis.fetch;
  t.after(async () => { globalThis.fetch = real; box.restore(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const sha = (n) => String(n).padStart(40, 'a');
  const commit = (n) => ({ sha: sha(n), commit: { message: `Change ${n}\n\nWhy`, author: { name: 'Me', date: '2026-05-01T10:00:00Z' } } });
  const asked = [];
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    asked.push(u.pathname + u.search);
    if (u.pathname.endsWith('/commits')) return Response.json(Array.from({ length: u.searchParams.get('page') === '1' ? 20 : 2 }, (_, i) => commit(i)));
    if (u.pathname.endsWith(`/commits/${sha(1)}`)) return Response.json({ ...commit(1), parents: [{ sha: sha(0) }], stats: { additions: 3, deletions: 1 }, files: [
      { filename: 'new.js', status: 'added', additions: 2, deletions: 0, patch: '@@ +1 @@' }, { filename: 'b.js', previous_filename: 'a.js', status: 'renamed', additions: 1, deletions: 1 }, { filename: 'old.js', status: 'removed', additions: 0, deletions: 0 }] });
    if (u.pathname.endsWith('/readme')) return new Response('# Old');
    if (u.pathname.includes('/git/trees/')) return Response.json({ tree: [{ path: 'src', type: 'tree' }, { path: 'src/b.js', type: 'blob' }], truncated: false });
    return new Response('{}', { status: 422 });
  };
  const first = await githubCommits({ repo: 'me/r1', page: 1 });
  const second = await githubCommits({ repo: 'me/r1', page: 2 });
  assert.deepEqual([first.commits.length, first.more, second.commits.length, second.more], [20, true, 2, false]);
  const c = await githubCommit({ repo: 'me/r1', id: sha(1) });
  assert.deepEqual([c.title, c.message, c.parent, c.readme, c.files, c.additions, c.deletions], ['Change 1', 'Why', sha(0), '# Old', ['src/b.js'], 3, 1]);
  assert.deepEqual(c.changed.map((f) => [f.path, f.kind, f.from]), [['new.js', 'new', ''], ['b.js', 'renamed', 'a.js'], ['old.js', 'deleted', '']]);
  assert.ok(asked.includes(`/repos/me/r1/readme?ref=${sha(1)}`), 'the README is read from that commit, not the current state');
  await assert.rejects(githubCommit({ repo: 'me/r1', id: sha(9) }), /does not show this commit/);
  await assert.rejects(githubCommit({ repo: 'me/r1', id: '../../user' }), /valid commit/);
});

test('GitHub: lists all pages, survives empty repositories, explains errors and keeps the sign-in out', async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'planner-hub-')));
  const box = await gitSandbox(dir);
  const real = globalThis.fetch;
  t.after(async () => { globalThis.fetch = real; box.restore(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const repo = (i) => ({ full_name: `me/r${i}`, private: i === 1, description: null, language: null, default_branch: 'main', archived: false, pushed_at: '2026-05-01T10:00:00Z', open_issues_count: 2 });
  const asked = [];
  let answer = (u) => {
    if (u.pathname === '/user') return Response.json({ login: 'me' });
    if (u.pathname === '/user/repos') return Response.json(Array.from({ length: u.searchParams.get('page') === '1' ? 100 : 3 }, (_, i) => repo(i)));
    if (u.pathname === '/repos/me/r1') return Response.json(repo(1));
    return new Response('{}', { status: u.pathname.endsWith('/commits') ? 409 : 404 });
  };
  globalThis.fetch = async (url, options) => { asked.push([url, options.method, options.headers.Authorization]); return answer(new URL(url)); };
  const all = await githubRepos();
  assert.deepEqual([all.login, all.repos.length, all.more], ['me', 103, false]);
  const one = await githubRepo('me/r1');
  assert.deepEqual([one.private, one.commits, one.files, one.readme, one.openIssues], [true, [], [], '', 2]);
  assert.ok(!JSON.stringify([all, one]).includes('made-up'));
  assert.ok(asked.every(([url, method, auth]) => url.startsWith('https://api.github.com/') && !method && auth === 'Bearer made-up'), 'only reads');
  await assert.rejects(githubRepo('me/../../user'), /valid repository name/);
  for (const [status, text] of [[401, /did not accept/], [404, /does not show/], [429, /no more requests/], [500, /error 500/]]) { answer = () => new Response('{}', { status }); await assert.rejects(githubRepo('me/r1'), text); }
  answer = () => { throw new TypeError('fetch failed'); };
  await assert.rejects(githubRepos(), /could not be reached/);
  await fs.writeFile(path.join(dir, 'gitconfig'), '');
  await assert.rejects(githubRepos(), /not signed in/);
});
