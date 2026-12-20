const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

// Die App lädt die Karaoke-Seite von GitHub Pages. So bleibt sie immer aktuell,
// und der QR-Code im Fenster zeigt auf dieselbe Adresse, die auch das Handy öffnet.
const APP_URL = 'https://vnhngy.github.io/karaoke/?desktop=1';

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
      autoplayPolicy: 'no-user-gesture-required' // Ton ohne extra Klick
    }
  });

  // Als normaler Chrome-Browser auftreten (YouTube-Player und Google-Anmeldung mögen das lieber)
  const ua = win.webContents.getUserAgent().replace(/ Electron\/\S+/, '').replace(/ karaoke-desktop\/\S+/i, '');
  win.webContents.setUserAgent(ua);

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
