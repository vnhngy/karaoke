const C='kc-v3';
self.addEventListener('install',e=>{self.skipWaiting();});
// Alte Speicher löschen (kc-v2 hat jede Versionsprüfung einzeln gespeichert und wurde immer größer)
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
const WAIT=6000;
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||!req.url.startsWith(self.location.origin))return;
  // Die Seite selbst nur einmal speichern, egal mit welchem ?r=…, ?v=… usw. (für den Start ohne Internet)
  const u=new URL(req.url);
  // Bausteine in lib/ und Schriften in fonts/ ändern sich nie (neue Fassung = neuer Name): einmal laden, danach vom Gerät
  if(/\/(lib|fonts)\//.test(u.pathname)){e.respondWith(caches.match(req).then(h=>h||fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(req,c));}return r;})));return;}
  const key=(req.mode==='navigate'||u.searchParams.has('v'))?u.origin+u.pathname:req;
  // Immer zuerst das Netz (neueste Fassung). Antwortet es nach 6 Sekunden gar nicht oder meldet der Server eine Störung (5xx),
  // die gespeicherte Seite nehmen. Kommt die neue Fassung später doch noch, liegt sie fürs nächste Mal bereit.
  let stored=Promise.resolve();
  const net=fetch(req,{cache:'no-store'}).then(r=>{if(r.ok){const c=r.clone();stored=caches.open(C).then(x=>x.put(key,c)).catch(()=>{});}return r;});
  const old=()=>caches.match(key);
  const slow=new Promise(res=>setTimeout(res,WAIT)).then(old);
  e.respondWith(Promise.race([net.then(r=>r.status>=500?old().then(h=>h||r):r,()=>old().then(h=>h||Response.error())),slow.then(h=>h||net)]));
  e.waitUntil(net.then(()=>stored,()=>{}));
});
