const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('karaokeDesktop', {
  playExternal: id => ipcRenderer.send('ext:play', String(id)),
  stopExternal: () => ipcRenderer.send('ext:stop'),
  toggleExternal: () => ipcRenderer.send('ext:toggle'),
  setExternalBounds: r => ipcRenderer.send('ext:bounds', { x: +r.x, y: +r.y, width: +r.width, height: +r.height }),
  onExternal: cb => ipcRenderer.on('ext:event', (_e, ev) => cb(ev)),
  loginState: () => ipcRenderer.invoke('yt:state'),
  login: () => ipcRenderer.send('yt:login'),
  onLogin: cb => ipcRenderer.on('yt:login', (_e, ok) => cb(!!ok))
});
