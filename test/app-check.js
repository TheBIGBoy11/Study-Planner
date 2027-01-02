// Runs the real app window against temporary data and clicks through the main workflow.
// The clipboard and browser are stubbed, so nothing outside the temporary folder is touched.
import { app, BrowserWindow, clipboard, dialog, nativeTheme, shell } from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gitSandbox } from './git-sandbox.js';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'planner-app-'));
const shots = process.env.STUDY_PLANNER_SHOTS;
app.commandLine.appendSwitch('lang', 'en-US');
process.env.STUDY_PLANNER_DATA = path.join(dir, 'data');
process.env.STUDY_PLANNER_SESSIONS = path.join(dir, 'sessions');
await fs.mkdir(path.join(dir, 'sessions', 'proj'), { recursive: true });
const row = (o) => JSON.stringify({ sessionId: 'S1', timestamp: '2026-05-01T10:00:00Z', ...o });
await fs.writeFile(path.join(dir, 'sessions', 'proj', 'S1.jsonl'), [
  row({ type: 'custom-title', customTitle: 'Test session' }),
  row({ type: 'user', uuid: 'u1', message: { content: 'Imported <b>prompt</b>' } }),
  row({ type: 'assistant', message: { id: 'r', usage: { input_tokens: 5, cache_creation_input_tokens: 5, cache_read_input_tokens: 7, output_tokens: 20 }, content: [{ type: 'tool_use', id: 't', name: 'Write', input: { file_path: 'C:/work/solver.py' } }] } }),
  row({ type: 'user', uuid: 'u2', toolUseResult: {}, message: { content: [{ type: 'tool_result', tool_use_id: 't' }] } }),
].join('\n'));

process.env.STUDY_PLANNER_CLAUDE = path.join(dir, 'missing.js');
await fs.mkdir(path.join(dir, 'project'));
let picked = path.join(dir, 'project');
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });

if (process.env.STUDY_PLANNER_SAMPLE) process.env.FAKE_ANSWER = await fs.readFile(process.env.STUDY_PLANNER_SAMPLE, 'utf8');

// GitHub is replaced by local folders and made-up answers. Nothing reaches the internet.
const box = await gitSandbox(dir);
let online = true;
globalThis.fetch = async (url) => {
  if (!online) throw new TypeError('fetch failed');
  const { pathname, searchParams } = new URL(url);
  const repo = (name, more) => ({ full_name: name, private: false, description: '', language: 'JavaScript', default_branch: 'main', archived: false, pushed_at: '2026-05-01T10:00:00Z', open_issues_count: 0, ...more });
  if (pathname === '/user') return Response.json({ login: 'me' });
  if (pathname === '/user/repos') return Response.json([repo('me/Demo', { description: 'Path search <b>' }), repo('me/Notes', { private: true })]);
  if (pathname === '/repos/me/Demo') return Response.json(repo('me/Demo'));
  const commit = (n, message) => ({ sha: String(n).padStart(40, 'a'), commit: { message, author: { name: 'Me', date: '2026-05-01T10:00:00Z' } } });
  const [newest, oldest] = [commit(30, 'First version\n\nMore'), commit(1, 'Very old')];
  if (pathname === '/repos/me/Demo/commits') return Response.json(searchParams.get('page') === '1' ? [newest, ...Array.from({ length: 19 }, (_, i) => commit(29 - i, `Step ${29 - i}`))] : [oldest]);
  if (pathname === `/repos/me/Demo/commits/${newest.sha}`) return Response.json({ ...newest, parents: [{ sha: oldest.sha }], stats: { additions: 2, deletions: 1 }, files: [{ filename: 'src/find.js', status: 'modified', additions: 2, deletions: 1, patch: '-old line\n+<b>new line' }] });
  if (pathname === `/repos/me/Demo/commits/${oldest.sha}`) return Response.json({ ...oldest, parents: [], stats: { additions: 1, deletions: 0 }, files: [{ filename: 'start.txt', status: 'added', additions: 1, deletions: 0 }] });
  if (pathname.startsWith('/repos/me/Demo/git/trees/')) return Response.json({ tree: (pathname.endsWith(oldest.sha) ? ['start.txt'] : ['README.md', 'src/find.js']).map((path) => ({ path, type: 'blob' })) });
  if (pathname === '/repos/me/Demo/readme' && searchParams.get('ref') === oldest.sha) return new Response('{}', { status: 404 });
  if (pathname === '/repos/me/Demo/readme' && searchParams.get('ref')) return new Response('# Demo\n\nREADME from back then');
  if (pathname === '/repos/me/Demo/contents') return Response.json([{ name: 'README.md', type: 'file' }, { name: 'src', type: 'dir' }]);
  if (pathname === '/repos/me/Demo/readme') return new Response('# Demo\n\nHello **there** <img src=x onerror=alert(1)>');
  return new Response('{}', { status: 404 });
};

let copied = '';
const opened = [];
clipboard.writeText = (t) => { copied = t; };
clipboard.readText = () => copied;
shell.openExternal = async (u) => { opened.push(u); };

let code = 0;
const passed = (t) => console.log(`ok  ${t}`);
const deadlineGuard = setTimeout(() => { console.error('Timed out'); app.exit(1); }, 180000);
await import('../src/main.js');

// Not awaited at the top level: Electron only becomes ready once this file has finished loading.
async function run() {
try {
  await app.whenReady();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  while (!BrowserWindow.getAllWindows()[0]) await wait(50);
  const wc = BrowserWindow.getAllWindows()[0].webContents;
  // Stray clicks and keys by the person at the PC must not change the result.
  BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true);
  // Screenshots need a visible window. Otherwise it stays minimised and out of the way.
  if (!shots) { BrowserWindow.getAllWindows()[0].minimize(); BrowserWindow.getAllWindows()[0].on('show', () => BrowserWindow.getAllWindows()[0]?.minimize()); }
  wc.on('before-input-event', (e, input) => { e.preventDefault(); if (input.type === 'keyDown') console.log('    (ignored a real key press)'); });
  const problems = [];
  wc.on('console-message', (e) => { if (e.level === 'error') problems.push(e.message); });
  const js = (s) => wc.executeJavaScript(s);
  const until = async (expr, what = expr) => {
    for (let i = 0; i < 80; i++) { if (await js(`Boolean(${expr})`).catch(() => false)) return; await wait(50); }
    throw new Error(`Never happened: ${what}\nPage: ${await js('document.body.innerText')}`);
  };
  const sees = (t, where = '#main') => until(`document.querySelector('${where}')?.innerText.includes(${JSON.stringify(t)})`, `"${t}" in ${where}`);
  const click = async (label, where = '#main') => {
    const find = `[...document.querySelectorAll('${where} button')].find((b) => !b.hidden && b.innerText.trim().startsWith(${JSON.stringify(label)}))`;
    await until(find, `button "${label}" in ${where}`);
    await js(`${find}.click()`);
  };
  const type = (name, value, where = 'dialog[open]') => js(`(() => { const e = document.querySelector('${where} [name="${name}"]'); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const submit = async (values, label) => {
    await until("document.querySelector('dialog[open]')", 'dialog[open]');
    for (const [k, v] of Object.entries(values)) await type(k, v);
    await click(label, 'dialog[open]');
    await until("!document.querySelector('dialog[open]')", `dialog closes after "${label}"`);
  };
  const shot = async (name) => { if (!shots) return; await wait(250); await fs.writeFile(path.join(shots, `${name}.png`), (await wc.capturePage()).toPNG()); };
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const data = async () => JSON.parse(await fs.readFile(path.join(dir, 'data', 'planner.json'), 'utf8'));

  await sees('Start with your first module');
  await shot('1-empty');
  passed('first run shows an empty planner');

  await click('Add module');
  await until("document.querySelector('dialog[open]')");
  await click('Add module', 'dialog[open]');
  await sees('Name is required', 'dialog[open]');
  await js(`document.querySelector('dialog [value="sigma"]').checked = true`);
  await submit({ name: 'Linear Algebra' }, 'Add module');
  await sees('No assignments in this module');
  await click('Add assignment');
  await submit({ title: 'Problem set 4', type: 'operating-systems', deadline: day(12), effortHours: '6.5' }, 'Add');
  await sees('Problem set 4');
  await sees('Operating systems');
  assert.equal((await data()).assignments[0].type, 'operating-systems');
  await click('Add module', '#nav');
  await submit({ name: 'Algorithms <img src=x onerror=alert(1)>' }, 'Add module');
  await click('Add assignment');
  await submit({ title: 'Path finder', type: 'project', deadline: day(2), progress: '40' }, 'Add');
  passed('modules and assignments can be added, and required fields are checked');

  await sees('Path finder');
  await click('Add agent');
  await submit({ name: 'Planner', kind: 'master', role: 'Coordinates' }, 'Add agent');
  for (const n of ['Coder', 'Tester']) { await click('Add agent'); await submit({ name: n, kind: 'sub' }, 'Add agent'); }
  await sees('3 (1 master, 2 sub-agents)');
  passed('master and sub-agents are counted individually');

  await click('Coder');
  await sees('No session linked');
  await sees('Not recorded');
  await click('Log a task');
  await submit({ title: 'Write the search', result: 'Works on small graphs', files: 'search.py\ngrid.py', additions: '1' }, 'Save');
  await sees('1 addition');
  await click('+1');
  await sees('1 revision');
  let s = (await data()).steps[0];
  assert.deepEqual([s.revisions, s.additions, s.files.length], [1, 1, 2]);
  passed('one task can count as both a revision and an addition');

  await click('Import session');
  await click('Preview', 'dialog[open]');
  await sees('Import this session?', 'dialog[open]');
  await submit({}, 'Import');
  await sees('10 in, 20 out');
  await sees('C:/work/solver.py');
  await sees('Imported <b>prompt</b>');
  s = (await data()).steps;
  assert.equal(s.length, 1);
  await shot('2-agent');
  passed('session import adds prompts, tokens and files, and leaves counters alone');

  await click('Path finder');
  await sees('3 (1 master');
  await shot('3-assignment');
  await click('Write prompt');
  await until("document.querySelector('#prompt-form')");
  await type('goal', 'Speed up the search', '#prompt-form');
  await type('criteria', 'All tests pass', '#prompt-form');
  await sees('## Goal\nSpeed up the search', '#preview');
  await click('Overview', '#nav');
  await sees('Discard unsaved changes?', 'dialog[open]');
  await click('Cancel', 'dialog[open]');
  await until("!document.querySelector('dialog[open]') && document.querySelector('#prompt-form [name=goal]').value === 'Speed up the search'");
  await click('Save');
  await sees('Edit prompt');
  assert.equal(copied, ''); assert.deepEqual(opened, []);
  await shot('4-prompt');
  passed('prompts are written and saved without any handoff; unsaved text is protected');

  await click('Copy prompt');
  await sees('## Goal\nSpeed up the search', 'dialog[open]');
  assert.equal(copied, '', 'opening the dialog copies nothing');
  await shot('5-handoff');
  await click('Cancel', 'dialog[open]');
  await until("!document.querySelector('dialog[open]')");
  assert.equal(copied, '');
  await click('Copy prompt');
  await submit({ target: 'Mammut' }, 'Copy prompt');
  await sees('Copied for Mammut');
  assert.equal(copied, '## Goal\nSpeed up the search\n\n## Completion criteria\nAll tests pass');
  assert.deepEqual(opened, []);
  await click('Copy prompt');
  await submit({}, 'Copy and open Claude Code');
  await sees('Copied for Claude Code');
  assert.deepEqual(opened, ['https://claude.ai/code']);
  const prompt = (await data()).prompts.find((p) => p.source === 'manual');
  assert.equal(prompt.handoffs.length, 2);
  assert.ok(prompt.moduleId && prompt.assignmentId);
  passed('handoff happens only after confirming, and keeps the exact text');

  await click('Send to Claude Code');
  await sees('Sign in to Claude Code first', 'dialog[open]');
  await shot('12-setup');
  process.env.STUDY_PLANNER_CLAUDE = fileURLToPath(new URL('./fake-claude.js', import.meta.url));
  await click('Check again', 'dialog[open]');
  await sees('Send to Claude Code?', 'dialog[open]');
  await click('Send and start', 'dialog[open]');
  await sees('Choose a project folder first.', 'dialog[open]');
  await click('Choose folder', 'dialog[open]');
  await sees('project', '#folder');
  await shot('13-send');
  assert.equal((await data()).prompts.some((p) => p.runs), false, 'nothing starts before confirming');
  await submit({}, 'Send and start');
  await sees('Finished'); if (!process.env.FAKE_ANSWER) await sees('Speed up the search', '#runs'); await sees('7 in, 6 out', '#runs');
  await js("document.querySelector('#lang').click()"); await sees('Fertig', '#runs');
  await js("document.querySelector('#runs').scrollIntoView()");
  await shot('14-run'); await js("document.querySelector('#lang').click()");
  await type('goal', 'HANG', '#prompt-form');
  await click('Send to Claude Code');
  await submit({ mode: 'acceptEdits' }, 'Send and start');
  await sees('Claude Code is working', '#runs');
  await type('context', 'typed while running', '#prompt-form');
  await click('Save');
  await click('Stop');
  await sees('Stopped', '#runs');
  const sent = (await data()).prompts.find((p) => p.source === 'manual');
  assert.deepEqual(sent.runs.map((r) => [r.status, r.mode]), [['completed', 'plan'], ['cancelled', 'acceptEdits']]);
  assert.equal(sent.context, 'typed while running');
  passed('direct handoff needs setup, a folder and a confirmation; the result is kept and a run can be stopped');

  await click('Overview', '#nav');
  await sees('2 days left');
  const order = () => js("[...document.querySelectorAll('.assignment .name')].map((e) => e.innerText)");
  assert.deepEqual(await order(), ['Path finder', 'Problem set 4']);
  await shot('6-overview');
  if (shots) { nativeTheme.themeSource = 'light'; await wait(4000); await shot('6-overview-light'); nativeTheme.themeSource = 'system'; }
  await js("(() => { const e = document.querySelector('[data-change=sort]'); e.value = 'module'; e.dispatchEvent(new Event('change', { bubbles: true })); })()");
  assert.deepEqual(await order(), ['Path finder', 'Problem set 4']);
  assert.equal(await js("document.querySelectorAll('#main img, #nav img').length"), 0);
  passed('overview sorts by deadline and shows entered text safely');

  await js("document.querySelector('#lang').click()");
  await sees('Noch 2 Tage'); await sees('Abgaben und Projekte'); await sees('Übersicht', '#nav');
  await shot('10-german');
  await click('Path finder');
  await sees('3 (1 Master, 2 Sub-Agents)'); await sees('Tatsächlicher Aufwand');
  await shot('11-german-assignment');
  await click('Agent hinzufügen');
  await until("document.querySelector('dialog[open]')");
  await click('Agent hinzufügen', 'dialog[open]');
  await sees('„Name“ fehlt noch.', 'dialog[open]');
  await click('Abbrechen', 'dialog[open]');
  await click('Prompt schreiben');
  await until("document.querySelector('#prompt-form')");
  await type('goal', 'Testen', '#prompt-form');
  await sees('## Ziel', '#preview');
  await js("document.querySelector('#lang').click()");
  await sees('New prompt');
  assert.equal(await js("document.querySelector('#prompt-form [name=goal]').value"), 'Testen', 'switching keeps unsaved text');
  await sees('## Ziel', '#preview');
  await js("document.querySelector('#lang').click()");
  await click('Übersicht', '#nav');
  await click('Änderungen verwerfen', 'dialog[open]');
  await sees('Sortieren nach');
  wc.reload();
  await sees('Sortieren nach');
  await js("document.querySelector('#lang').click()");
  await sees('Sort by');
  passed('the language switch works everywhere, keeps unsaved text and is remembered');

  await click('Data and sources', '#nav');
  await sees('Not implemented');
  await shot('7-data');
  await click('Overview', '#nav');
  await click('Path finder');
  await js("(() => { const e = document.querySelector('[data-change=status]'); e.value = 'completed'; e.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await sees('When you set the status');
  assert.ok(await js("[...document.querySelectorAll('.facts div')].find((d) => d.innerText.startsWith('Actual time spent')).innerText.includes('Not recorded')"));
  passed('completing work does not invent the time spent');

  // Schedule, time entries and timer
  const choose = (label) => js(`(() => { const e = document.querySelector('dialog[open] [name="target"], dialog[open] [name="owner"]'); e.value = [...e.options].find((o) => o.text.endsWith(${JSON.stringify(label)})).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const inRow = (title, what) => `[...document.querySelectorAll('.g-row')].find((r) => r.querySelector('.name')?.innerText === ${JSON.stringify(title)}).querySelectorAll('${what}')`;
  const shape = (title, what) => js(`[...${inRow(title, what)}].map((e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); })`);
  await js("(() => { const e = document.querySelector('[data-change=status]'); e.value = 'in-progress'; e.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await until("document.querySelector('[data-change=status]').value === 'in-progress'");
  await click('Schedule', '#nav');
  await sees('Problem set 4');
  assert.equal(await js("document.querySelectorAll('.notice, .g-clash').length"), 0, 'different weeks give no warning');
  assert.deepEqual([(await shape('Path finder', '.milestone')).length, (await shape('Path finder', '.planned')).length], [1, 0], 'only a deadline is a milestone');
  await click('Plan a task');
  await until("document.querySelector('dialog[open]')");
  await choose('Path finder');
  await type('title', 'Plan the tests');
  await type('plannedStart', day(-6));
  await click('Save', 'dialog[open]');
  await sees('Add an end or a duration', 'dialog[open]');
  await type('days', '4');
  assert.equal(await js("document.querySelector('dialog[open] [name=plannedEnd]').value"), day(-3));
  await type('plannedEnd', day(-8));
  await click('Save', 'dialog[open]');
  await sees('The planned start is after the end.', 'dialog[open]');
  await submit({ plannedEnd: day(-3) }, 'Save');
  await sees('Plan the tests');
  assert.equal(await js(`${inRow('Plan the tests', '.planned.overdue')}.length`), 1);
  passed('tasks can be planned with an end or a duration, and overdue ones stand out');

  for (const [date, hours, minutes] of [[day(-5), '1', '30'], [day(-3), '2', ''], [day(-1), '', '45']]) {
    await click('Enter time');
    await until("document.querySelector('dialog[open]')");
    await choose('› Plan the tests');
    if (!hours) { await type('date', day(1)); await click('Save', 'dialog[open]'); await sees('in the future', 'dialog[open]'); }
    await submit({ date, hours, minutes, note: 'Notes <b>' }, 'Save');
  }
  await sees('4 h 15 min');
  const planned = (await shape('Plan the tests', '.planned'))[0];
  const actual = await shape('Plan the tests', '.actual');
  assert.equal(actual.length, 3, 'one section per work day');
  assert.ok(actual[1][0] >= actual[0][0] + actual[0][2] + 10, 'the free day in between stays empty');
  assert.ok(actual[2][0] >= planned[0] + planned[2], 'work after the planned end is shown');
  assert.ok(actual[0][1] >= planned[1] + planned[3] && actual[0][3] < planned[3], 'the actual bar is below and thinner');
  for (const t of ['Plan the tests', 'Path finder', 'Algorithms <img src=x onerror=alert(1)>']) assert.ok((await js(`${inRow(t, '.sub')}[0].innerText`)).includes('4 h 15 min'), `${t} counts each entry once`);
  assert.ok((await js(`${inRow('Problem set 4', '.sub')}[0].innerText`)).includes('Not recorded'));
  passed('recorded time appears as separate sections under the plan and is summed once per level');

  // Timetable
  await click('Timetable', '#nav');
  await sees('No classes yet');
  await click('Add class');
  await until("document.querySelector('dialog[open]')");
  await click('Add', 'dialog[open]');
  await sees('Enter a title or choose a module.', 'dialog[open]');
  const ids = Object.fromEntries((await data()).modules.map((x) => [x.name.split(' ')[0], x.id]));
  await submit({ moduleId: ids.Linear, day: '1', start: '08:15', end: '09:45', room: 'B 201' }, 'Add');
  await sees('B 201');
  await click('Add class');
  await submit({ title: 'Lab <b>', moduleId: ids.Algorithms, day: '1', start: '09:00', end: '10:30', teacher: 'Example' }, 'Add');
  await sees('These classes overlap:');
  const boxes = await js("[...document.querySelectorAll('.lesson')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.height]; })");
  assert.ok(boxes.length === 2 && boxes[0][1] <= boxes[1][0] && Math.abs(boxes[0][2] - 94) < 1, 'overlapping classes stand side by side at the right height');
  await js(`document.querySelector('[data-act="new-lesson"][data-arg="3"]').click()`);
  await until("document.querySelector('dialog[open] [name=day]')?.value === '3'");
  await js("document.querySelector('dialog [value=green]').checked = true");
  await submit({ title: 'Sports', start: '17:00', end: '18:00' }, 'Add');
  await sees('17:00 – 18:00');
  await shot('26-timetable');
  await js("[...document.querySelectorAll('.lesson')].find((e) => e.innerText.startsWith('Lab')).click()");
  await submit({ start: '10:00', end: '11:00', day: '6' }, 'Save');
  await sees('Classes hidden on the weekend: 1.');
  await click('Show weekend');
  await sees('Lab <b>');
  wc.reload();
  await sees('Linear Algebra');
  await click('Timetable', '#nav');
  await sees('Lab <b>'); await sees('Hide weekend');
  await js("document.querySelector('#lang').click()");
  await sees('Wochenende ausblenden'); await shot('27-timetable-de');
  await js("document.querySelector('#lang').click()");
  await sees('Hide weekend');
  await js("[...document.querySelectorAll('.lesson')].find((e) => e.innerText.startsWith('Sports')).click()");
  await until("document.querySelector('dialog[open]')");
  await click('Delete', 'dialog[open]');
  await sees('The class is removed from the timetable.', 'dialog[open]:last-of-type');
  await js("[...document.querySelectorAll('dialog[open] button')].findLast((b) => b.innerText === 'Delete').click()");
  await until("!document.querySelector('dialog[open]')");
  await until("!document.querySelector('#main').innerText.includes('Sports')");
  assert.deepEqual((await data()).lessons.map((l) => [l.title, l.day, l.color]), [['', 1, 'blue'], ['Lab <b>', 6, 'blue']]);
  await click('Schedule', '#nav');
  passed('the timetable takes classes, warns about overlaps, hides the weekend, and survives a reload');

  // Notes on hardware and operating system
  await js(`${inRow('Problem set 4', '.name')}[0].click()`);
  await sees('Nothing noted yet');
  const need = (title) => js(`[...document.querySelectorAll('#main section')].find((s) => s.querySelector('h2')?.innerText.trim() === '${title}').querySelector('button').click()`);
  await need('Hardware');
  await submit({ hardwareNotes: 'Raspberry Pi 5\nUSB cable <b>' }, 'Save');
  await need('Operating system');
  await submit({ osNotes: 'Ubuntu 24.04' }, 'Save');
  await sees('Raspberry Pi 5\nUSB cable <b>');
  await click('Edit', '#main .head .actions');
  await submit({ notes: 'Unrelated edit' }, 'Save');
  wc.reload();
  await sees('Assignments and projects');
  await click('Problem set 4');
  await sees('Ubuntu 24.04');
  await shot('25-needs');
  const noted = (await data()).assignments.find((x) => x.title === 'Problem set 4');
  assert.deepEqual([noted.hardwareNotes, noted.osNotes, noted.notes], ['Raspberry Pi 5\nUSB cable <b>', 'Ubuntu 24.04', 'Unrelated edit']);
  await need('Operating system');
  await submit({ osNotes: '' }, 'Save');
  await sees('Nothing noted yet');
  await click('Schedule', '#nav');
  passed('hardware and operating system notes are kept separately, survive other edits and a reload, and can be removed');

  // Memory log
  await js(`${inRow('Problem set 4', '.name')}[0].click()`);
  await sees('No memory log yet');
  await click('Paste text');
  await submit({ memory: "User's decisions: start fresh <b>\n\nBuilt: **overview**" }, 'Save');
  await sees("User's decisions: start fresh <b>");
  await click('Edit', '#main .head .actions');
  await submit({ notes: 'Other field' }, 'Save');
  await sees('Other field');
  wc.reload();
  await sees('Assignments and projects');
  await click('Problem set 4');
  await sees("User's decisions: start fresh <b>");
  await js("[...document.querySelectorAll('section')].find((s) => s.innerText.startsWith('Memory log')).scrollIntoView({ block: 'center' })");
  await shot('24-memory');
  await click('Edit text');
  await submit({ memory: 'Second version' }, 'Save');
  await sees('Second version');
  assert.equal((await data()).assignments.find((x) => x.title === 'Problem set 4').memory, 'Second version');
  await click('Schedule', '#nav');
  passed('a pasted memory log is kept, survives other edits and a reload, and can be replaced');

  // Network plan on the other assignment: A(2) -> B(5) and C(3) -> D(1), and A -> D skips a column
  await js(`${inRow('Problem set 4', '.name')}[0].click()`);
  await sees('No network plan yet');
  const tick = (...names) => js(`for (const l of document.querySelectorAll('dialog[open] .checks label')) if (${JSON.stringify(names)}.includes(l.innerText.trim())) l.querySelector('input').click()`);
  for (const [title, days, ...waits] of [['Clarify', ''], ['Program', '5', 'Clarify'], ['Report', '3', 'Clarify'], ['Hand in', '1', 'Clarify', 'Program', 'Report']]) {
    await click('Log a task');
    await until("document.querySelector('dialog[open]')");
    await tick(...waits);
    await submit({ title, days }, 'Save');
  }
  await sees('The duration is missing for:');
  await click('Clarify', '#main .notice');
  await submit({ days: '2' }, 'Save');
  await sees('Shortest total duration: 8 days.');
  await sees('Clarify, Program, Hand in.');
  assert.deepEqual(await js("[document.querySelectorAll('.n-box').length, document.querySelectorAll('.n-box.critical').length, document.querySelectorAll('.n-link').length]"), [4, 3, 5]);
  const openTask = (title) => js(`[...document.querySelectorAll('.n-box')].find((b) => b.querySelector('title').textContent === '${title}').dispatchEvent(new MouseEvent('click', { bubbles: true }))`);
  await openTask('Clarify');
  await until("document.querySelector('dialog[open] [name=days]')?.value === '2'");
  await tick('Hand in');
  await click('Save', 'dialog[open]');
  await sees('in a circle', 'dialog[open]');
  await shot('22-task-form');
  await click('Cancel', 'dialog[open]'); await click('Cancel', 'dialog[open]');
  await until("!document.querySelector('dialog[open]')");
  await js("document.querySelector('.network').scrollIntoView({ block: 'center' })");
  await wait(shots ? 4000 : 0);
  await js("document.querySelector('#lang').click()"); await sees('Kürzeste Gesamtdauer: 8 Tage.'); await shot('23-network'); await js("document.querySelector('#lang').click()");
  assert.ok((await data()).steps.filter((x) => ['Clarify', 'Program', 'Report', 'Hand in'].includes(x.title)).every((x) => !x.plannedStart && !x.plannedEnd), 'the plan sets no dates');
  passed('the network plan calculates the critical path, names missing durations and refuses circles');

  await click('Edit');
  await submit({ plannedStart: day(-2), deadline: day(2) }, 'Save');
  await click('Schedule', '#nav');
  await until("document.querySelectorAll('.g-clash').length === 1 && document.querySelector('.notice')");
  await shot('15-schedule-month');
  const pathDue = (await data()).assignments.find((a) => a.title === 'Path finder').deadline;
  await js("document.querySelector('.g-head .clash').click()");
  for (const t of ['Linear Algebra', 'Problem set 4', 'Algorithms', 'Path finder']) await sees(t, 'dialog[open]');
  await shot('16-collision');
  await click('Close', 'dialog[open]');
  assert.equal((await data()).assignments.find((a) => a.title === 'Path finder').deadline, pathDue);
  await click('Week');
  await until("document.querySelector('.zoom-week')");
  assert.equal(await js(`${inRow('Problem set 4', '.planned')}.length`), 1);
  const scroll = "Math.round(document.querySelector('.gantt').scrollLeft)";
  const x = await js(scroll);
  await js(`${inRow('Path finder', '.caret')}[0].click()`);
  assert.equal(await js("document.querySelector('#main').innerText.includes('Plan the tests')"), false);
  assert.ok(Math.abs(await js(scroll) - x) < 3, 'the visible part stays');
  await js(`${inRow('Path finder', '.caret')}[0].click()`);
  await sees('Plan the tests');
  await shot('17-schedule-week');
  await js("document.querySelector('#lang').click()"); await sees('Zeitplan'); await shot('18-schedule-german'); await js("document.querySelector('#lang').click()");
  if (shots) { nativeTheme.themeSource = 'light'; await wait(1500); await shot('19-schedule-light'); nativeTheme.themeSource = 'system'; }
  passed('two modules due in one week give a warning that lists them and moves nothing');

  await js(`${inRow('Plan the tests', '.play')}[0].click()`);
  await until("document.querySelector('#timer .clock')");
  const { startedAt } = (await data()).timer;
  await wait(1200);
  wc.reload();
  await until("document.querySelector('#timer .clock') && document.querySelector('#timer .clock').innerText !== '0:00:00'");
  assert.equal((await data()).timer.startedAt, startedAt, 'a reload does not restart the timer');
  await click('Schedule', '#nav');
  await js(`${inRow('Problem set 4', '.play')}[0].click()`);
  await sees('Switch the timer?', 'dialog[open]');
  await click('Cancel', 'dialog[open]');
  await until("!document.querySelector('dialog[open]')");
  assert.equal((await data()).timer.startedAt, startedAt, 'only one timer, and never switched silently');
  await shot('20-timer');
  // Moves the start back two hours in the file, as if the app had been closed in between.
  const file = path.join(dir, 'data', 'planner.json');
  const moved = await data();
  const twoHoursAgo = new Date(Date.now() - 7200_000);
  moved.timer.startedAt = twoHoursAgo.toISOString();
  await fs.writeFile(file, JSON.stringify(moved));
  wc.reload();
  await until("document.querySelector('#timer .clock')?.innerText.startsWith('2:00:0')");
  await click('Stop', '#timer');
  await sees('2 h recorded', '#toast');
  const timed = (await data()).timeEntries.filter((e) => e.source === 'timer');
  const sum = timed.reduce((n, e) => n + e.seconds, 0);
  assert.ok(sum >= 7200 && sum < 7215, `timer saved ${sum} seconds`);
  assert.equal((await data()).timer, null);
  passed('the timer survives a reload and a longer break, and saves the right duration');

  await click('Path finder');
  await sees('Time entries'); await sees('6 h 15 min');
  await shot('21-time-entries');
  const manual = (await data()).timeEntries.find((e) => e.seconds === 2700);
  await js(`document.querySelector('[data-act="edit-time"][data-id="${manual.id}"]').click()`);
  await submit({ minutes: '15' }, 'Save');
  await sees('5 h 45 min');
  await js(`document.querySelector('[data-act="delete-time"][data-id="${manual.id}"]').click()`);
  await submit({}, 'Delete');
  await sees('5 h 30 min');
  await js("(() => { const e = document.querySelector('[data-change=status]'); e.value = 'completed'; e.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await sees('Actual time: 5 h 30 min', '#toast');
  await click('Plan the tests');
  await click('Delete task', 'dialog[open]');
  await sees('Its recorded time stays', 'dialog[open]');
  await click('Delete', 'dialog[open]');
  await until("!document.querySelector('#main').innerText.includes('Plan the tests')", 'the deleted task disappears once it is saved');
  await sees('5 h 30 min');
  await click('Schedule', '#nav');
  await until("!document.querySelector('.notice')", 'completed work gives no warning');
  await click('Overview', '#nav');
  passed('entries can be edited and deleted; finishing shows the recorded time');

  // GitHub and Git
  online = false;
  await click('GitHub', '#nav');
  await sees('GitHub could not be reached');
  online = true;
  await click('Try again');
  await sees('me/Notes'); await sees('Path search <b>');
  await shot('25-github');
  await js("(() => { const e = document.querySelector('#repo-filter'); e.value = 'path'; e.dispatchEvent(new Event('input', { bubbles: true })); })()");
  await until("!document.querySelector('#repo-list').innerText.includes('me/Notes')");
  await click('me/Demo');
  await sees('First version'); await sees('src/'); await sees('<img src=x onerror=alert(1)>');
  await shot('26-repository');
  await click('First version');
  await sees('README from back then'); await sees('src/find.js'); await sees('All files at that time');
  await js("document.querySelector('.patch summary').click()");
  await sees('+<b>new line');
  await shot('28-commit');
  await click('Previous commit');
  await sees('Very old'); await sees('start.txt'); await sees('No README at that time');
  await click('me/Demo');
  await click('Show older commits');
  await sees('Very old');
  await until("![...document.querySelectorAll('#main button')].some((b) => b.innerText === 'Show older commits')");
  await click('Very old');
  await sees('No README at that time');
  await click('me/Demo');
  await click('Open on GitHub');
  assert.equal(opened.at(-1), 'https://github.com/me/Demo');
  await click('GitHub', '#nav');
  await until("document.querySelector('#repo-filter')");
  await js("(() => { const e = document.querySelector('#repo-filter'); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); })()");
  const menu = (repo) => js(`document.querySelector('.repo-row:has([data-id="${repo}"]) .menu summary').click()`);
  await menu('me/Notes');
  await until("document.querySelector('.menu[open]')");
  await js("document.querySelector('h1').click()");
  await until("!document.querySelector('.menu[open]')", 'menu closes on a click elsewhere');
  await menu('me/Notes');
  await shot('29-module-menu');
  await click('Linear Algebra', '.menu[open]');
  await sees('Linear Algebra / Notes');
  const added = (await data()).assignments.find((a) => a.title === 'Notes');
  assert.deepEqual([added.moduleId, added.type, added.repo, added.repoFolder], [ids.Linear, 'project', 'me/Notes', null]);
  await menu('me/Notes');
  await sees('✓ Linear Algebra', '.menu[open]');
  await shot('30-module-ticked');
  await click('Linear Algebra / Notes');
  await sees('Not on this PC yet');
  await click('GitHub', '#nav');
  await click('me/Demo');
  await click('Link to an assignment');
  await until("document.querySelector('dialog[open]')");
  await js(`(() => { const e = document.querySelector('dialog[open] [name=id]'); e.value = [...e.options].find((o) => o.text.endsWith('Problem set 4')).value; })()`);
  await click('Link', 'dialog[open]');
  await sees('Not on this PC yet');
  passed('repositories can be searched, opened and linked, and a lost connection is explained');

  picked = path.join(dir, 'project');
  await click('Choose existing folder');
  await sees('not a Git project', '#toast');
  await click('Copy to this PC');
  await submit({}, 'Copy to this PC');
  await sees('Everything is committed');
  const clone = path.join(dir, 'project', 'Demo');
  assert.equal((await data()).assignments.find((a) => a.title === 'Problem set 4').repoFolder, clone);
  await fs.writeFile(path.join(clone, 'solution.md'), 'x'); await fs.writeFile(path.join(clone, 'private.txt'), 'x');
  await click('Refresh', '#git');
  await sees('solution.md', '#git');
  await click('Commit…');
  await until("document.querySelector('dialog[open]')");
  await click('Commit', 'dialog[open]');
  await sees('Describe what you changed', 'dialog[open]');
  await js(`document.querySelector('dialog[open] [value="private.txt"]').click()`);
  await shot('27-commit');
  await submit({ message: 'Add the solution' }, 'Commit');
  await sees('Add the solution', '#git'); await sees('private.txt', '#git');
  assert.equal(box.run(box.demo, 'log', '--format=%s'), 'Add README.md', 'a commit alone uploads nothing');
  await js("document.querySelector('#repository').scrollIntoView()");
  await shot('28-git');
  await js("document.querySelector('#lang').click()"); await sees('Hochzuladen'); await js("document.querySelector('#repository').scrollIntoView()"); await shot('29-git-german'); await js("document.querySelector('#lang').click()");
  await click('Upload…');
  await sees('Everyone can see what you upload', 'dialog[open]'); await sees('Add the solution', 'dialog[open]');
  await shot('30-upload');
  await click('Cancel', 'dialog[open]');
  assert.equal(box.run(box.demo, 'log', '--format=%s'), 'Add README.md', 'cancelling uploads nothing');
  await click('Upload…');
  await submit({}, 'Upload');
  await sees('0 commits', '#git');
  assert.equal(box.run(box.demo, 'log', '-1', '--format=%s'), 'Add the solution');
  box.run(box.other, 'pull', '-q'); await box.elsewhere('feedback.txt', 'good');
  await click('Check GitHub');
  await sees('1 commit', '#git');
  await click('Get changes');
  await sees('Add feedback.txt', '#git');
  assert.equal(await fs.readFile(path.join(clone, 'feedback.txt'), 'utf8'), 'good');
  await click('Edit', '#main .head .actions');
  await submit({ notes: 'Linked' }, 'Save');
  await sees('me/Demo');
  await click('Unlink', '#repository');
  await submit({}, 'Unlink');
  await sees('No repository linked');
  await fs.access(path.join(clone, 'solution.md'));
  picked = clone;
  await click('Choose folder on this PC');
  await sees('me/Demo', '#repository'); await sees('Add feedback.txt', '#git');
  passed('Git: copy, commit chosen files, upload after confirming, get changes, unlink without deleting');

  await click('Overview', '#nav');
  const before = await data();
  wc.reload();
  await sees('Linear Algebra');
  assert.deepEqual(await data(), before);
  passed('everything is still there after a reload');

  assert.equal(await js("fetch('https://example.com').then(() => 'reached', () => 'blocked')"), 'blocked');
  passed('the interface cannot reach the network');
  problems.splice(0, problems.length, ...problems.filter((p) => !/example\.com|Failed to fetch/.test(p)));

  await fs.writeFile(path.join(dir, 'data', 'planner.json'), '{broken');
  wc.reload();
  await sees('Your data could not be loaded');
  await shot('8-recovery');
  await click('Restore');
  await sees('Overview');
  await sees('Path finder');
  passed('a damaged file is reported and a backup can be restored');

  await click('Algorithms', '#nav');
  await click('Delete');
  await sees('1 assignment and 3 agents', 'dialog[open]');
  await click('Delete', 'dialog[open]');
  await until("!document.querySelector('dialog[open]')");
  await sees('Problem set 4');
  const left = await data();
  assert.deepEqual([left.modules.length, left.agents.length, left.steps.length, left.prompts.length], [1, 0, 4, 2]);
  passed('deleting a module names what goes with it and keeps prompts');

  if (shots) { BrowserWindow.getAllWindows()[0].setSize(780, 760); await shot('9-narrow'); }
  assert.deepEqual(problems, []);
  passed('no errors in the console');
} catch (e) {
  console.error('FAILED', e);
  code = 1;
}
clearTimeout(deadlineGuard);
// Chromium may still hold its cache here, so a leftover temporary folder is not a failure.
await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
app.exit(code);
}
run();
