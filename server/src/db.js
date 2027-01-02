import { DurableObject } from 'cloudflare:workers';
// Schlüssel, Räume, Beitritts-Codes, Suchspeicher, „Nicht gefunden“. Verhält sich wie vorher die Supabase-Funktionen karapro_*.
const MIN = 60e3, H = 60 * MIN, DAY = 24 * H, CODE = /^[A-Z0-9]{6}$/, ID = /^[A-Za-z0-9_-]{11}$/;
const S = x => x == null ? '' : String(x), up = x => S(x).trim().toUpperCase(), json = (x, d) => { try { return JSON.parse(x); } catch { return d; } };
const code6 = x => S(x).trim().slice(0, 6).toUpperCase(), iso = t => t ? new Date(t).toISOString() : null, arr = x => Array.isArray(x) ? x : [];
const plain = t => S(t).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/ß/g, 'ss');
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const alt = (env, fn, body) => fetch(env.ALT + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: env.ALT_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const TABLES = { keys: 'key name active created_at last_used device bound_at multi room room_at room_pub link tv_at tv_room', rooms: 'code key pub at', codes: 'code room key at replaced_at', songs: 'grp id at', miss: 'grp n q c r y first_at last_at', count: 'key songs channels at', cache: 'q data at' };
export class Db extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec(`create table if not exists keys(key text primary key, name text, active int default 1, created_at int, last_used int, device text, bound_at int, multi int default 0, room text, room_at int, room_pub text, link text, tv_at int, tv_room text) without rowid;
      create table if not exists rooms(code text primary key, key text, pub text, at int) without rowid;
      create table if not exists codes(code text primary key, room text, key text, at int, replaced_at int) without rowid;
      create table if not exists songs(grp text, id text, at int, primary key(grp, id)) without rowid;
      create table if not exists miss(grp text, n text, q text, c int default 1, r text, y int default 0, first_at int, last_at int, primary key(grp, n)) without rowid;
      create table if not exists count(key text primary key, songs int, channels int, at int) without rowid;
      create table if not exists cache(q text primary key, data text, at int) without rowid;
      create table if not exists admin(id int primary key, pw_hash text) without rowid;
      create table if not exists fail(at int, ip text);`);
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  get(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }
  run(q, ...a) { return this.sql.exec(q, ...a).rowsWritten; }
  key(k) { const r = this.get('select * from keys where key=?', up(k)); return r && r.active ? r : null; }
  bound(r, dev) { return r.multi || r.device == null || r.device === S(dev); }   // wie vorher: noch nicht gebunden zählt als erlaubt
  strict(r, dev) { return r.multi || (r.device != null && r.device === S(dev)); }
  used(k) { const now = Date.now(); this.run('update keys set last_used=? where key=? and (last_used is null or last_used<?)', now, k, now - MIN); }
  // Für die Liederliste: darf dieses Gerät?
  ok(k, dev) { const r = this.key(k); return r && this.strict(r, dev) ? { grp: r.link || r.key } : null; }

  async fetch(req) {
    const u = new URL(req.url), f = u.pathname.split('/').pop();
    if (u.pathname.startsWith('/umzug/')) return Response.json(await this.umzug(req));
    let b; try { b = await req.json(); } catch { return new Response('{}', { status: 400 }); }
    const n = f.replace(/^karapro_/, ""), fn = Object.hasOwn(RPC, n) && !n.startsWith("lib_") ? RPC[n] : null; if (!fn || !b || typeof b !== 'object') return new Response('{}', { status: 404 });
    return Response.json((await fn.call(this, b, req)) ?? null);
  }
  // Übernimmt alle Tabellen auf einmal; was hier neuer ist, bleibt
  async umzug(req) {
    const r = await alt(this.env, 'karapro_export_db', { tok: this.env.UMZUG });
    if (!r.ok) return { fehler: r.status, text: (await r.text()).slice(0, 300) };
    const d = await r.json(), out = {};
    this.ctx.storage.transactionSync(() => {
      for (const t in TABLES) {
        const cols = TABLES[t].split(' '); this.run('delete from ' + t); out[t] = 0;
        for (const x of arr(d[t])) { this.run(`insert into ${t}(${cols}) values(${cols.map(() => '?')})`, ...cols.map(c => { const v = x[c]; return v == null ? null : typeof v === 'boolean' ? +v : typeof v === 'object' ? JSON.stringify(v) : v; })); out[t]++; }
      }
    });
    await this.env.LIB.get(this.env.LIB.idFromName('main')).setGrp(d.grp, d.neu_pos);
    return out;
  }
  // Admin-Passwort: beim ersten Anmelden fragt der Server einmal den alten Server (ALT), danach liegt hier ein eigener Prüfwert
  async hash(pw, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']); return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, k, 256)); }
  async setPw(pw) { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); this.run('insert or replace into admin(id,pw_hash) values(1,?)', salt + ':' + await this.hash(pw, salt)); }
  async adminOk(pw, req) {
    const ip = S(req.headers.get('cf-connecting-ip')), now = Date.now(); pw = S(pw).slice(0, 200);
    this.run('delete from fail where at<?', now - 15 * MIN);
    if (this.get('select count(*) n from fail where ip=?', ip).n >= 10 || this.get('select count(*) n from fail').n >= 300) return 'gesperrt';
    this.run('insert into fail values(?,?)', now, ip);   // erst als Fehlversuch zählen, bei Erfolg wieder streichen
    const h = S(this.get('select pw_hash h from admin where id=1')?.h); let good = false;
    if (h) { const salt = h.split(':')[0]; good = !!pw && salt + ':' + await this.hash(pw, salt) === h; }
    else if (pw && this.env.ALT) { const r = await (await alt(this.env, 'karapro_admin', { pw, action: 'list' })).json(); good = r?.ok === true; if (good) await this.setPw(pw); else if (r?.error === 'gesperrt') return 'gesperrt'; }
    if (!good) return 'falsch';
    this.run('delete from fail where ip=? and at=?', ip, now); return 'ok';
  }
}
const no = reason => reason ? { ok: false, reason } : { ok: false };
const RPC = {
  check_key({ k, dev }) {
    const r = this.key(k); if (!r) return no(); const d = S(dev).trim().slice(0, 64);
    if (!r.multi && d) { if (r.device == null) this.run('update keys set device=?, bound_at=? where key=?', d, Date.now(), r.key); else if (r.device !== d) return no('device'); }
    this.used(r.key); return { ok: true, name: r.name };
  },
  set_room({ k, dev, code, pub }) {
    if (!CODE.test(S(code))) return no(); const r = this.key(k); if (!r) return no(); if (!this.bound(r, dev)) return no('device');
    const p = /^[A-Za-z0-9+/]{86}[A-Za-z0-9+/=]{2}$/.test(S(pub)) ? pub : null, now = Date.now();
    this.run('update keys set room=?, room_at=?, room_pub=? where key=?', code, now, p, r.key);
    this.run('insert into rooms(code,key,pub,at) values(?,?,?,?) on conflict(code) do update set pub=excluded.pub, at=excluded.at where rooms.key=excluded.key', code, r.key, p, now);
    this.run('delete from rooms where at<?', now - 2 * DAY); return { ok: true };
  },
  set_code({ k, dev, room, code }) {
    if (!CODE.test(S(code)) || !room) return no(); const r = this.key(k); if (!r) return no(); if (!this.bound(r, dev)) return no('device');
    if (!this.get('select 1 x from rooms where code=? and key=?', S(room), r.key)) return no('room');
    if (this.get('select 1 x from rooms where code=?', code)) return no('taken');
    const now = Date.now(); this.run('delete from codes where at<?', now - 2 * DAY);
    const c = this.get('select room from codes where code=?', code); if (c && c.room !== room) return no('taken');
    this.run('insert into codes(code,room,key,at) values(?,?,?,?) on conflict(code) do update set replaced_at=null', code, room, r.key, now);
    this.run('update codes set replaced_at=? where room=? and code<>? and replaced_at is null', now, room, code); return { ok: true };
  },
  join({ code }) {
    const q = code6(code), now = Date.now(), c = this.get('select * from codes where code=?', q);
    const live = x => this.get('select 1 x from rooms x join keys k on k.key=x.key and k.active=1 where x.code=? and x.at>?', x, now - 10 * MIN);
    if (c) return (c.replaced_at == null || c.replaced_at > now - MIN) && live(c.room) ? { ok: true, room: c.room } : no('old');
    return live(q) && !this.get('select 1 x from codes where room=? limit 1', q) ? { ok: true, room: q } : no('none');
  },
  room_pub({ code }) {
    const q = code6(code), ab = Date.now() - DAY;
    const r = this.get('select x.pub from rooms x join keys k on k.key=x.key and k.active=1 where x.code=? and x.pub is not null and x.at>?', q, ab)
      || this.get('select room_pub pub from keys where room=? and active=1 and room_pub is not null and room_at>? order by room_at desc limit 1', q, ab);
    return r ? { ok: true, pub: r.pub } : no();
  },
  find_room({ k }) {
    const r = this.key(k); if (!r) return no('key'); const g = r.link || r.key;
    const h = this.get('select room from keys where (key=? or link=?) and active=1 and room is not null and room_at>=? order by room_at desc limit 1', g, g, Date.now() - DAY);
    if (!h) return no('room'); this.used(r.key); return { ok: true, room: h.room };
  },
  linked_keys({ k, dev }) {
    const r = this.key(k); if (!r || !this.bound(r, dev) || (r.link && r.device == null)) return []; const g = r.link || r.key;
    return this.all('select key from keys where (key=? or link=?) and key<>? and active=1', g, g, r.key).map(x => x.key);
  },
  tv_here({ k, dev, code }) {
    if (!CODE.test(S(code))) return no(); const r = this.key(k); if (!r) return no(); if (!this.bound(r, dev)) return no('device');
    this.run('update keys set tv_at=?, tv_room=? where key=?', Date.now(), code, r.key); return { ok: true };
  },
  tv_find({ k }) {
    const r = this.key(k); if (!r) return no(); const g = r.link || r.key;
    const h = this.get('select tv_room from keys where (key=? or link=?) and active=1 and tv_room is not null and tv_at>? order by tv_at desc limit 1', g, g, Date.now() - MIN);
    return h ? { ok: true, room: h.tv_room } : no();
  },
  room_moved({ code }) {
    const q = code6(code), now = Date.now(), r = this.get('select k.key, k.link from rooms x join keys k on k.key=x.key and k.active=1 where x.code=? and x.at>?', q, now - 12 * H); if (!r) return no();
    const g = r.link || r.key, h = this.get('select tv_room from keys where (key=? or link=?) and active=1 and key<>? and tv_room is not null and tv_room<>? and tv_at>? order by tv_at desc limit 1', g, g, r.key, q, now - MIN);
    return h ? { ok: true, room: h.tv_room } : no();
  },
  count_set({ k, dev, songs, channels }) {
    const r = this.key(k); if (!r) return no('key'); if (!this.strict(r, dev)) return no('device');
    if (!(Number.isInteger(songs) && songs >= 0 && songs <= 1e8 && Number.isInteger(channels) && channels >= 0 && channels <= 1e6)) return no('size');
    this.run('insert or replace into count(key,songs,channels,at) values(?,?,?,?)', r.key, songs, channels, Date.now()); return { ok: true };
  },
  songs_sync({ k, dev, add, del }) {
    const r = this.key(k); if (!r) return no('key'); if (!this.strict(r, dev)) return no('device');
    add = add ?? []; del = del ?? []; if (!Array.isArray(add) || !Array.isArray(del) || add.length > 500 || del.length > 500) return no('size');
    const g = r.link || r.key, now = Date.now();
    for (const id of del) this.run('delete from songs where grp=? and id=?', g, S(id));
    if (add.length && this.get('select count(*) n from songs where grp=?', g).n < 20000) {
      for (const e of add) if (Array.isArray(e) && ID.test(S(e[0])) && /^[0-9]{1,14}$/.test(S(e[1]))) this.run('insert or ignore into songs(grp,id,at) values(?,?,?)', g, e[0], Math.min(now, +e[1]));
      this.run('delete from songs where grp not in (select key from keys)');
    }
    return { ok: true, songs: this.all('select id, at from songs where grp=?', g).map(x => [x.id, x.at]) };
  },
  cache_get({ q }) { const r = this.get('select data from cache where q=? and at>?', S(q).slice(0, 300), Date.now() - 30 * DAY); return r ? json(r.data, null) : null; },
  cache_put({ k, q, data }) {
    if (!this.key(k)) return false; q = S(q); const it = data?.items; if (q.length > 300 || !Array.isArray(it) || it.length > 100) return false;
    if (it.some(i => !i || typeof i !== 'object' || !ID.test(S(i.id)) || S(i.title).length > 200 || S(i.channel).length > 120)) return false;
    const clean = { items: it.map(i => ({ id: i.id, title: S(i.title), channel: S(i.channel), ...(Number.isInteger(i.n) && i.n >= 0 && i.n < 1e12 ? { n: i.n } : {}) })), next: S(data.next).slice(0, 120) };
    const now = Date.now(); this.run('insert or replace into cache(q,data,at) values(?,?,?)', q, JSON.stringify(clean), now); this.run('delete from cache where at<?', now - 30 * DAY); this.find = null; return true;
  },
  cache_find({ q }) {
    const w = plain(S(q).trim().slice(0, 200)).split(/[^\p{L}\p{N}]+/u).filter(x => x && x !== 'karaoke').slice(0, 6); if (!w.length) return [];
    if (!this.find || Date.now() - this.find.t > H) { const m = new Map(); for (const r of this.all('select data from cache where at>?', Date.now() - 30 * DAY)) for (const i of json(r.data, {}).items || []) if (!m.has(i.id)) m.set(i.id, [plain(i.title + ' ' + S(i.channel)), i]); this.find = { t: Date.now(), l: [...m.values()] }; }
    const out = []; for (const [t, i] of this.find.l) if (w.every(x => t.includes(x))) { out.push(i); if (out.length >= 30) break; } return out;
  },
  // „Nicht gefunden“
  lib_miss_({ grp: g, add, del }) {
    const now = Date.now();
    this.run('delete from miss where last_at<? or grp not in (select key from keys)', now - 90 * DAY);
    for (const n of del) this.run('delete from miss where grp=? and n=?', g, S(n));
    const seen = new Set();
    for (const e of add) {
      if (!Array.isArray(e) || S(e[0]).length < 2 || !S(e[1])) continue; const n = S(e[0]).slice(0, 80); if (seen.has(n)) continue; seen.add(n);
      const c = /^[1-9][0-9]{0,2}$/.test(S(e[4])) ? +e[4] : 1;
      this.run('insert into miss(grp,n,q,r,y,c,first_at,last_at) values(?,?,?,?,?,?,?,?) on conflict(grp,n) do update set q=excluded.q, r=excluded.r, y=max(y,excluded.y), c=min(c+excluded.c,9999), last_at=excluded.last_at', g, n, S(e[1]).slice(0, 80), e[2] === 'voll' ? 'voll' : 'nichts', S(e[3]) === 'true' ? 1 : 0, c, now, now);
    }
    if (add.length) this.run('delete from miss where grp=? and n in (select n from miss where grp=? order by last_at desc, n limit -1 offset 1000)', g, g);
    return { ok: true, items: this.all('select * from miss where grp=? order by last_at desc, n', g).map(m => [m.n, m.q, m.r, !!m.y, m.c]) };
  },
  async admin({ pw, action, k, person, on_, newpw }, req) {
    const s = await this.adminOk(pw, req); if (s !== 'ok') return { error: s };
    const name = S(person).trim();
    if (action === 'create') {
      if (!name) return { error: 'name' }; let key;
      do { let d = ''; while (d.length < 12) { const x = crypto.getRandomValues(new Uint8Array(1))[0]; if (x < 250) d += x % 10; } key = `KARA-${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8)}`; } while (this.get('select 1 x from keys where key=?', key));
      this.run('insert into keys(key,name,active,created_at,multi) values(?,?,1,?,0)', key, name.slice(0, 40), Date.now()); return { ok: true, key };
    }
    if (action === 'pw') { if (S(newpw).length < 8) return { error: 'kurz' }; await this.setPw(S(newpw).slice(0, 200)); return { ok: true }; }
    k = S(k);
    if (action === 'set') this.run('update keys set active=? where key=?', on_ ? 1 : 0, k);
    else if (action === 'unbind') this.run('update keys set device=null, bound_at=null where key=?', k);
    else if (action === 'delete') this.run('delete from keys where key=?', k);
    else if (action === 'link') {
      if (!person || person === k) this.run('update keys set link=null where key=?', k);
      else if (this.get('select 1 x from keys where key=? and link is null', S(person))) { this.run('update keys set link=? where key=?', S(person), k); this.run('update keys set link=null where link=?', k); }
      else return { error: 'link' };
    } else if (action !== 'list') return { error: 'action' };
    return { ok: true, keys: this.all('select * from keys order by created_at desc').map(x => ({ key: x.key, name: x.name, active: !!x.active, created_at: iso(x.created_at), last_used: iso(x.last_used), bound: x.device != null, bound_at: iso(x.bound_at), multi: !!x.multi, link: x.link })) };
  }
};
Db.prototype.miss = function (x) { return RPC.lib_miss_.call(this, x); };
