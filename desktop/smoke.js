// Startet die installierte KaraPro.exe und prüft über die Entwickler-Schnittstelle, ob die Live-Seite läuft.
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const roots = [path.join(process.env.LOCALAPPDATA, 'Programs')];
const exe = roots.flatMap(r => fs.readdirSync(r).map(d => path.join(r, d, 'KaraPro.exe'))).find(f => fs.existsSync(f));
if (!exe) { console.error('KaraPro.exe wurde nicht installiert'); process.exit(1); }
console.log('Installiert:', exe);
const wait = ms => new Promise(r => setTimeout(r, ms));
const app = spawn(exe, ['--remote-debugging-port=9333'], { stdio: 'ignore' });
const finish = code => { app.kill(); process.exit(code); };
(async () => {
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    await wait(1000);
    try { page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(t => t.url.startsWith('https://vnhngy.github.io/karaoke/')); } catch {}
  }
  if (!page) { console.error('Die Live-Seite wurde nicht geöffnet'); finish(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const open = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); open.get(m.id)?.(m.result); open.delete(m.id); };
  const send = (method, params = {}) => new Promise(r => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => (await send('Runtime.evaluate', { expression })).result.value;
  await wait(4000);
  // Erster Start: Sprache wählen, danach muss die Schlüssel-Abfrage kommen
  const lang = await js(`(() => { const b = [...document.querySelectorAll('.langov button')].find(x => /Deutsch/.test(x.innerText)); if (b) b.click(); return !!b; })()`);
  console.log('Sprachauswahl:', lang);
  await wait(3000);
  const state = JSON.parse(await js(`JSON.stringify({ title: document.title, bridge: !!window.karaokeDesktop, version: typeof APP_V === 'string' ? APP_V : '', text: document.body.innerText.slice(0, 300), ua: navigator.userAgent })`));
  console.log(state);
  // Die App muss im Vollbild starten: Seite so groß wie der ganze Bildschirm
  const full = await js('innerWidth >= screen.width && innerHeight >= screen.height');
  console.log('Vollbild:', full, await js('[innerWidth, innerHeight, screen.width, screen.height].join(" ")'));
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('smoke.png', Buffer.from(shot.data, 'base64'));
  const good = full && state.bridge && state.version && /Schlüssel/i.test(state.text) && !/Electron|KaraPro/.test(state.ua);
  console.log(good ? 'Alles in Ordnung' : 'FEHLER: Seite oder Verbindung zur App fehlt');
  finish(good ? 0 : 1);
})().catch(e => { console.error(e); finish(1); });
