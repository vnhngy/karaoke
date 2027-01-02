// KaraPro-Server auf Cloudflare (kostenloser Tarif). Drei Teile:
// Raum = Nachrichtenkanal zwischen Bühne und Handys, Db = Schlüssel, Räume, Codes, Lib = die ganze Liederliste.
import { Raum } from './raum.js';
import { Db } from './db.js';
import { Lib } from './lib.js';
export { Raum, Db, Lib };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-max-age': '86400' };
const EU = { locationHint: 'weur' };
const one = (ns, name) => ns.get(ns.idFromName(name), EU);
const withCors = async r => { const h = new Headers(r.headers); for (const k in CORS) h.set(k, CORS[k]); h.set('cache-control', 'no-store'); return new Response(r.body, { status: r.status, headers: h }); };
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (u.pathname === '/ws') {
      const c = u.searchParams.get('c') || '';
      if (req.headers.get('upgrade') !== 'websocket' || !/^(karaoke-[A-Z0-9]{6}|kp-setup-[0-9a-f]{32})$/.test(c)) return new Response('', { status: 400 });
      return one(env.RAUM, c).fetch(req);
    }
    const m = /^\/rpc\/karapro_([a-z_]+)$/.exec(u.pathname);
    try {
      if (m && req.method === 'POST') {
        if (+(req.headers.get('content-length') || 0) > 2e6) return withCors(new Response('', { status: 413 }));
        return withCors(await one(m[1].startsWith('lib_') ? env.LIB : env.DB, 'main').fetch(req));
      }
      if (u.pathname === '/stand') return withCors(await one(env.LIB, 'main').fetch(req));
      // Nur für den Umzug: geht nur, solange das Geheimnis UMZUG hinterlegt ist
      const a = /^\/umzug\/(db|lib)\//.exec(u.pathname);
      if (a && env.UMZUG && req.headers.get('x-umzug') === env.UMZUG) return withCors(await one(a[1] === 'lib' ? env.LIB : env.DB, 'main').fetch(req));
    } catch (e) { console.error(e?.stack || e); return withCors(new Response('{}', { status: 503 })); }
    return new Response('KaraPro', { status: u.pathname === '/' ? 200 : 404 });
  },
  async scheduled(ev, env) { await one(env.LIB, 'main').tick(); }
};
