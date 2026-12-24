import { BALL_R, PITCH } from '@nfc/shared';

/** Parameter fisika bola. Dipilih agar umpan datar 15 m/s berhenti di sekitar 35 m, seperti rumput sungguhan. */
export const PHYS = {
  G: 9.81,
  /** Drag udara kuadratik (1/m). */
  AIR_K: 0.0125,
  /** Perlambatan gulir: a = ROLL_A + ROLL_B * v. */
  ROLL_A: 1.15,
  ROLL_B: 0.24,
  RESTITUTION: 0.57,
  /** Koefisien gesek saat memantul dan batas kehilangan laju per pantulan. */
  BOUNCE_MU: 0.42,
  MAX_BOUNCE_LOSS: 0.4,
  /** Kecepatan vertikal minimum agar bola masih memantul. */
  MIN_BOUNCE: 0.9,
  POST_RESTITUTION: 0.62,
  SUBSTEP: 1 / 120,
} as const;

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Putaran samping: percepatan lateral = curl * v (1/s). Positif = berbelok ke kiri arah gerak. */
  curl: number;
  /** Topspin (+) menurunkan bola, backspin (-) mengangkat. */
  top: number;
  /** Bola sudah berada di dalam gawang (setelah gol sah). */
  inNet: boolean;
}

export function createBall(): BallState {
  return { x: 0, y: 0, z: BALL_R, vx: 0, vy: 0, vz: 0, curl: 0, top: 0, inNet: false };
}

export function copyBall(from: BallState, to: BallState): BallState {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  to.vx = from.vx;
  to.vy = from.vy;
  to.vz = from.vz;
  to.curl = from.curl;
  to.top = from.top;
  to.inNet = from.inNet;
  return to;
}

export function speedOf(b: BallState): number {
  return Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
}

/** Integrasi satu substep tanpa tabrakan gawang: udara, pantulan tanah, gulir. */
export function integrate(b: BallState, dt: number): void {
  const airborne = b.z > BALL_R + 0.004 || b.vz > 0.05;
  if (airborne) {
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    const k = PHYS.AIR_K * sp;
    const vh = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const ax = -k * b.vx - b.curl * b.vy;
    const ay = -k * b.vy + b.curl * b.vx;
    const az = -PHYS.G - k * b.vz - b.top * vh;
    b.vx += ax * dt;
    b.vy += ay * dt;
    b.vz += az * dt;
  } else {
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const dec = (PHYS.ROLL_A + PHYS.ROLL_B * sp) * dt;
    if (sp <= dec || sp < 0.03) {
      b.vx = 0;
      b.vy = 0;
    } else {
      const f = 1 - dec / sp;
      const cx = -b.curl * 0.3 * b.vy * dt;
      const cy = b.curl * 0.3 * b.vx * dt;
      b.vx = b.vx * f + cx;
      b.vy = b.vy * f + cy;
    }
    b.vz = 0;
    b.z = BALL_R;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.z < BALL_R) {
    b.z = BALL_R;
    if (b.vz < 0) {
      const impact = -b.vz;
      if (impact > PHYS.MIN_BOUNCE) {
        b.vz = impact * PHYS.RESTITUTION;
        // Gesekan rumput saat memantul: pendaratan curam menghabiskan lebih banyak laju mendatar.
        const vh = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        const loss = vh > 0.1 ? Math.min(PHYS.MAX_BOUNCE_LOSS, (PHYS.BOUNCE_MU * (1 + PHYS.RESTITUTION) * impact) / vh) : 0;
        b.vx *= 1 - loss;
        b.vy *= 1 - loss;
        b.curl *= 0.6;
        b.top *= 0.4;
      } else {
        b.vz = 0;
      }
    }
  }
  b.curl *= 1 - 0.3 * dt;
}

export interface FrameHit {
  /** Bola membentur tiang atau mistar pada langkah ini. */
  post: 'post' | 'bar' | null;
  /** -1/+1 bila seluruh bola baru saja melewati garis gawang sisi itu, 0 bila tidak. */
  goal: -1 | 0 | 1;
  net: boolean;
  /** Titik saat bola melewati bidang gawang. */
  crossY: number;
  crossZ: number;
}

const HIT: FrameHit = { post: null, goal: 0, net: false, crossY: 0, crossZ: 0 };
const POST_Y = PITCH.GOAL_HALF_W + PITCH.POST_R;
const BAR_Z = PITCH.GOAL_H + PITCH.POST_R;
const CONTACT_R = BALL_R + PITCH.POST_R;

/**
 * Satu substep lengkap dengan deteksi kontinu terhadap tiang, mistar, jaring, dan bidang gawang.
 * Objek hasil dipakai ulang; salin bila perlu disimpan.
 */
export function stepBall(b: BallState, dt: number): FrameHit {
  const px = b.x;
  const py = b.y;
  const pz = b.z;
  HIT.post = null;
  HIT.goal = 0;
  HIT.net = false;
  integrate(b, dt);

  const ax = Math.abs(b.x);
  if (ax < PITCH.HALF_L - 1.2 && Math.abs(px) < PITCH.HALF_L - 1.2) return HIT;

  const side: 1 | -1 = b.x > 0 ? 1 : -1;
  const gx = PITCH.HALF_L * side;

  if (!b.inNet) {
    // Tiang: lingkaran bergerak melawan titik di bidang XY.
    if (pz < BAR_Z + CONTACT_R) {
      for (let s = -1; s <= 1; s += 2) {
        const t = sweepCircle(px, py, b.x, b.y, gx, POST_Y * s, CONTACT_R);
        if (t >= 0) {
          const z = pz + (b.z - pz) * t;
          if (z <= BAR_Z) {
            reflect2(b, px, py, t, gx, POST_Y * s, false, pz);
            HIT.post = 'post';
            return HIT;
          }
        }
      }
      // Mistar: bidang XZ.
      if (Math.max(pz, b.z) > PITCH.GOAL_H - 0.4) {
        const t = sweepCircle(px, pz, b.x, b.z, gx, BAR_Z, CONTACT_R);
        if (t >= 0) {
          const y = py + (b.y - py) * t;
          if (Math.abs(y) <= POST_Y) {
            reflect2(b, px, pz, t, gx, BAR_Z, true, py);
            HIT.post = 'bar';
            return HIT;
          }
        }
      }
    }
    // Garis gawang: seluruh bola harus lewat, jadi bidangnya digeser sejauh radius bola.
    const plane = PITCH.HALF_L + BALL_R;
    const pax = px * side;
    const cax = b.x * side;
    if (pax <= plane && cax > plane) {
      const t = (plane - pax) / (cax - pax);
      const y = py + (b.y - py) * t;
      const z = pz + (b.z - pz) * t;
      if (Math.abs(y) < PITCH.GOAL_HALF_W && z < PITCH.GOAL_H) {
        b.inNet = true;
        HIT.goal = side;
        HIT.crossY = y;
        HIT.crossZ = z;
      }
    }
  }

  if (b.inNet) {
    if (constrainInsideNet(b, side)) HIT.net = true;
  } else if (hitsNetOutside(b, side)) {
    // Jaring samping, belakang, atau atap dari luar: bola tertahan.
    b.x = px;
    b.y = py;
    b.z = pz;
    b.vx *= -0.18;
    b.vy *= -0.18;
    b.vz *= 0.2;
    HIT.net = true;
  }
  return HIT;
}

/** Kedalaman jaring pada ketinggian z: miring ke atas. */
export function netDepth(z: number): number {
  const t = Math.min(1, Math.max(0, z / PITCH.GOAL_H));
  return PITCH.GOAL_DEPTH * (1 - 0.5 * t);
}

function constrainInsideNet(b: BallState, side: 1 | -1): boolean {
  let hit = false;
  const maxX = PITCH.HALF_L + netDepth(b.z) - BALL_R;
  if (b.x * side > maxX) {
    b.x = maxX * side;
    b.vx *= -0.1;
    b.vy *= 0.35;
    b.vz *= 0.35;
    hit = true;
  }
  // Bola yang sudah gol tidak keluar lagi lewat mulut gawang.
  if (b.x * side < PITCH.HALF_L + BALL_R && b.vx * side < 0) b.vx = 0;
  const maxY = PITCH.GOAL_HALF_W - BALL_R;
  if (Math.abs(b.y) > maxY) {
    b.y = maxY * Math.sign(b.y);
    b.vy *= -0.12;
    b.vx *= 0.4;
    hit = true;
  }
  if (b.z > PITCH.GOAL_H - BALL_R) {
    b.z = PITCH.GOAL_H - BALL_R;
    if (b.vz > 0) b.vz *= -0.1;
    b.vx *= 0.5;
    hit = true;
  }
  return hit;
}

function hitsNetOutside(b: BallState, side: 1 | -1): boolean {
  const x = b.x * side - PITCH.HALF_L;
  // Bola yang masih melintasi garis lewat mulut gawang belum dianggap menyentuh jaring.
  if (x < BALL_R + 0.02 || x > netDepth(b.z) + BALL_R) return false;
  return Math.abs(b.y) < POST_Y + BALL_R && b.z < BAR_Z + BALL_R;
}

/** Waktu tumbukan lingkaran bergerak (radius r) dengan titik, atau -1. */
function sweepCircle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const fx = ax - cx;
  const fy = ay - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return fx * dx + fy * dy < 0 ? 0 : -1;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return -1;
  const bb = fx * dx + fy * dy;
  if (bb >= 0) return -1;
  const disc = bb * bb - a * c;
  if (disc < 0) return -1;
  const t = (-bb - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}

/** Pantulkan bola dari silinder (tiang di XY, mistar di XZ). */
function reflect2(b: BallState, pa: number, pb: number, t: number, cx: number, cq: number, bar: boolean, pOther: number): void {
  const curB = bar ? b.z : b.y;
  const ix = pa + (b.x - pa) * t;
  const iq = pb + (curB - pb) * t;
  let nx = ix - cx;
  let nq = iq - cq;
  const nl = Math.sqrt(nx * nx + nq * nq) || 1;
  nx /= nl;
  nq /= nl;
  const vq = bar ? b.vz : b.vy;
  const vn = b.vx * nx + vq * nq;
  const j = -(1 + PHYS.POST_RESTITUTION) * vn;
  b.vx = (b.vx + j * nx) * 0.94;
  const nvq = (vq + j * nq) * 0.94;
  b.x = ix + nx * 0.004;
  if (bar) {
    b.vz = nvq;
    b.y = pOther + (b.y - pOther) * t;
    b.z = Math.max(BALL_R, iq + nq * 0.004);
  } else {
    b.vy = nvq;
    b.z = Math.max(BALL_R, pOther + (b.z - pOther) * t);
    b.y = iq + nq * 0.004;
  }
  b.curl = 0;
  b.top = 0;
}
