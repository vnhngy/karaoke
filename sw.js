const C='kc-v3';
self.addEventListener('install',e=>{self.skipWaiting();});
// Alte Speicher löschen (kc-v2 hat jede Versionsprüfung einzeln gespeichert und wurde immer größer)
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||!req.url.startsWith(self.location.origin))return;
  // Die Seite selbst nur einmal speichern, egal mit welchem ?r=…, ?v=… usw. (für den Start ohne Internet)
  const u=new URL(req.url);
  // Bausteine in lib/ ändern sich nie (neue Fassung = neuer Name): einmal laden, danach vom Gerät
  if(u.pathname.includes('/lib/')){e.respondWith(caches.match(req).then(h=>h||fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(req,c));}return r;})));return;}
  const key=(req.mode==='navigate'||u.searchParams.has('v'))?u.origin+u.pathname:req;
  e.respondWith(fetch(req,{cache:'no-store'}).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(key,c));}return r;}).catch(()=>caches.match(key)));
});
