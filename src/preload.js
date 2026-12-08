'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('stage', {
  getPreview: () => ipcRenderer.invoke('stage:preview'),
  getSnapshot: () => ipcRenderer.invoke('stage:snapshot'),
  command: command => ipcRenderer.invoke('stage:command', command),
  ready: result => ipcRenderer.invoke('stage:ready', result),
  onSnapshot: callback => {
    const listener = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on('stage:update', listener);
    return () => ipcRenderer.removeListener('stage:update', listener);
  }
});
