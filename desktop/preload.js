const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('karaokeDesktop', {
  playExternal: id => ipcRenderer.send('ext:play', String(id)),
  stopExternal: () => ipcRenderer.send('ext:stop'),
  toggleExternal: () => ipcRenderer.send('ext:toggle'),
  onExternal: cb => ipcRenderer.on('ext:event', (_e, ev) => cb(ev))
});
