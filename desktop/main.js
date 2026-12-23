const { app, BrowserWindow, WebContentsView, Menu, shell, ipcMain, session, powerSaveBlocker } = require('electron');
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

let mainWin = null, extView = null, extTimer = null;
let extVol = 100;
let extBounds = { x: 0, y: 0, width: 640, height: 360 };

/* ---------- Videos ohne Einbettung: laufen IM Hauptfenster über der Bühne ---------- */
function extSend(ev) { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('ext:event', ev); }
// Lautstärke vom PC oder Tablet auch für Videos ohne Einbettung übernehmen
function applyVol() {
  if (extView && !extView.webContents.isDestroyed()) extView.webContents.executeJavaScript(`(()=>{const p=document.querySelector('#movie_player'),v=document.querySelector('video');if(p&&p.setVolume){p.unMute&&p.unMute();p.setVolume(${extVol})}else if(v)v.volume=${extVol / 100}})()`).catch(() => {});
}
function applyBounds() { if (extView && !extView.webContents.isDestroyed()) extView.setBounds(extBounds); }
function extStop() {
  clearTimeout(extTimer);
  if (extView && !extView.webContents.isDestroyed()) { extView.webContents.loadURL('about:blank'); extView.setVisible(false); }
}
function ensureView() {
  if (extView && !extView.webContents.isDestroyed()) return;
  extView = new WebContentsView({ webPreferences: { contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' } });
  extView.setBackgroundColor('#000000');
  mainWin.contentView.addChildView(extView);
  extView.webContents.on('console-message', (e, level, message) => {
    const msg = typeof message === 'string' ? message : e.message;
    if (msg === 'KC:ended') { clearTimeout(extTimer); extStop(); extSend('ended'); }
    else if (msg === 'KC:started') { clearTimeout(extTimer); applyVol(); }
  });
  // Tasten der App (Leertaste, F, Q) auch dann, wenn zuletzt ins Video geklickt wurde
  extView.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.control || input.alt || input.meta || input.isAutoRepeat) return;
    const keyCode = { ' ': 'Space', f: 'F', q: 'Q', escape: 'Escape' }[input.key.toLowerCase()];
    if (!keyCode || !mainWin || mainWin.isDestroyed()) return;
    e.preventDefault();
    mainWin.webContents.focus();
    mainWin.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    mainWin.webContents.sendInputEvent({ type: 'keyUp', keyCode });
  });
  extView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
// Nur der Player bleibt sichtbar, ausgefüllt in der Bühne (kein YouTube-Drumherum)
const PLAYER_CSS = `
  ytd-masthead, #masthead-container, #secondary, #below, #related, #comments, ytd-miniplayer, tp-yt-app-drawer,
  ytd-consent-bump-v2-lightbox, tp-yt-iron-overlay-backdrop, ytd-popup-container, #guide, #guide-wrapper {display:none !important}
  html, body {overflow:hidden !important; background:#000 !important}
  #movie_player {position:fixed !important; inset:0 !important; width:100vw !important; height:100vh !important; z-index:2147483000 !important}
  #movie_player .html5-video-container, #movie_player video {width:100% !important; height:100% !important; left:0 !important; top:0 !important; object-fit:contain !important}
  .ytp-caption-window-container, .caption-window {display:none !important}
  #movie_player .ytp-chrome-bottom {width:calc(100% - 24px) !important; left:12px !important}`;
ipcMain.on('ext:bounds', (_e, r) => {
  if (!r) return;
  extBounds = { x: Math.round(r.x), y: Math.round(r.y), width: Math.max(1, Math.round(r.width)), height: Math.max(1, Math.round(r.height)) };
  applyBounds();
});
ipcMain.on('ext:volume', (_e, v) => {
  if (!Number.isFinite(v)) return;
  extVol = Math.max(0, Math.min(100, Math.round(v)));
  applyVol();
});
ipcMain.on('ext:stop', extStop);
ipcMain.on('ext:toggle', () => {
  if (extView && !extView.webContents.isDestroyed()) extView.webContents.executeJavaScript("(()=>{const v=document.querySelector('video');if(v){v.paused?v.play():v.pause()}})()").catch(() => {});
});
ipcMain.on('ext:play', (_e, id) => {
  if (!/^[\w-]{11}$/.test(id) || !mainWin) return;
  ensureView();
  clearTimeout(extTimer);
  const wc = extView.webContents;
  applyBounds();
  extView.setVisible(true);
  wc.loadURL('https://www.youtube.com/watch?v=' + id);
  const prepare = () => {
    wc.insertCSS(PLAYER_CSS).catch(() => {});
    wc.executeJavaScript(`(()=>{if(window.__kc)return;window.__kc=1;const iv=setInterval(()=>{const v=document.querySelector('video');if(!v)return;clearInterval(iv);v.addEventListener('ended',()=>console.log('KC:ended'));v.addEventListener('playing',()=>console.log('KC:started'),{once:true});v.play().catch(()=>{});window.dispatchEvent(new Event('resize'));},500)})()`).catch(() => {});
  };
  wc.once('did-finish-load', prepare);
  // Läuft nach 30 Sekunden nichts, gilt das Video als nicht abspielbar
  extTimer = setTimeout(() => { extStop(); extSend('failed'); }, 30000);
});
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
