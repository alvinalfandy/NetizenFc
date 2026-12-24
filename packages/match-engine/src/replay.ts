import { FRAME_BYTES } from '@nfc/shared';

/**
 * Ring buffer frame biner. Memori tetap (sekitar 125 KB untuk 15 detik), isinya
 * frame yang sudah disiarkan, jadi replay tidak menyentuh state simulasi.
 */
export class ReplayBuffer {
  private readonly buf: Uint8Array;
  private readonly ticks: Uint32Array;
  private head = 0;
  private count = 0;

  constructor(readonly capacity: number) {
    this.buf = new Uint8Array(capacity * FRAME_BYTES);
    this.ticks = new Uint32Array(capacity);
  }

  push(tick: number, frame: Uint8Array): void {
    this.buf.set(frame, this.head * FRAME_BYTES);
    this.ticks[this.head] = tick;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  get length(): number {
    return this.count;
  }

  get oldestTick(): number {
    if (this.count === 0) return -1;
    return this.ticks[(this.head - this.count + this.capacity) % this.capacity]!;
  }

  /** Salin frame pada rentang tick [from, to] menjadi satu blok biner berurutan. */
  slice(from: number, to: number): Uint8Array {
    const idx: number[] = [];
    for (let i = 0; i < this.count; i++) {
      const k = (this.head - this.count + i + this.capacity) % this.capacity;
      const t = this.ticks[k]!;
      if (t >= from && t <= to) idx.push(k);
    }
    const out = new Uint8Array(idx.length * FRAME_BYTES);
    idx.forEach((k, i) => out.set(this.buf.subarray(k * FRAME_BYTES, (k + 1) * FRAME_BYTES), i * FRAME_BYTES));
    return out;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }
}
