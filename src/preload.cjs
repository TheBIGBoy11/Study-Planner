const { contextBridge, ipcRenderer } = require('electron');

const names = ['setLanguage', 'load', 'save', 'listBackups', 'restoreBackup', 'startEmpty', 'exportData', 'importData',
  'showDataFolder', 'listSessions', 'readSession', 'handoff',
  'claudeStatus', 'chooseFolder', 'startRun', 'waitRun', 'cancelRun'];
contextBridge.exposeInMainWorld('planner', Object.fromEntries(names.map((n) => [n, (arg) => ipcRenderer.invoke(n, arg)])));
