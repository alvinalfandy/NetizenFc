import { angleDiff, createFrame, decodeFrame, FRAME_BYTES, type FrameData, FRAME_ENTITIES } from '@nfc/shared';
import type { FrameView } from '../render/view.ts';

export function createView(): FrameView {
  return {
    tick: 0, phase: 0, half: 1, clock: 0, ball: { x: 0, y: 0, z: 0.11, vx: 0, vy: 0, vz: 0 }, owner: -1,
    entities: Array.from({ length: FRAME_ENTITIES }, () => ({ x: 0, y: 0, z: 0, facing: 0, speed: 0, anim: 0, animTime: 0, flags: 0 })),
  };
}

const TICK = 1 / 30;

/** Interpolasi dua frame server ke satu tampilan halus. `t` 0..1 di antara a dan b. */
export function blend(a: FrameData, b: FrameData, t: number, out: FrameView): FrameView {
  const jump = Math.abs(b.ball.x - a.ball.x) > 6 || Math.abs(b.ball.y - a.ball.y) > 6;
  const u = jump ? 1 : t;
  out.tick = a.tick + (b.tick - a.tick) * t;
  out.phase = t < 0.5 ? a.phase : b.phase;
  out.half = b.half;
  out.clock = a.clock + (b.clock - a.clock) * (b.clock >= a.clock ? t : 1);
  out.owner = t < 0.5 ? a.owner : b.owner;
  const span = Math.max(1, b.tick - a.tick) * TICK;
  out.ball.x = a.ball.x + (b.ball.x - a.ball.x) * u;
  out.ball.y = a.ball.y + (b.ball.y - a.ball.y) * u;
  out.ball.z = a.ball.z + (b.ball.z - a.ball.z) * u;
  out.ball.vx = jump ? 0 : (b.ball.x - a.ball.x) / span;
  out.ball.vy = jump ? 0 : (b.ball.y - a.ball.y) / span;
  out.ball.vz = jump ? 0 : (b.ball.z - a.ball.z) / span;
  for (let i = 0; i < FRAME_ENTITIES; i++) {
    const p = a.entities[i]!;
    const q = b.entities[i]!;
    const o = out.entities[i]!;
    // Lompatan besar hanya terjadi saat pergantian babak; langsung pindah, jangan meluncur.
    const k = Math.abs(q.x - p.x) > 2.5 || Math.abs(q.y - p.y) > 2.5 ? 1 : t;
    o.x = p.x + (q.x - p.x) * k;
    o.y = p.y + (q.y - p.y) * k;
    o.z = p.z + (q.z - p.z) * k;
    o.facing = p.facing + angleDiff(q.facing, p.facing) * k;
    o.speed = p.speed + (q.speed - p.speed) * k;
    const n = t < 0.5 ? p : q;
    o.anim = n.anim;
    o.flags = n.flags;
    // Waktu animasi kontinu, tidak meloncat per tick.
    o.animTime = (n.animT + (t < 0.5 ? t : t - 1) * (b.tick - a.tick)) * TICK;
    if (o.animTime < 0) o.animTime = 0;
  }
  return out;
}

const CAP = 64;

/**
 * Penyangga jitter: frame datang sekitar 35 kali per detik, layar menggambar 30-60 kali per detik.
 * Jam putar mengikuti frame terbaru dengan sedikit jeda sehingga gerak tetap mulus saat jaringan bergoyang.
 */
export class FrameBuffer {
  private readonly ring: FrameData[] = Array.from({ length: CAP }, () => createFrame());
  private head = 0;
  private count = 0;
  private play = 0;
  latest = 0;

  push(buf: Uint8Array, offset: number): FrameData {
    const f = this.ring[this.head]!;
    decodeFrame(buf, f, offset);
    if (this.count > 0 && f.tick <= this.latest) this.clear();
    const g = this.ring[this.head]!;
    if (g !== f) decodeFrame(buf, g, offset);
    this.head = (this.head + 1) % CAP;
    this.count = Math.min(CAP, this.count + 1);
    this.latest = g.tick;
    return g;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.play = 0;
    this.latest = 0;
  }

  private at(i: number): FrameData {
    return this.ring[(this.head - this.count + i + CAP * 2) % CAP]!;
  }

  get ready(): boolean {
    return this.count > 1;
  }

  sample(dt: number, rate: number, out: FrameView): boolean {
    if (this.count === 0) return false;
    if (this.count === 1) {
      blend(this.at(0), this.at(0), 0, out);
      return true;
    }
    const delay = Math.max(3, Math.min(9, 3.2 * Math.max(1, rate)));
    const goal = this.latest - delay;
    if (this.play === 0 || Math.abs(goal - this.play) > 40) this.play = goal;
    this.play += dt * 30 * rate;
    this.play += (goal - this.play) * Math.min(1, dt * 1.8);
    const oldest = this.at(0).tick;
    this.play = Math.max(oldest, Math.min(this.latest, this.play));
    let i = this.count - 2;
    while (i > 0 && this.at(i).tick > this.play) i--;
    const a = this.at(i);
    const b = this.at(i + 1);
    const span = b.tick - a.tick;
    blend(a, b, span > 0 ? Math.max(0, Math.min(1, (this.play - a.tick) / span)) : 1, out);
    return true;
  }
}

/** Klip replay: frame yang benar-benar disiarkan, diputar ulang dengan gerak lambat di sekitar gol. */
export class ReplayClip {
  readonly frames: FrameData[] = [];

  constructor(buf: Uint8Array, offset: number, private readonly goalTick: number, readonly ms: number) {
    const n = Math.floor((buf.length - offset) / FRAME_BYTES);
    for (let i = 0; i < n; i++) this.frames.push(decodeFrame(buf, createFrame(), offset + i * FRAME_BYTES));
  }

  /** Petakan waktu nyata ke posisi klip: cepat di awal, melambat menjelang bola melewati garis. */
  sample(elapsed: number, out: FrameView): void {
    const n = this.frames.length;
    if (n < 2) return;
    const first = this.frames[0]!.tick;
    const last = this.frames[n - 1]!.tick;
    const goal = Math.max(first + 1, Math.min(last - 1, this.goalTick));
    const slowFrom = goal - 26;
    // Bagian cepat 1,15x, bagian lambat mengisi sisa durasi.
    const fast = ((slowFrom - first) / 30 / 1.15) * 1000;
    const t = Math.min(this.ms, elapsed);
    const tick = t < fast ? first + (t / fast) * (slowFrom - first) : slowFrom + ((t - fast) / Math.max(1, this.ms - fast)) * (last - slowFrom);
    let i = Math.min(n - 2, Math.max(0, Math.floor(tick - first)));
    while (i > 0 && this.frames[i]!.tick > tick) i--;
    const a = this.frames[i]!;
    const b = this.frames[i + 1]!;
    blend(a, b, Math.max(0, Math.min(1, (tick - a.tick) / Math.max(1, b.tick - a.tick))), out);
  }
}
