import { DurableObject } from 'cloudflare:workers';
// Ein Raum: jede Nachricht geht an alle anderen im Raum. Nichts wird gespeichert. Schläft von selbst, ohne die Verbindungen zu trennen.
export class Raum extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.n = new Map(); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'o')); }
  async fetch() {
    if (this.ctx.getWebSockets().length >= 300) return new Response('', { status: 429 });
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    return new Response(null, { status: 101, webSocket: a });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 250000) return ws.close(1009, 'size');
    const now = Date.now(); let c = this.n.get(ws); if (!c || now - c.t > 10000) this.n.set(ws, c = { t: now, n: 0 });
    if (++c.n > 600) return ws.close(1008, 'flood');   // Störer verbrauchen sonst das Tageslimit
    for (const s of this.ctx.getWebSockets()) if (s !== ws) try { s.send(msg); } catch {}
  }
  webSocketClose(ws) { this.n.delete(ws); try { ws.close(); } catch {} }
  webSocketError(ws) { this.n.delete(ws); }
}
