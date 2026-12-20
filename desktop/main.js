const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');

// Die App lädt die Karaoke-Seite von GitHub Pages. So bleibt sie immer aktuell,
// und der QR-Code im Fenster zeigt auf dieselbe Adresse, die auch das Handy öffnet.
const APP_URL = 'https://vnhngy.github.io/karaoke/?desktop=1';

let mainWin = null, extWin = null, extTimer = null;

/* Videos, die das Einbetten verbieten, laufen in einem zweiten Fenster direkt auf youtube.com
   (mit derselben Anmeldung wie das Hauptfenster). Das Hauptfenster erfährt, wann das Video endet. */
function extSend(ev) { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('ext:event', ev); }
function extStop() {
  clearTimeout(extTimer);
  if (extWin && !extWin.isDestroyed()) { extWin.loadURL('about:blank'); extWin.hide(); }
}
ipcMain.on('ext:stop', extStop);
ipcMain.on('ext:toggle', () => {
  if (extWin && !extWin.isDestroyed()) extWin.webContents.executeJavaScript("(()=>{const v=document.querySelector('video');if(v){v.paused?v.play():v.pause()}})()").catch(() => {});
});
ipcMain.on('ext:play', (_e, id) => {
  if (!/^[\w-]{11}$/.test(id)) return;
  if (!extWin || extWin.isDestroyed()) {
    extWin = new BrowserWindow({
      width: 1280, height: 760, backgroundColor: '#000', title: 'Karaoke – Video', autoHideMenuBar: true,
      icon: path.join(__dirname, 'icon.png'), parent: mainWin || undefined,
      webPreferences: { contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' }
    });
    extWin.webContents.setUserAgent(extWin.webContents.getUserAgent().replace(/ Electron\/\S+/, '').replace(/ karaoke-desktop\/\S+/i, ''));
    extWin.webContents.on('console-message', (e, level, message) => {
      const msg = typeof message === 'string' ? message : e.message;
      if (msg === 'KC:ended') { clearTimeout(extTimer); extStop(); extSend('ended'); }
      else if (msg === 'KC:started') clearTimeout(extTimer);
    });
    extWin.on('close', e => { if (!app.isQuitting) { e.preventDefault(); extStop(); extSend('ended'); } });
  }
  clearTimeout(extTimer);
  extWin.loadURL('https://www.youtube.com/watch?v=' + id);
  extWin.show();
  extWin.webContents.once('did-finish-load', () => {
    extWin.webContents.executeJavaScript(`(()=>{const iv=setInterval(()=>{const v=document.querySelector('video');if(!v)return;clearInterval(iv);v.addEventListener('ended',()=>console.log('KC:ended'));v.addEventListener('playing',()=>console.log('KC:started'),{once:true});v.play().catch(()=>{});},500)})()`).catch(() => {});
  });
  // Läuft nach 25 Sekunden nichts, gilt das Video als nicht abspielbar
  extTimer = setTimeout(() => { extStop(); extSend('failed'); }, 25000);
});
app.on('before-quit', () => { app.isQuitting = true; });

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 900, minHeight: 600,
    backgroundColor: '#070908',
    title: 'Karaoke',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
      autoplayPolicy: 'no-user-gesture-required' // Ton ohne extra Klick
    }
  });

  // Als normaler Chrome-Browser auftreten (YouTube-Player und Google-Anmeldung mögen das lieber)
  const ua = win.webContents.getUserAgent().replace(/ Electron\/\S+/, '').replace(/ karaoke-desktop\/\S+/i, '');
  win.webContents.setUserAgent(ua);

  mainWin = win;
  win.loadURL(APP_URL);
  win.webContents.on('did-fail-load', (_e, code, _d, url, isMain) => {
    if (isMain && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'));
  });

  // Externe Links im normalen Browser öffnen, YouTube-Anmeldung bleibt im Fenster
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(accounts\.google\.com|www\.youtube\.com)\//.test(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });

  const menu = Menu.buildFromTemplate([
    { label: 'Karaoke', submenu: [
      { label: 'Neu laden', accelerator: 'F5', click: () => win.loadURL(APP_URL) },
      { label: 'Vollbild', accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
      { label: 'Bei YouTube anmelden', click: () => win.loadURL('https://accounts.google.com/ServiceLogin?service=youtube&continue=' + encodeURIComponent(APP_URL)) },
      { type: 'separator' },
      { role: 'quit', label: 'Beenden' }
    ] }
  ]);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
