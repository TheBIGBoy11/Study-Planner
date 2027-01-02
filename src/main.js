import { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, session, shell } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ClaudeRunner, checkFolder, claudeStatus } from './core/claude.js';
import { gitClone, gitCommit, gitFetch, gitPull, gitPush, gitStatus } from './core/git.js';
import { githubCommit, githubCommits, githubIsPrivate, githubRepo, githubRepos } from './core/github.js';
import { Store } from './core/store.js';
import { isRepo, validate } from './core/model.js';
import { listSessions, readSession } from './core/transcript.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const page = path.join(here, 'ui', 'index.html');
const dataDir = process.env.STUDY_PLANNER_DATA || path.join(os.homedir(), 'StudyPlanner');
const sessionsDir = process.env.STUDY_PLANNER_SESSIONS || path.join(os.homedir(), '.claude', 'projects');
// The app can only open this address, from the handoff dialog, and repository pages on github.com.
const CLAUDE_CODE_WEB = 'https://claude.ai/code';

app.setPath('userData', path.join(dataDir, 'app-cache'));
const store = new Store(dataDir);
const runner = new ClaudeRunner();
let win;
let german = false;

const filters = [{ name: 'Study Planner (JSON)', extensions: ['json'] }];
const actions = {
  setLanguage: (lang) => { german = lang === 'de'; },
  load: async () => ({ ...(await store.load()), dataFile: store.file }),
  save: (state) => store.save(state),
  listBackups: () => store.listBackups(),
  restoreBackup: async (name) => store.replace(await store.readBackup(name)),
  startEmpty: (state) => store.replace(state),
  async exportData(state) {
    const day = new Date().toLocaleDateString('sv-SE');
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: `study-planner-${day}.json`, filters });
    if (canceled) return null;
    await fs.writeFile(filePath, JSON.stringify(validate(state), null, 2), 'utf8');
    return filePath;
  },
  async importData() {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
    if (canceled) return null;
    let data;
    try { data = JSON.parse(await fs.readFile(filePaths[0], 'utf8')); } catch { throw new Error('That file is not readable JSON.'); }
    return store.replace(validate(data));
  },
  showDataFolder: async () => {
    await fs.mkdir(dataDir, { recursive: true });
    const problem = await shell.openPath(dataDir);
    if (problem) throw new Error(problem);
  },
  listSessions: () => listSessions(sessionsDir),
  readSession: (key) => readSession(sessionsDir, key),
  claudeStatus: () => claudeStatus(),
  async chooseFolder(current) {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath: current || undefined });
    return canceled ? null : filePaths[0];
  },
  /** Only called after the user confirmed the prompt, folder and permission in the dialog. */
  startRun: (job) => runner.start(job),
  waitRun: (id) => runner.wait(id),
  cancelRun: () => runner.cancel(),
  githubRepos: () => githubRepos(),
  githubRepo: (repo) => githubRepo(repo),
  githubCommits: (which) => githubCommits(which),
  githubCommit: (which) => githubCommit(which),
  githubIsPrivate: (repo) => githubIsPrivate(repo),
  async openOnGithub(repo) {
    if (!isRepo(repo)) throw new Error('This is not a valid repository name.');
    await shell.openExternal(`https://github.com/${repo}`);
  },
  gitStatus: (folder) => gitStatus(folder),
  gitFetch: (folder) => gitFetch(folder),
  gitPull: (folder) => gitPull(folder),
  /** These three are only called after the user confirmed them in a dialog. */
  gitCommit: (job) => gitCommit(job),
  gitPush: (job) => gitPush(job),
  gitClone: (job) => gitClone(job),
  async openFolder(folder) {
    const problem = await shell.openPath(await checkFolder(folder));
    if (problem) throw new Error(problem);
  },
  /** Copies the confirmed text and optionally opens Claude Code on the web. It never sends anything. */
  async handoff({ text, openClaude }) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('The prompt is empty.');
    clipboard.writeText(text);
    const same = (s) => s.replace(/\r\n/g, '\n');
    if (same(clipboard.readText()) !== same(text)) throw new Error('Windows did not accept the copy. Please try again.');
    if (openClaude) await shell.openExternal(CLAUDE_CODE_WEB);
  },
};

for (const [name, run] of Object.entries(actions)) {
  ipcMain.handle(name, async (event, arg) => {
    if (event.senderFrame?.url.split('#')[0] !== pathToFileURL(page).href) return { error: 'Request refused.' };
    try { return { value: await run(arg) }; } catch (e) { return { error: e.message }; }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 840, minWidth: 760, minHeight: 540, show: false, title: 'Study Planner',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!runner.active) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question', defaultId: 0, cancelId: 0,
      buttons: german ? ['Weiterlaufen lassen', 'Stoppen und schließen'] : ['Keep running', 'Stop and close'],
      message: german ? 'Claude Code arbeitet noch.' : 'Claude Code is still working.',
      detail: german ? 'Beim Schließen wird der Auftrag gestoppt. Schon geänderte Dateien bleiben geändert.' : 'Closing stops the run. Files it has already changed stay changed.',
    });
    if (choice === 1) runner.cancel(); else e.preventDefault();
  });
  win.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question', buttons: german ? ['Weiter bearbeiten', 'Änderungen verwerfen'] : ['Keep editing', 'Discard changes'], defaultId: 0, cancelId: 0,
      message: german ? 'Du hast ungespeicherte Änderungen.' : 'You have unsaved changes.',
      detail: german ? 'Wenn du jetzt schließt, gehen sie verloren.' : 'Closing now will discard them.',
    });
    if (choice === 1) e.preventDefault();
  });
  win.loadFile(page);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    // The interface has no network access at all.
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, done) => done({ cancel: true }));
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false));
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }, { role: 'viewMenu', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }] }]));
    createWindow();
  });
}
