import { BALL_R } from '@nfc/shared';
import { PHYS, type BallState, createBall, integrate } from './ball.ts';

const { ROLL_A: A, ROLL_B: B } = PHYS;

/** Kecepatan awal agar bola bergulir sejauh d dan masih melaju vEnd saat tiba. */
export function groundLaunchSpeed(d: number, vEnd: number): number {
  let v = Math.sqrt(vEnd * vEnd + 2 * A * d) + B * d * 0.7;
  for (let i = 0; i < 5; i++) {
    const f = (v - vEnd) / B - (A / (B * B)) * Math.log((A + B * v) / (A + B * vEnd)) - d;
    v -= (f * (A + B * v)) / Math.max(0.5, v);
    if (v < vEnd) v = vEnd + 0.01;
  }
  return v;
}

/** Jarak gulir setelah t detik dengan kecepatan awal v0. */
export function groundDistance(v0: number, t: number): number {
  const stop = Math.log(1 + (B * v0) / A) / B;
  const tt = t > stop ? stop : t;
  return ((v0 + A / B) / B) * (1 - Math.exp(-B * tt)) - (A / B) * tt;
}

/** Waktu untuk melambat dari v0 ke v. */
export function groundTime(v0: number, v: number): number {
  return Math.log((A + B * v0) / (A + B * v)) / B;
}

/** Kecepatan setelah menempuh jarak d di tanah (0 bila berhenti lebih dulu). */
export function groundSpeedAt(v0: number, d: number): number {
  let lo = 0;
  let hi = v0;
  const total = v0 / B - (A / (B * B)) * Math.log(1 + (B * v0) / A);
  if (d >= total) return 0;
  for (let i = 0; i < 14; i++) {
    const m = (lo + hi) / 2;
    const x = (v0 - m) / B - (A / (B * B)) * Math.log((A + B * v0) / (A + B * m));
    if (x > d) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

// ---------------------------------------------------------------------------
// Umpan lambung: tabel hasil simulasi, dibangun sekali saat modul dimuat.
// ---------------------------------------------------------------------------

export const LOFT_ANGLES = [16, 24, 32, 42, 52] as const;
const V_MIN = 6;
const V_MAX = 36;
const HEIGHTS = [BALL_R + 0.02, 1.0, 1.95] as const;

interface LoftEntry {
  dist: number;
  time: number;
  speed: number;
}

/** [sudut][tinggi][kecepatan] */
const LOFT: LoftEntry[][][] = buildLoftTable();

function buildLoftTable(): LoftEntry[][][] {
  const b = createBall();
  return LOFT_ANGLES.map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return HEIGHTS.map((h) => {
      const rows: LoftEntry[] = [];
      for (let v = V_MIN; v <= V_MAX; v++) {
        b.x = 0;
        b.y = 0;
        b.z = BALL_R;
        b.vx = v * Math.cos(rad);
        b.vy = 0;
        b.vz = v * Math.sin(rad);
        b.curl = 0;
        b.top = 0;
        let t = 0;
        let apex = 0;
        while (t < 6) {
          const falling = b.vz < 0;
          integrate(b, 1 / 120);
          t += 1 / 120;
          apex = Math.max(apex, b.z);
          if (b.vz < 0 && b.z <= h) break;
          // Pantulan terjadi di dalam integrate(): vz berbalik positif berarti bola sudah mendarat.
          if (falling && b.vz >= 0) break;
        }
        rows.push({ dist: apex >= h ? b.x : 0, time: t, speed: Math.sqrt(b.vx * b.vx + b.vz * b.vz) });
      }
      return rows;
    });
  });
}

export interface LoftSolution {
  speed: number;
  time: number;
  arriveSpeed: number;
  angle: number;
}

/** Cari kecepatan untuk umpan lambung sejauh d yang turun ke ketinggian tertentu. */
export function solveLoft(d: number, angleIdx: number, heightIdx: 0 | 1 | 2 = 0): LoftSolution {
  const rows = LOFT[angleIdx]![heightIdx]!;
  const angle = (LOFT_ANGLES[angleIdx]! * Math.PI) / 180;
  for (let i = 1; i < rows.length; i++) {
    const r1 = rows[i]!;
    if (r1.dist >= d) {
      const r0 = rows[i - 1]!;
      const span = r1.dist - r0.dist;
      const f = span > 1e-6 ? (d - r0.dist) / span : 1;
      const ff = f < 0 ? 0 : f;
      return {
        speed: V_MIN + i - 1 + ff,
        time: r0.dist > 0 ? r0.time + (r1.time - r0.time) * ff : r1.time,
        arriveSpeed: r1.speed,
        angle,
      };
    }
  }
  const last = rows[rows.length - 1]!;
  return { speed: V_MAX, time: last.time, arriveSpeed: last.speed, angle };
}

/** Jarak maksimum yang bisa dicapai pada kecepatan tertentu. */
export function loftRange(speed: number, angleIdx: number): number {
  const rows = LOFT[angleIdx]![0]!;
  const i = Math.min(rows.length - 1, Math.max(0, Math.round(speed) - V_MIN));
  return rows[i]!.dist;
}

const probe = createBall();

export interface ShotVector {
  vx: number;
  vy: number;
  vz: number;
  time: number;
}

/**
 * Vektor awal agar bola melewati titik (tx,ty,tz) dengan kecepatan awal `speed`.
 * Diselesaikan dengan menembakkan bola percobaan memakai integrator yang sama dengan simulasi.
 */
export function solveShot(
  from: { x: number; y: number; z: number },
  tx: number,
  ty: number,
  tz: number,
  speed: number,
  curl = 0,
): ShotVector {
  const dx = tx - from.x;
  const dy = ty - from.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
  let aimZ = tz;
  let lateral = 0;
  const ux = dx / d;
  const uy = dy / d;
  let out: ShotVector = { vx: ux * speed, vy: uy * speed, vz: 0, time: d / speed };
  for (let iter = 0; iter < 5; iter++) {
    const gx = dx - uy * lateral;
    const gy = dy + ux * lateral;
    const gz = aimZ - from.z;
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 0.01;
    out = { vx: (gx / gl) * speed, vy: (gy / gl) * speed, vz: (gz / gl) * speed, time: 0 };
    probe.x = from.x;
    probe.y = from.y;
    probe.z = Math.max(BALL_R, from.z);
    probe.vx = out.vx;
    probe.vy = out.vy;
    probe.vz = out.vz;
    probe.curl = curl;
    probe.top = 0;
    let t = 0;
    let along = 0;
    let prevAlong = 0;
    let pLat = 0;
    let pz = probe.z;
    let lat = 0;
    while (t < 4) {
      prevAlong = along;
      pLat = lat;
      pz = probe.z;
      integrate(probe, 1 / 90);
      t += 1 / 90;
      const rx = probe.x - from.x;
      const ry = probe.y - from.y;
      along = rx * ux + ry * uy;
      lat = -rx * uy + ry * ux;
      if (along >= d) break;
      if (along - prevAlong < 0.002) break;
    }
    const f = along > prevAlong ? Math.min(1, (d - prevAlong) / (along - prevAlong)) : 1;
    const hitLat = pLat + (lat - pLat) * f;
    const hitZ = pz + (probe.z - pz) * f;
    out.time = t;
    lateral -= hitLat;
    aimZ += (tz - hitZ) * 0.95;
    if (Math.abs(hitLat) < 0.03 && Math.abs(hitZ - tz) < 0.04) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Prediksi lintasan untuk AI
// ---------------------------------------------------------------------------

export const TRAJ_DT = 0.1;
export const TRAJ_N = 48;

/** Lintasan bola lepas, dicuplik tiap 0,1 detik. Dihitung ulang hanya saat bola disentuh. */
export class Trajectory {
  readonly x = new Float64Array(TRAJ_N);
  readonly y = new Float64Array(TRAJ_N);
  readonly z = new Float64Array(TRAJ_N);
  readonly v = new Float64Array(TRAJ_N);
  /** Waktu simulasi (detik) saat prediksi dibuat. */
  t0 = 0;
  private readonly tmp = createBall();

  compute(b: BallState, now: number): void {
    const t = this.tmp;
    t.x = b.x;
    t.y = b.y;
    t.z = b.z;
    t.vx = b.vx;
    t.vy = b.vy;
    t.vz = b.vz;
    t.curl = b.curl;
    t.top = b.top;
    this.t0 = now;
    for (let i = 0; i < TRAJ_N; i++) {
      this.x[i] = t.x;
      this.y[i] = t.y;
      this.z[i] = t.z;
      this.v[i] = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
      for (let k = 0; k < 6; k++) integrate(t, TRAJ_DT / 6);
    }
  }

  indexAt(now: number): number {
    const i = Math.floor((now - this.t0) / TRAJ_DT);
    return i < 0 ? 0 : i >= TRAJ_N ? TRAJ_N - 1 : i;
  }
}
