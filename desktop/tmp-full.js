// Vorübergehender Test
const { spawn, execFileSync } = require('child_process');const fs=require('fs'),path=require('path');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const key=k=>execFileSync('powershell',['-NoProfile','-Command',`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${k}')`]);
async function run(name,exe,args,port){
  const app=spawn(exe,[...args,'--remote-debugging-port='+port],{stdio:'ignore'});let page;
  for(let i=0;i<40&&!page;i++){await wait(1000);try{page=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.url.startsWith('https://vnhngy.github.io/karaoke/'))}catch{}}
  if(!page){console.log(name,'KEINE SEITE');app.kill();return}
  const ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const o=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);o.get(m.id)?.(m.result)};
  const js=async x=>(await new Promise(r=>{o.set(++id,r);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:x,userGesture:true,awaitPromise:true}}))})).result.value;
  const st=async l=>console.log(name,'|',l,'|',await js('JSON.stringify({w:innerWidth,h:innerHeight,sw:screen.width,sh:screen.height,full:innerHeight>=screen.height,song:!!document.fullscreenElement})'));
  await wait(6000);await st('Start');
  await js('document.documentElement.requestFullscreen().catch(e=>String(e))');await wait(2000);await st('Song-Vollbild an');
  await js('document.exitFullscreen().catch(e=>String(e))');await wait(2000);await st('Song-Vollbild aus');
  key('{F11}');await wait(2500);await st('nach F11');key('{F11}');await wait(2500);await st('nochmal F11');
  key('{ESC}');await wait(2000);await st('nach Esc');
  try{execFileSync('taskkill',['/F','/T','/PID',String(app.pid)])}catch{}
  await wait(2000);
}
(async()=>{
  const pr=path.join(process.env.LOCALAPPDATA,'Programs');
  await run('App',fs.readdirSync(pr).map(d=>path.join(pr,d,'KaraPro.exe')).find(f=>fs.existsSync(f)),[],9334);
  const ch='C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const A=['--app=https://vnhngy.github.io/karaoke/?app=1','--user-data-dir='+path.join(process.env.TEMP,'KC'),'--no-first-run','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--window-size=1440,880'];
  await run('Chrome alt',ch,A,9335);await run('Chrome neu',ch,[...A,'--start-fullscreen'],9336);
  console.log(fs.readdirSync(path.join(process.env.USERPROFILE,'Desktop')));
  process.exit(0);
})();
