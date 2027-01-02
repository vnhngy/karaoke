/* KaraPro: Nachrichtenkanal zum eigenen Server (Cloudflare). Gleiche Aufrufe wie vorher bei Supabase:
   createClient(url).channel(name).on('broadcast', {event}, cb).subscribe(status).send({type, event, payload}).
   Verbindet sich nach jeder Störung von selbst neu und meldet dann wieder SUBSCRIBED. */
(() => {
  class Chan {
    constructor(url, name) { this.url = url.replace(/^http/, 'ws') + '/ws?c=' + encodeURIComponent(name); this.cbs = []; this.wait = []; this.try = 0; this.end = false; }
    on(type, o, cb) { this.cbs.push([o.event, cb]); return this; }
    subscribe(cb) { this.st = cb || (() => {}); this.wake = () => { if (document.visibilityState === 'visible') this.check(); }; addEventListener('online', this.wake); document.addEventListener('visibilitychange', this.wake); this.open(); return this; }
    open() {
      if (this.end) return; clearTimeout(this.re);
      let ws; try { ws = new WebSocket(this.url); } catch { return this.lost(null); } this.ws = ws;
      const slow = setTimeout(() => { if (ws.readyState === 0) this.lost(ws); }, 10000);
      ws.onopen = () => { clearTimeout(slow); if (this.ws !== ws) return ws.close(); this.try = 0; this.beat = setInterval(() => this.ping(), 20000);
        const t = Date.now(), w = this.wait; this.wait = []; this.st('SUBSCRIBED'); w.forEach(([at, s]) => { if (t - at < 8000) ws.send(s); }); };
      ws.onmessage = e => { if (this.ws !== ws) return; clearTimeout(this.pong); this.pong = 0; if (e.data === 'o') return;
        let m; try { m = JSON.parse(e.data); } catch { return; } if (m && typeof m === 'object') this.cbs.forEach(([ev, cb]) => { if (ev === m.event) cb({ event: ev, payload: m.payload }); }); };
      ws.onclose = ws.onerror = () => { clearTimeout(slow); this.lost(ws); };
    }
    // Antwortet der Server 8 Sekunden nicht, ist die Verbindung tot, auch wenn der Browser das nicht merkt
    ping() { const ws = this.ws; if (!ws || ws.readyState !== 1 || this.pong) return; try { ws.send('p'); } catch {} this.pong = setTimeout(() => this.lost(ws), 8000); }
    check() { if (this.end) return; if (this.ws && this.ws.readyState === 1) this.ping(); else if (!this.ws) { this.try = 0; this.open(); } }
    lost(ws) {
      if (this.end || (ws && this.ws !== ws)) return; this.ws = null; clearInterval(this.beat); clearTimeout(this.pong); this.pong = 0; try { ws && ws.close(); } catch {}
      clearTimeout(this.re); this.re = setTimeout(() => this.open(), Math.min(15000, 600 * 2 ** this.try++) * (.6 + Math.random() * .8)); this.st('CHANNEL_ERROR');
    }
    async send(m) { const s = JSON.stringify({ event: m.event, payload: m.payload }); if (this.ws && this.ws.readyState === 1) this.ws.send(s); else { this.wait.push([Date.now(), s]); if (this.wait.length > 40) this.wait.shift(); } return 'ok'; }
    close() { this.end = true; clearInterval(this.beat); clearTimeout(this.pong); clearTimeout(this.re); removeEventListener('online', this.wake); document.removeEventListener('visibilitychange', this.wake); const ws = this.ws; this.ws = null; try { ws && ws.close(); } catch {} }
  }
  window.kanal = { createClient: url => ({ channel: n => new Chan(url, n), removeChannel: c => c.close() }) };
})();
