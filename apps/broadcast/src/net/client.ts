import { BIN_FRAME, BIN_REPLAY, type ClientMessage, type ServerMessage } from '@nfc/shared';

export interface ClientHandlers {
  message(m: ServerMessage): void;
  frame(buf: Uint8Array): void;
  replay(id: number, buf: Uint8Array): void;
  status(online: boolean): void;
}

/** Koneksi ke server siaran. Putus kapan pun boleh: state penuh dikirim ulang saat tersambung lagi. */
export class BroadcastClient {
  private ws: WebSocket | null = null;
  private wait = 400;
  private closed = false;

  constructor(private readonly h: ClientHandlers) {}

  connect(): void {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/broadcast`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.wait = 400;
      this.h.status(true);
    };
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        this.h.message(JSON.parse(e.data) as ServerMessage);
        return;
      }
      const b = new Uint8Array(e.data as ArrayBuffer);
      if (b[0] === BIN_FRAME) this.h.frame(b);
      else if (b[0] === BIN_REPLAY) this.h.replay(new DataView(b.buffer).getUint32(1, true), b);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.h.status(false);
      if (this.closed) return;
      setTimeout(() => this.connect(), this.wait);
      this.wait = Math.min(5000, this.wait * 1.7);
    };
  }

  send(m: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }
}
