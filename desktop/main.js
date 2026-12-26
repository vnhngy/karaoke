const { app, BrowserWindow, Menu, shell, ipcMain, session, powerSaveBlocker } = require('electron');
const path = require('path');
// Alte Einstellungen (Raumcode usw.) behalten: Datenordner heißt weiter "Karaoke"
app.setPath('userData', path.join(app.getPath('appData'), 'Karaoke'));

// Die App lädt die Karaoke-Seite von GitHub Pages. So bleibt sie immer aktuell,
// und der QR-Code im Fenster zeigt auf dieselbe Adresse, die auch das Handy öffnet.
const ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const APP_URL = 'https://vnhngy.github.io/karaoke/?desktop=1';

// Als normaler Chrome-Browser auftreten (YouTube-Player und Google-Anmeldung mögen das lieber).
// Muss vor dem ersten Fenster gesetzt sein, sonst gilt es für dieses nicht.
app.userAgentFallback = app.userAgentFallback.replace(/ Electron\/\S+/, '').replace(/ (karaoke-desktop|KaraPro)\/\S+/i, '');

let mainWin = null;

app.on('before-quit', () => { app.isQuitting = true; });

/* ---------- YouTube-Anmeldung: einmal anmelden, danach bleibt sie gespeichert ---------- */
async function loggedIn() {
  try {
    const c = await session.defaultSession.cookies.get({ name: 'SAPISID' });
    return c.some(x => /(youtube|google)\.com$/.test(x.domain));
  } catch { return false; }
}
ipcMain.handle('yt:state', loggedIn);
const TXT = {
  de: { reload: 'Neu laden', full: 'Vollbild', login: 'Bei YouTube anmelden', quit: 'Beenden' },
  en: { reload: 'Reload', full: 'Fullscreen', login: 'Sign in to YouTube', quit: 'Quit' },
  vi: { reload: 'Tải lại', full: 'Toàn màn hình', login: 'Đăng nhập YouTube', quit: 'Thoát' }
};
let lang = 'de';
const T = () => TXT[lang] || TXT.de;
function openLogin() {
  if (!mainWin) return;
  const w = new BrowserWindow({
    width: 540, height: 760, parent: mainWin, modal: true, title: T().login, autoHideMenuBar: true,
    icon: ICON,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  w.loadURL('https://accounts.google.com/ServiceLogin?service=youtube&continue=' + encodeURIComponent('https://www.youtube.com/'));
  const done = url => { if (/^https:\/\/www\.youtube\.com\//.test(url)) setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 1200); };
  w.webContents.on('did-navigate', (_e, url) => done(url));
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.on('closed', async () => {
    try { await session.defaultSession.cookies.flushStore(); } catch {}
    const ok = await loggedIn();
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('yt:login', ok);
      if (ok) mainWin.webContents.reload(); // damit auch der eingebettete Player die Anmeldung nutzt
    }
  });
}
ipcMain.on('yt:login', openLogin);

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 900, minHeight: 600,
    fullscreen: true, // Start im Vollbild, F11 wechselt zum normalen Fenster und zurück
    backgroundColor: '#070908',
    title: 'KaraPro',
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js'),
      autoplayPolicy: 'no-user-gesture-required', // Ton ohne extra Klick
      backgroundThrottling: false // Raum bleibt auch im Hintergrund erreichbar
    }
  });

  mainWin = win;
  win.loadURL(APP_URL);
  win.webContents.on('did-fail-load', (_e, code, _d, url, isMain) => {
    if (isMain && code !== -3) {
      win.loadFile(path.join(__dirname, 'offline.html'), { query: { lang } });
      setTimeout(() => { if (!win.isDestroyed()) win.loadURL(APP_URL); }, 8000); // automatisch erneut versuchen
    }
  });

  // Externe Links im normalen Browser öffnen, YouTube-Anmeldung bleibt im Fenster
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(accounts\.google\.com|www\.youtube\.com)\//.test(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Menü in der Sprache, die in der App gewählt wurde (Deutsch, Englisch, Vietnamesisch)
  const setMenu = () => {
    const t = T();
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'KaraPro', submenu: [
        { label: t.reload, accelerator: 'F5', click: () => win.loadURL(APP_URL) },
        { label: t.full, accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
        { label: t.login, click: openLogin },
        { type: 'separator' },
        { role: 'quit', label: t.quit }
      ] }
    ]));
  };
  setMenu();
  win.webContents.on('did-finish-load', () => {
    if (!/^https:/.test(win.webContents.getURL())) return;
    win.webContents.executeJavaScript("localStorage.getItem('kc_lang')").then(v => {
      let l = 'de'; try { l = JSON.parse(v) || 'de'; } catch {}
      if (TXT[l] && l !== lang) { lang = l; setMenu(); }
    }).catch(() => {});
  });
}

// Nur eine Instanz: sonst gäbe es zwei Hosts im selben Raum
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });

app.whenReady().then(() => {
  powerSaveBlocker.start('prevent-display-sleep'); // Bildschirm bleibt an, solange KaraPro offen ist
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
