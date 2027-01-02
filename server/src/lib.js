import { DurableObject } from 'cloudflare:workers';
import { alt } from './db.js';
/* Die ganze Liederliste. Der kostenlose Tarif erlaubt 100.000 geschriebene Zeilen am Tag, darum liegen rund 150 Lieder zusammen in einer Zeile (Fach).
   Das Fach ergibt sich aus den ersten Zeichen der Video-Kennung. Je 256 Fächer bilden einen Block mit eigenem Suchverzeichnis (Wort → Lieder).
   Neue Lieder stehen in „neu“, bis der nächste Takt das Verzeichnis ihres Blocks neu baut. */
export const CH = 8192, BL = 256, SH = CH / BL;
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', VAL = new Uint8Array(128); [...AZ].forEach((c, i) => { VAL[c.charCodeAt(0)] = i; });
const ID = /^[A-Za-z0-9_-]{11}$/, MAXV = 2147483647, MAX_SONGS = 4e6, CACHE = 60e6, PART = 1.5e6;
export const fach = id => (VAL[id.charCodeAt(0)] << 7) | (VAL[id.charCodeAt(1)] << 1) | (VAL[id.charCodeAt(2)] >> 5);
const day = (t = Date.now()) => Math.floor(t / 864e5) - 20454;   // Tage seit 01.01.2026
const S = x => x == null ? '' : String(x), clean = (s, n) => S(s).replace(/[\t\r\n]+/g, ' ').slice(0, n).toWellFormed();
// Gleiche Wortregel wie matchNorm in index.html
let memo = new Map();
const word = w => { let k = memo.get(w); if (k === undefined) { k = w.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); if (memo.size > 30000) memo = new Map(); memo.set(w, k); } return k; };
export const toks = s => { const o = new Set(); for (const w of s.split(' ')) if (w) { const k = word(w); if (!k) continue; if (k.includes(' ')) k.split(' ').forEach(x => o.add(x)); else o.add(k); } return o; };
// Zeile: Kennung, Aufrufe, Tag, Titel, Kanal
const dec = l => { const [id, v, d, t, ch] = l.split('\t'); return { id, v: +v, d: +d, t, ch }; }, enc = x => x.id + '\t' + x.v + '\t' + x.d + '\t' + x.t + '\t' + x.ch;
const te = new TextEncoder(), td = new TextDecoder();

export function build(chunks) {   // chunks: je Fach ein Feld von Zeilen → ein Uint8Array
  const post = new Map(), base = new Uint32Array(chunks.length + 1), vs = []; let doc = 0;
  chunks.forEach((ls, c) => { base[c] = doc; for (const l of ls) { const x = dec(l); vs.push(Math.min(x.v, 1073741823)); if (x.t) for (const w of toks(x.t + ' ' + x.ch)) { const p = post.get(w); if (p) p.push(doc); else post.set(w, [doc]); } doc++; } }); base[chunks.length] = doc;
  const words = [...post.keys()].sort(), wb = te.encode(words.join('')), wo = new Uint32Array(words.length + 1), po = new Uint32Array(words.length + 1);
  let total = 0; for (const p of post.values()) total += p.length; const pb = new Uint8Array(total * 3); let o = 0, a = 0;
  words.forEach((w, i) => { wo[i] = a; a += te.encode(w).length; po[i] = o; let last = -1; for (const d of post.get(w)) { let g = d - last - 1; last = d; while (g > 127) { pb[o++] = g & 127 | 128; g >>>= 7; } pb[o++] = g; } });
  wo[words.length] = a; po[words.length] = o;
  const head = new Uint32Array([chunks.length, doc, words.length, wb.length, o]), v = Uint32Array.from(vs);
  const out = new Uint8Array(20 + base.byteLength + v.byteLength + wo.byteLength + po.byteLength + wb.length + o); let at = 0;
  for (const x of [head, base, v, wo, po, wb, pb.subarray(0, o)]) { out.set(new Uint8Array(x.buffer, x.byteOffset, x.byteLength), at); at += x.byteLength; }
  return out;
}
export function open(buf) {
  const h = new Uint32Array(buf.buffer, 0, 5), [nc, nd, nw, wl, pl] = h; let at = 20; const u32 = n => { const x = new Uint32Array(buf.buffer, at, n); at += n * 4; return x; };
  const base = u32(nc + 1), v = u32(nd), wo = u32(nw + 1), po = u32(nw + 1), wb = buf.subarray(at, at + wl), pb = buf.subarray(at + wl, at + wl + pl);
  return { nd, nw, base, v, wo, po, wb, pb, size: buf.length };
}
const cmp = (x, i, q) => { let a = x.wo[i], e = x.wo[i + 1], j = 0; for (; a < e && j < q.length; a++, j++) { const d = x.wb[a] - q[j]; if (d) return d; } return j < q.length ? -1 : 0; };   // 0 = Wort beginnt mit q
// Lieder eines Blocks, in denen mindestens need Gruppen vorkommen
function hits(x, groups, need, cb) {
  const cnt = new Uint8Array(x.nd), last = new Uint8Array(x.nd);
  groups.forEach((g, gi) => { const G = gi + 1; for (const q of g) {
    let lo = 0, hi = x.nw; while (lo < hi) { const m = lo + hi >> 1; if (cmp(x, m, q) < 0) lo = m + 1; else hi = m; }
    for (; lo < x.nw && cmp(x, lo, q) === 0; lo++) { let d = -1; for (let o = x.po[lo], e = x.po[lo + 1]; o < e;) { let g2 = 0, s = 0, b; do { b = x.pb[o++]; g2 |= (b & 127) << s; s += 7; } while (b > 127); d += g2 + 1; if (last[d] !== G) { last[d] = G; cnt[d]++; } } }
  } });
  for (let d = 0; d < x.nd; d++) if (cnt[d] >= need) cb(d);
}
// Gehört das wirklich dazu? (das Verzeichnis kann ein paar Minuten alt sein)
const match = (x, gw, need) => { const w = [...toks(x.t + ' ' + x.ch)]; let n = 0; for (const g of gw) if (g.some(q => w.some(y => y.startsWith(q)))) n++; return n >= need; };

const isNew = e => { const t = S(e.snippet?.title), m = ' ' + word(t) + ' ', len = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(S(e.contentDetails?.duration)), s = len ? (+len[1] || 0) * 86400 + (+len[2] || 0) * 3600 + (+len[3] || 0) * 60 + (+len[4] || 0) : 0;
  return e.status?.embeddable !== false && (/karao+k|カラオケ/i.test(t) || / (tone (nam|nu)|beat (chuan|goc)) /.test(m)) && !/#shorts?\b|\b(shorts|reaction|vlog|challenge)\b/i.test(t) && !(s >= 1 && s <= 89) && !(+e.player?.embedHeight > +e.player?.embedWidth); };

export class Lib extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.ix = new Map(); this.bytes = 0; this.oks = new Map(); this.neu = null; this.memo = new Map(); this.w = 0; this.wait = 0; this.line = null;
    this.sql.exec(`create table if not exists c(id integer primary key, n int, d int, t text); create index if not exists c_d on c(d);
      create table if not exists ix(s int, p int, b blob, primary key(s, p)) without rowid;
      create table if not exists neu(c int, id text, primary key(c, id)) without rowid;
      create table if not exists kv(k text primary key, v) without rowid;`);
  }
  kv(k, d = null) { const r = this.sql.exec('select v from kv where k=?', k).toArray()[0]; return r ? r.v : d; }
  set(k, v) { this.sql.exec('insert or replace into kv values(?,?)', k, v); }
  inc(k, n) { if (n) this.set(k, (this.kv(k, 0) || 0) + n); }
  read(c) { const r = this.sql.exec('select t from c where id=?', c).toArray()[0]; return r && r.t ? r.t.split('\n') : []; }
  write(c, ls) { let d = 99999, n = 0; for (const l of ls) { const a = l.indexOf('\t', 12), x = +l.slice(a + 1, l.indexOf('\t', a + 1)); if (x < d) d = x; n++; } this.sql.exec('insert or replace into c values(?,?,?,?)', c, n, d, ls.join('\n')); }
  db() { return this.env.DB.get(this.env.DB.idFromName('main')); }
  async ok(k, dev) { const q = S(k).trim().toUpperCase() + '|' + S(dev); let o = this.oks.get(q); if (!o || Date.now() - o.t > 60e3) { if (this.oks.size > 500) this.oks.clear(); o = { t: Date.now(), r: await this.db().ok(k, dev) }; if (o.r) this.oks.set(q, o); } return o.r; }
  // neue Lieder, die noch nicht im Verzeichnis stehen: Fach → Kennungen
  fresh() { if (!this.neu) { this.neu = new Map(); for (const r of this.sql.exec('select c, id from neu')) { const s = this.neu.get(r.c); if (s) s.add(r.id); else this.neu.set(r.c, new Set([r.id])); } } return this.neu; }
  addNeu(c, id) { const f = this.fresh(); let s = f.get(c); if (!s) f.set(c, s = new Set()); if (!s.has(id)) { s.add(id); this.sql.exec('insert or ignore into neu values(?,?)', c, id); } }
  index(s) {
    let x = this.ix.get(s); if (x) return x;
    const ps = this.sql.exec('select b from ix where s=? order by p', s).toArray().map(r => new Uint8Array(r.b)); if (!ps.length) return null;
    const buf = new Uint8Array(ps.reduce((a, p) => a + p.length, 0)); let at = 0; for (const p of ps) { buf.set(p, at); at += p.length; }
    x = open(buf); if (this.bytes + x.size < CACHE) { this.ix.set(s, x); this.bytes += x.size; } return x;
  }
  rebuild(s) {   // Verzeichnis eines Blocks neu bauen
    if (this.bytes > 15e6) { this.ix.clear(); this.bytes = 0; }   // höchstens 128 MB Arbeitsspeicher: Platz machen, die nächste Suche lädt neu
    const chunks = []; for (let i = 0; i < BL; i++) chunks.push([]);
    for (const r of this.sql.exec('select id, t from c where id>=? and id<?', s * BL, (s + 1) * BL)) if (r.t) chunks[r.id - s * BL] = r.t.split('\n');
    const b = build(chunks);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('delete from ix where s=?', s); for (let p = 0; p * PART < b.length; p++) this.sql.exec('insert into ix values(?,?,?)', s, p, b.slice(p * PART, (p + 1) * PART));
      this.sql.exec('delete from neu where c>=? and c<?', s * BL, (s + 1) * BL);
    });
    const f = this.fresh(); for (const c of f.keys()) if (c >= s * BL && c < (s + 1) * BL) f.delete(c);
    const old = this.ix.get(s); if (old) { this.bytes -= old.size; this.ix.delete(s); } return b.length;
  }
  find(g, miss, cap = 1000) {
    const gw = g.map(e => Array.isArray(e) ? [...new Set(e.filter(w => typeof w === 'string').map(w => w.slice(0, 40)).filter(w => w && !/\s/.test(w)))].slice(0, 41) : []).filter(x => x.length); if (!gw.length) return null;
    const need = miss && gw.length >= 2 && gw.length <= 8 ? gw.length - 1 : gw.length, gb = gw.map(x => x.map(w => te.encode(w))), ab = day() - 30, want = new Map(), cand = [];
    for (let s = 0; s < SH; s++) { const x = this.index(s); if (x) hits(x, gb, need, d => cand.push(x.v[d] * 8388608 + s * 262144 + d)); }
    const key = Float64Array.from(cand).sort(), top = key.subarray(Math.max(0, key.length - cap * 1.1));   // etwas mehr, falls einzelne veraltet sind
    for (const k of top) { const a = k % 8388608, s = Math.floor(a / 262144), d = a % 262144, b = this.index(s).base; let lo = 0, hi = BL; while (lo + 1 < hi) { const m = lo + hi >> 1; if (b[m] <= d) lo = m; else hi = m; } const c = s * BL + lo, w = want.get(c); if (w) w.add(d - b[lo]); else want.set(c, new Set([d - b[lo]])); }
    const out = new Map(), take = (l, sure) => { const x = dec(l); if (x.t && x.d >= ab && !out.has(x.id) && (sure || match(x, gw, need))) out.set(x.id, x); }, f = this.fresh();
    for (const [c, sl] of want) { const ls = this.read(c), fr = f.get(c); for (const i of sl) if (ls[i]) take(ls[i], !fr || !fr.has(ls[i].slice(0, 11))); }
    for (const [c, ids] of f) for (const l of this.read(c)) if (ids.has(l.slice(0, 11))) take(l);
    return [...out.values()].sort((a, b) => b.v - a.v).slice(0, cap).map(x => [x.id, x.t, x.ch, x.v]);
  }
  // Viele fragen gleichzeitig: schön der Reihe nach, damit die ersten Antworten gleich hinausgehen. Warten mehr als vier,
  // gibt es je Suche nur die 300 meistgesehenen statt 1.000 Treffer, das geht dreimal so schnell. Gleiche Fragen 5 Minuten merken
  async search(b, size) {
    const q = JSON.stringify([b.g, !!b.miss]), good = () => { const m = this.memo.get(q); return m && Date.now() - m.t < 3e5 && m.w === this.w ? m.s : null; };
    let s = good();
    if (!s) {
      this.wait++; const vor = this.line; let weiter; this.line = new Promise(r => { weiter = r; });
      try {
        await vor; s = good();
        if (!s) { const cap = this.wait > 4 ? 300 : 1000, items = this.find(b.g, !!b.miss, cap); if (!items) return Response.json(size); s = JSON.stringify({ ok: true, items }); if (cap === 1000) { if (this.memo.size > 60) this.memo.clear(); this.memo.set(q, { t: Date.now(), w: this.w, s }); } }
      } finally { this.wait--; setTimeout(weiter, 0); }
    }
    return new Response(s, { headers: { 'content-type': 'application/json' } });
  }
  // rows: Lieder {id,v,d,t,ch}. Neuerer Stand gewinnt. Plätze bleiben gleich (gelöscht = leerer Titel), sonst passt das Verzeichnis nicht mehr
  merge(rows, { del = [], delAge = 5, add = true, neu = true } = {}) {
    const by = new Map(), put = (id, x) => { const c = fach(id), m = by.get(c); if (m) m.set(id, x); else by.set(c, new Map([[id, x]])); }, today = day();
    for (const id of del) put(id, null); for (const x of rows) put(x.id, x);
    let n = 0, more = 0, gone = 0; this.w++;
    this.ctx.storage.transactionSync(() => { for (const [c, m] of by) {
      const ls = this.read(c); let ch = false;
      for (let i = 0; i < ls.length; i++) { const id = ls[i].slice(0, 11), x = m.get(id); if (x === undefined) continue; m.delete(id); const o = dec(ls[i]);
        if (x === null) { if (o.d < today - delAge && o.d !== 99999) { ls[i] = enc({ id, v: 0, d: 99999, t: '', ch: '' }); gone++; ch = true; } }
        else if (x.d > o.d || o.d === 99999) { if (o.d === 99999) more++; ls[i] = enc(x); n++; ch = true; if (neu && (o.t !== x.t || o.ch !== x.ch)) this.addNeu(c, id); } }
      if (add) for (const x of m.values()) if (x) { ls.push(enc(x)); n++; more++; ch = true; if (neu) this.addNeu(c, x.id); }
      if (ch) this.write(c, ls);
    } this.inc('songs', more - gone); });
    return { n, more, gone };
  }
  async fetch(req) {
    const u = new URL(req.url), f = u.pathname.split('/').pop();
    if (f === 'stand') return Response.json(this.stand());
    if (u.pathname.startsWith('/umzug/')) return Response.json(await this.umzug(f, u));
    let b; try { b = await req.json(); } catch { return new Response('{}', { status: 400 }); }
    const r = b && await this.ok(b.k, b.dev); if (!r) return Response.json(f === 'karapro_lib_ver' ? null : { ok: false, reason: 'key' });
    const size = { ok: false, reason: 'size' };
    if (f === 'karapro_lib_ver') return Response.json(3);
    if (f === 'karapro_lib_find') { if (!Array.isArray(b.g) || b.g.length < 1 || b.g.length > 20) return Response.json(size); return this.search(b, size); }
    if (f === 'karapro_lib_miss') { const add = b.add ?? [], del = b.del ?? []; if (!Array.isArray(add) || !Array.isArray(del) || add.length > 300 || del.length > 1000) return Response.json(size); return Response.json(await this.db().miss({ grp: r.grp, add, del })); }
    if (f === 'karapro_lib_due') { const bis = day() - Math.max(+b.age || 0, 5), ids = []; for (const x of this.sql.exec('select t from c where d<? order by d limit 60', bis).toArray()) for (const l of x.t.split('\n')) if (ids.length < 1000 && dec(l).d < bis) ids.push(l.slice(0, 11)); return Response.json({ ok: true, ids }); }
    if (f === 'karapro_lib_put') {
      const { ch, rows } = b, del = b.del ?? [], today = day(); if (!Array.isArray(ch) || !Array.isArray(rows) || !Array.isArray(del) || rows.length > 1000 || ch.length > 1000 || del.length > 1000) return Response.json(size);
      const m = new Map(), voll = this.kv('songs', 0) > MAX_SONGS || this.sql.databaseSize > 9e8;
      for (const e of rows) { if (!Array.isArray(e) || !ID.test(S(e[0])) || !/^\d{1,15}$/.test(S(e[2])) || !/^\d{1,4}$/.test(S(e[3])) || !/^\d{1,4}$/.test(S(e[4]))) continue; const t = clean(e[1], 140), d = Math.min(+e[4], today), name = ch[+e[3]]; if (!t || name == null || d < today - 30) continue; const o = m.get(e[0]); if (!o || d > o.d) m.set(e[0], { id: e[0], v: Math.min(+e[2], MAXV), d, t, ch: clean(name, 80) }); }
      const z = this.merge([...m.values()], { del: del.filter(x => ID.test(S(x))), add: !voll }); return Response.json({ ok: true, n: z.n, voll });
    }
    if (f === 'karapro_lib_yt') {
      if (r.grp !== this.kv('grp')) return Response.json({ ok: false }); const err = S(this.kv('err'));
      if (b.yt == null) return Response.json({ ok: true, need: !this.kv('yt') || (/^40[013]/.test(err) && !/quota|rate/i.test(err)) });
      if (!/^[A-Za-z0-9_-]{20,60}$/.test(S(b.yt))) return Response.json({ ok: false });
      this.set('yt', b.yt); this.set('err', null); this.set('err_at', null); return Response.json({ ok: true, need: false });
    }
    return new Response('{}', { status: 404 });
  }
  stand() { const o = {}; for (const k of ['songs', 'ok_at', 'n', 'neu', 'weg', 'err', 'err_at', 'neu_pos']) o[k] = this.kv(k); const x = this.sql.exec('select min(d) d from c').toArray()[0]; return { ...o, warten: S(this.kv('liste')).length / 12 | 0, aelteste_tage: x.d == null ? null : day() - x.d, schluessel: !!this.kv('yt'), mb: Math.round(this.sql.databaseSize / 1e5) / 10 }; }
  setGrp(g, pos) { this.set('grp', g); this.set('neu_pos', Math.max(0, pos || 0)); this.set('liste', ''); }

  /* Auffrischen (30-Tage-Regel von Google): alle 6 Minuten zwei Fächer mit den ältesten Liedern, rund 300 Lieder, 6 bis 7 YouTube-Punkte.
     Ganze Liste in gut 17 Tagen. Dazu neue Kennungen aus neu.txt und ein Suchverzeichnis neu bauen. */
  async tick() {
    if (this.busy) return; this.busy = true;
    try {
      const today = day(), now = Date.now();
      if (this.kv('tag') !== today && now % 864e5 > 4.6 * 3600e3) {
        for (const r of this.sql.exec('select id from c where d<?', today - 30).toArray()) this.write(r.id, this.read(r.id).map(l => { const x = dec(l); return x.d < today - 30 && x.t ? enc({ ...x, v: 0, t: '', ch: '' }) : l; }));
        try { const r = await fetch(this.env.NEU + '?t=' + now); if (r.ok) { const l = (await r.text()).replace(/\r/g, '').split('\n'); if (l.at(-1) === '') l.pop(); const pos = this.kv('neu_pos', 0) || 0, ids = l.slice(pos).map(x => x.trim()).filter(x => ID.test(x)); if (ids.length) { const all = S(this.kv('liste')) + ids.join('\n') + '\n'; if (all.length < 1.9e6) { this.set('liste', all); this.set('neu_pos', l.length); } } } } catch {}
        this.set('tag', today);
      }
      const f = this.fresh(), dirty = new Map(); for (const [c, s] of f) dirty.set(c / BL | 0, (dirty.get(c / BL | 0) || 0) + s.size);
      if (dirty.size) this.rebuild([...dirty].sort((a, b) => b[1] - a[1])[0][0]);
      const yt = this.kv('yt'); if (!yt || (this.kv('err_at') || 0) > now - 55 * 60e3) return;
      const liste = S(this.kv('liste')); let ids, neu = false;
      if (liste && this.kv('dran') !== 1) { neu = true; ids = [...new Set(liste.slice(0, 500 * 12).split('\n').filter(Boolean))].filter(id => !this.read(fach(id)).some(l => l.startsWith(id) && dec(l).d !== 99999)); }
      else { const late = this.sql.exec('select count(*) n from c where d<?', today - 22).toArray()[0].n > 300; ids = []; for (const r of this.sql.exec('select t from c where d<? order by d limit ?', today - (+this.env.FRISCH || 10), late ? 5 : 2).toArray()) for (const l of r.t.split('\n')) if (dec(l).d !== 99999) ids.push(l.slice(0, 11)); }
      this.set('dran', neu ? 1 : 0);   // abwechselnd: neue Lieder und Auffrischen
      let n = 0, weg = 0, plus = 0;
      for (let i = 0; i < ids.length; i += 50) {
        const part = ids.slice(i, i + 50), q = new URLSearchParams({ part: 'snippet,status,statistics,contentDetails,player', maxWidth: 1000, maxHeight: 1000, maxResults: 50, id: part.join(','), fields: 'items(id,snippet(title,channelTitle),status/embeddable,statistics/viewCount,contentDetails/duration,player(embedHeight,embedWidth))' });
        let r, j; try { r = await fetch(this.env.YT + '?' + q, { headers: { 'x-goog-api-key': yt }, signal: AbortSignal.timeout(20000) }); j = await r.json(); } catch {}
        if (r?.status !== 200 || !Array.isArray(j?.items) || (!neu && j.items.length < part.length / 10)) { this.set('err', (S(r?.status) + ' ' + S(j?.error?.errors?.[0]?.reason || j?.error?.status || 'leer')).slice(0, 200)); this.set('err_at', now); break; }
        const rows = j.items.filter(e => part.includes(e.id) && S(e.snippet?.title) && e.status?.embeddable !== false && (!neu || isNew(e))).map(e => ({ id: e.id, v: Math.min(+e.statistics?.viewCount || 0, MAXV), d: today, t: clean(e.snippet.title, 140), ch: clean(e.snippet.channelTitle, 80) || '?' })), have = new Set(rows.map(x => x.id));
        const z = this.merge(rows, { del: neu ? [] : part.filter(x => !have.has(x)), add: neu && this.kv('songs', 0) < MAX_SONGS }); weg += z.gone; if (neu) plus += z.more; else n += z.n;
        if (i + 50 >= ids.length) { this.set('ok_at', now); this.set('err', null); this.set('err_at', null); }
      }
      if (neu && this.kv('err_at') !== now) this.set('liste', liste.slice(500 * 12));
      this.inc('n', n); this.inc('weg', weg); this.inc('neu', plus);
    } finally { this.busy = false; }
  }
  // Umzug: lib/1?a=A holt alle Lieder, deren Kennung mit A beginnt; lib/bau?s=0 baut ein Verzeichnis; lib/takt löst einen Takt aus
  async umzug(f, u) {
    if (f === 'bau') return { bytes: this.rebuild(+u.searchParams.get('s')) };
    if (f === 'find') { const i = (await (await this.search({ g: JSON.parse(u.searchParams.get('g')), miss: u.searchParams.get('miss') === '1' }, {})).json()).items || []; return { n: i.length, ids: i.map(x => x[0]).sort().join(','), top: i[0] }; }
    if (f === 'takt') { await this.tick(); return this.stand(); }
    if (f === 'zaehlen') { const r = this.sql.exec('select count(*) c, sum(n) n, max(n) m, sum(length(t)) b from c').toArray()[0]; return { ...r, ix: this.sql.exec('select count(*) n, sum(length(b)) b from ix').toArray()[0], neu: this.sql.exec('select count(*) n from neu').toArray()[0].n }; }
    const r = await alt(this.env, 'karapro_export_lib', { tok: this.env.UMZUG, a: u.searchParams.get('a') });
    if (!r.ok) return { fehler: r.status, text: (await r.text()).slice(0, 300) };
    const rows = (await r.json()).map(x => ({ id: x[0], v: x[1], d: x[2], t: clean(x[3], 140), ch: clean(x[4], 80) }));
    return { gelesen: rows.length, ...this.merge(rows, { neu: u.searchParams.get('neu') === '1' }) };
  }
}
