const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('karaokeDesktop', {
  loginState: () => ipcRenderer.invoke('yt:state'),
  login: () => ipcRenderer.send('yt:login'),
  onLogin: cb => ipcRenderer.on('yt:login', (_e, ok) => cb(!!ok))
});
