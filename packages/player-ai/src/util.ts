import { clamp, clamp01, PITCH } from '@nfc/shared';
import type { SimPlayer, World } from './types.ts';

/** Perkiraan waktu (detik) pemain mencapai titik, memperhitungkan arah lari saat ini. */
export function timeTo(p: SimPlayer, x: number, y: number, reach = 0): number {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d <= reach) return 0;
  const along = d > 0.01 ? (p.vx * dx + p.vy * dy) / d : 0;
  const v = p.vmax * (0.82 + 0.18 * p.stamina);
  // Rugi waktu akselerasi: penuh saat diam atau berlawanan arah, nol saat sudah sprint ke sana.
  const lag = ((v - along) * (v - along)) / (2 * p.accel * 1.35 * v);
  return (d - reach) / v + lag;
}

/**
 * Peluang gol heuristik (xG) dari titik di ruang tim, tanpa memperhitungkan pemain lain.
 * Koefisien dicocokkan dengan ribuan tembakan hasil simulasi engine (scripts/xg-fit.ts).
 */
export function baseXg(x: number, y: number, header = false): number {
  const dx = Math.max(0.4, PITCH.HALF_L - x);
  const ay = Math.abs(y);
  const d = Math.sqrt(dx * dx + ay * ay);
  const open = goalAngle(dx, y);
  const best = 2 * Math.atan(PITCH.GOAL_HALF_W / d);
  const angleF = Math.pow(clamp01(open / best), 0.75);
  const logit = 2.2 - 0.17 * d;
  const p = 1 / (1 + Math.exp(-logit));
  return clamp(p * angleF * (header ? 0.58 : 1), 0.004, 0.9);
}

/** Sudut bukaan gawang dari sebuah titik (radian). */
export function goalAngle(dx: number, y: number): number {
  const a1 = Math.atan2(PITCH.GOAL_HALF_W - y, dx);
  const a2 = Math.atan2(-PITCH.GOAL_HALF_W - y, dx);
  return a1 - a2;
}

/**
 * Nilai penguasaan bola di sebuah titik (ruang tim): perkiraan peluang serangan
 * berujung gol dari sana. Dasar semua perbandingan keputusan. Bentuknya dicocokkan
 * dengan xG empiris per zona hasil simulasi engine ini sendiri.
 */
export function pitchValue(x: number, y: number): number {
  const dx = PITCH.HALF_L - x;
  const ay = Math.abs(y);
  const prog = smooth(-38, 34, x);
  const box = Math.exp(-(dx * dx + 1.7 * ay * ay) / 260);
  const wide = smooth(18, 36, x) * smooth(14, 24, ay) * 0.012;
  return 0.004 + 0.018 * prog * prog + 0.42 * box + wide;
}

function smooth(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Jarak lawan terdekat ke titik, dalam meter (dibatasi 30). */
export function nearestOpponent(w: World, side: number, x: number, y: number): number {
  let best = 900;
  const ps = w.players;
  for (let i = 0; i < ps.length; i++) {
    const o = ps[i]!;
    if (o.side === side || !o.active) continue;
    const dx = o.x - x;
    const dy = o.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** Tekanan 0..1 yang dirasakan pemain dari lawan di sekitarnya, lebih berat bila lawan ada di depannya. */
export function pressureOn(w: World, p: SimPlayer): number {
  let pr = 0;
  const fx = Math.cos(p.facing);
  const fy = Math.sin(p.facing);
  const ps = w.players;
  for (let i = 0; i < ps.length; i++) {
    const o = ps[i]!;
    if (o.side === p.side || !o.active || o.busyUntil > w.time + 0.2) continue;
    const dx = o.x - p.x;
    const dy = o.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 5) continue;
    const front = d > 0.1 ? (dx * fx + dy * fy) / d : 1;
    pr += (1 - d / 5) * (0.75 + 0.35 * front);
  }
  return clamp01(pr);
}

export function setTarget(p: SimPlayer, x: number, y: number, pace: number): void {
  const mx = PITCH.HALF_L + PITCH.RUNOFF_X - 0.8;
  const my = PITCH.HALF_W + PITCH.RUNOFF_Y - 0.6;
  p.tx = clamp(x, -mx, mx);
  p.ty = clamp(y, -my, my);
  p.pace = pace;
}

export function setJob(w: World, p: SimPlayer, job: SimPlayer['job']): void {
  if (p.job !== job) {
    p.job = job;
    p.jobSince = w.time;
  }
}
