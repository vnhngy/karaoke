const { contextBridge, ipcRenderer } = require('electron');
// Lautstärke der Seite (kc_vol) mitgeben, solange ein Video ohne Einbettung läuft
let volTimer = null, lastVol = null;
function sendVol() {
  let v = 100; try { v = Number(JSON.parse(localStorage.getItem('kc_vol') ?? '100')); } catch {}
  if (Number.isFinite(v) && v !== lastVol) { lastVol = v; ipcRenderer.send('ext:volume', v); }
}
function stopVol() { clearInterval(volTimer); volTimer = null; }
ipcRenderer.on('ext:event', stopVol);
contextBridge.exposeInMainWorld('karaokeDesktop', {
  playExternal: id => { lastVol = null; stopVol(); sendVol(); volTimer = setInterval(sendVol, 300); ipcRenderer.send('ext:play', String(id)); },
  stopExternal: () => { stopVol(); ipcRenderer.send('ext:stop'); },
  toggleExternal: () => ipcRenderer.send('ext:toggle'),
  setExternalBounds: r => ipcRenderer.send('ext:bounds', { x: +r.x, y: +r.y, width: +r.width, height: +r.height }),
  onExternal: cb => ipcRenderer.on('ext:event', (_e, ev) => cb(ev)),
  loginState: () => ipcRenderer.invoke('yt:state'),
  login: () => ipcRenderer.send('yt:login'),
  onLogin: cb => ipcRenderer.on('yt:login', (_e, ok) => cb(!!ok))
});
