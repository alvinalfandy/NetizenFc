import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import type { ClientMessage, ServerMessage } from '@nfc/shared';
import { WebSocket, WebSocketServer } from 'ws';
import type { ClientPerf } from '../metrics.ts';

/** Klien yang lambat membaca akan dilewati framenya, bukan ditumpuk di memori server. */
const MAX_BACKLOG = 1_500_000;

export class Hubs {
  private readonly broadcast = new Set<WebSocket>();
  private readonly admin = new Set<WebSocket>();
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 16_384, perMessageDeflate: false });
  private seq = 0;
  private readonly beat: NodeJS.Timeout;
  onHello: (() => ServerMessage) | null = null;
  onHelloFrame: (() => Uint8Array | null) | null = null;
  onAdminHello: (() => unknown) | null = null;
  onPerf: ((id: string, p: ClientPerf) => void) | null = null;

  constructor(server: Server, private readonly allow: (req: IncomingMessage) => boolean) {
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      if ((path !== '/ws/broadcast' && path !== '/ws/admin') || !this.allow(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.accept(ws, path === '/ws/admin'));
    });
    this.beat = setInterval(() => {
      for (const set of [this.broadcast, this.admin]) {
        for (const ws of set) {
          const w = ws as WebSocket & { alive?: boolean };
          if (w.alive === false) {
            ws.terminate();
            continue;
          }
          w.alive = false;
          ws.ping();
        }
      }
    }, 20_000);
    this.beat.unref();
  }

  private accept(ws: WebSocket, admin: boolean): void {
    const set = admin ? this.admin : this.broadcast;
    const id = `c${++this.seq}`;
    const w = ws as WebSocket & { alive?: boolean };
    w.alive = true;
    ws.on('pong', () => { w.alive = true; });
    ws.on('close', () => set.delete(ws));
    ws.on('error', () => set.delete(ws));
    ws.on('message', (data, bin) => {
      if (bin || admin) return;
      try {
        const m = JSON.parse(String(data)) as ClientMessage;
        if (m.t === 'perf' && Number.isFinite(m.fps)) {
          this.onPerf?.(id, { at: Date.now(), fps: m.fps, frameMs: m.frameMs, p95Ms: m.p95Ms, quality: String(m.quality).slice(0, 20), renderer: String(m.renderer).slice(0, 160), heapMb: m.heapMb, width: m.width, height: m.height });
        }
      } catch {
        // Pesan rusak dari klien diabaikan.
      }
    });
    const hello = admin ? this.onAdminHello?.() : this.onHello?.();
    if (hello) ws.send(JSON.stringify(hello));
    const frame = admin ? null : this.onHelloFrame?.();
    if (frame) ws.send(frame);
    set.add(ws);
  }

  get clients(): number {
    return this.broadcast.size;
  }

  send(msg: ServerMessage): void {
    if (this.broadcast.size === 0) return;
    const s = JSON.stringify(msg);
    for (const ws of this.broadcast) if (ws.readyState === WebSocket.OPEN) ws.send(s);
  }

  binary(buf: Uint8Array): void {
    if (this.broadcast.size === 0) return;
    // Salin sekali: buffer sumber dipakai ulang pada ketukan berikutnya.
    const copy = Buffer.from(buf);
    for (const ws of this.broadcast) if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BACKLOG) ws.send(copy);
  }

  sendAdmin(msg: unknown): void {
    if (this.admin.size === 0) return;
    const s = JSON.stringify(msg);
    for (const ws of this.admin) if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BACKLOG) ws.send(s);
  }

  close(): void {
    clearInterval(this.beat);
    for (const set of [this.broadcast, this.admin]) for (const ws of set) ws.close(1001, 'Server berhenti');
    this.wss.close();
  }
}
