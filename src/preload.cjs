const { contextBridge, ipcRenderer } = require('electron');

const names = ['setLanguage', 'load', 'save', 'listBackups', 'restoreBackup', 'startEmpty', 'exportData', 'importData',
  'showDataFolder', 'listSessions', 'readSession', 'handoff',
  'claudeStatus', 'chooseFolder', 'startRun', 'waitRun', 'cancelRun',
  'githubRepos', 'githubRepo', 'githubIsPrivate', 'openOnGithub', 'gitStatus', 'gitFetch', 'gitPull', 'gitCommit', 'gitPush', 'gitClone', 'openFolder'];
contextBridge.exposeInMainWorld('planner', Object.fromEntries(names.map((n) => [n, (arg) => ipcRenderer.invoke(n, arg)])));
