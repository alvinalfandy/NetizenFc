import { groundDistance, groundLaunchSpeed, groundTime, solveLoft } from '@nfc/ball-physics';
import { clamp, clamp01, lerp, PITCH, sigmoid, smoothstep } from '@nfc/shared';
import { Perception } from './perception.ts';
import type { BallAction, PassKind, SimPlayer, SimTeam, World } from './types.ts';
import { baseXg, pitchValue, pressureOn, timeTo } from './util.ts';

const view = new Perception();

/** Galat sudut umpan (radian, simpangan baku) sebelum dikalikan situasi. */
export function passSigma(p: SimPlayer, kind: PassKind): number {
  const skill = kind === 'cross' ? p.a.crossing : p.isGK ? p.a.distribution : p.a.passing;
  const base = lerp(0.085, 0.022, skill);
  return kind === 'loft' || kind === 'cross' ? base * 1.25 : kind === 'through' ? base * 1.1 : base;
}

/** Galat sudut tembakan (radian, simpangan baku). */
export function shotSigma(p: SimPlayer, d: number): number {
  const far = smoothstep(15, 24, d);
  return lerp(0.125, 0.05, lerp(p.a.finishing, p.a.longShots, far)) * lerp(1, 1.16, far);
}

interface Ctx {
  w: World;
  p: SimPlayer;
  t: SimTeam;
  dir: number;
  pressure: number;
  /** Posisi pemain di ruang tim. */
  px: number;
  py: number;
  risk: number;
}

const best: { a: BallAction | null; ev: number } = { a: null, ev: -9 };

/** Alat debug: bila aktif, semua opsi yang dipertimbangkan pada keputusan terakhir dicatat. */
export const decisionTrace: { on: boolean; items: { a: BallAction; score: number }[] } = { on: false, items: [] };

function consider(ctx: Ctx, a: BallAction, noise: number): void {
  const n = a.ev * (1 + ctx.w.rng.gauss(0, noise)) + ctx.w.rng.gauss(0, noise * 0.01);
  if (decisionTrace.on) decisionTrace.items.push({ a, score: n });
  if (n > best.ev) {
    best.ev = n;
    best.a = a;
  }
}

/**
 * Waktu lawan i mencapai titik menurut persepsi pemain. Memperhitungkan akselerasi:
 * lawan yang diam butuh sekitar setengah detik lebih lama daripada yang sudah berlari ke sana.
 */
function rivalTime(o: SimPlayer, i: number, x: number, y: number, reach: number): number {
  const dx = x - view.x[i]!;
  const dy = y - view.y[i]!;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d <= reach) return 0;
  const v = o.vmax * (0.82 + 0.18 * o.stamina);
  const along = (view.vx[i]! * dx + view.vy[i]! * dy) / d;
  const dv = v - along;
  return (d - reach) / v + (dv * dv) / (2.7 * o.accel * v);
}

/** Peluang lawan memotong umpan datar pada lintasan yang dilihat pemain. */
function groundInterceptRisk(ctx: Ctx, tx: number, ty: number, v0: number, T: number, d: number): number {
  const { w, p } = ctx;
  const ux = (tx - p.x) / d;
  const uy = (ty - p.y) / d;
  let r1 = 0;
  let r2 = 0;
  const N = 6;
  for (let i = 0; i < 22; i++) {
    const o = w.players[i]!;
    if (o.side === p.side || !o.active) continue;
    const ox = view.x[i]!;
    const oy = view.y[i]!;
    // Buang lawan yang jelas terlalu jauh dari jalur.
    const rx = ox - p.x;
    const ry = oy - p.y;
    const along = rx * ux + ry * uy;
    const lat = Math.abs(-rx * uy + ry * ux);
    if (along < -3 || along > d + 9 || lat > 3 + 7.5 * T) continue;
    let m = 9;
    for (let k = 1; k <= N; k++) {
      const tau = (T * k) / N;
      const s = Math.min(d, groundDistance(v0, tau));
      const to = rivalTime(o, i, p.x + ux * s, p.y + uy * s, o.isGK ? 1.3 : 0.9) + 0.14;
      const mm = to - tau;
      if (mm < m) m = mm;
    }
    // Memotong umpan kencang tidak selalu berhasil walau sampai tepat waktu.
    const r = 0.82 * sigmoid((-0.04 - m) / 0.12);
    if (r > r1) {
      r2 = r1;
      r1 = r;
    } else if (r > r2) r2 = r;
  }
  return 1 - (1 - r1) * (1 - r2 * 0.8);
}

/** Selisih waktu lawan tercepat dan jarak lawan terdekat ke titik pada saat t. */
function contest(ctx: Ctx, x: number, y: number, t: number): { margin: number; gap: number } {
  const { w, p } = ctx;
  let m = 9;
  let gap = 30;
  for (let i = 0; i < 22; i++) {
    const o = w.players[i]!;
    if (o.side === p.side || !o.active) continue;
    const ox = view.x[i]! + view.vx[i]! * 0.25;
    const oy = view.y[i]! + view.vy[i]! * 0.25;
    const d = Math.sqrt((x - ox) * (x - ox) + (y - oy) * (y - oy));
    const to = rivalTime(o, i, x, y, o.isGK ? 1.4 : 0.8) + 0.16;
    if (to - t < m) m = to - t;
    const after = Math.max(0, d - Math.max(0, t - 0.35) * o.vmax * 0.5);
    if (after < gap) gap = after;
  }
  return { margin: m, gap };
}

function lossCost(ctx: Ctx, x: number, y: number): number {
  // Nilai bola bagi lawan bila direbut di titik ini, ditambah harga kehilangan penguasaan:
  // tim penguasaan bola menilainya mahal, tim serangan balik hampir tidak peduli.
  return pitchValue(-x, -y) * (2 - 1.9 * ctx.risk) + 0.02 * (1 - ctx.t.params.direct) * (1.1 - ctx.risk);
}

/**
 * Nilai titik setelah memperhitungkan siapa yang masih berada di depan. Lolos dari semua bek
 * jauh lebih berharga daripada posisi yang sama dengan pertahanan masih utuh.
 */
function threatAt(ctx: Ctx, x: number, y: number): number {
  const v = pitchValue(x, y);
  if (x < -14) return v;
  let ahead = 0;
  for (let i = 0; i < 22; i++) {
    const o = ctx.w.players[i]!;
    if (o.side === ctx.p.side || !o.active || o.isGK) continue;
    const ox = view.x[i]! * ctx.dir;
    if (ox > x - 0.6 && Math.abs(view.y[i]! * ctx.dir - y * 0.8) < 15) ahead++;
    if (ahead > 1) return v;
  }
  if (ahead === 0) return Math.max(v * 1.5, 0.07 + 0.2 * smoothstep(-14, 38, x));
  return v * 1.12 + 0.025 * smoothstep(-14, 30, x);
}

function receiveValue(ctx: Ctx, x: number, y: number, gap: number, runner: boolean): number {
  const v = threatAt(ctx, x, y);
  // Rekan yang benar-benar bebas bisa langsung maju, jadi ruang luas dihargai lebih (memicu pindah sisi).
  const space = 0.6 + 0.4 * smoothstep(1, 6.5, gap) + 0.45 * smoothstep(7, 16, gap);
  const progress = x - ctx.px;
  const tempo = ctx.w.tempo;
  // Beberapa detik setelah merebut bola, lawan belum tersusun: main cepat ke depan lebih bernilai.
  const trans = ctx.w.time - ctx.t.wonAt < 4 ? 1.7 : 1;
  const forward = (0.0022 * ctx.t.params.direct - 0.0001) * trans * clamp(progress, -14, 26) * (0.4 + 0.6 * tempo);
  return v * space * (runner ? 1.08 : 1) + forward;
}

function passOptions(ctx: Ctx, noise: number, onlyThrow: boolean): void {
  const { w, p, t, dir } = ctx;
  const maxGround = 18.5 + 6 * p.a.passing;
  for (const q of t.players) {
    if (q === p || !q.active || q.busyUntil > w.time + 0.6) continue;
    const qi = q.idx;
    const seen = view.seen[qi] === 1;
    const qx0 = view.x[qi]!;
    const qy0 = view.y[qi]!;
    const d0 = Math.sqrt((qx0 - p.x) * (qx0 - p.x) + (qy0 - p.y) * (qy0 - p.y));
    if (d0 < 3.2) continue;
    if (q.isGK && ctx.px > -12) continue;
    // Offside menurut persepsi pengumpan.
    const qTx = qx0 * dir;
    const offside = !onlyThrow && qTx > t.offsideX + 0.25 && qTx > w.ball.x * dir && qTx > 0;
    const offP = offside ? clamp01(0.55 + (qTx - t.offsideX) * 0.5) : 0;

    const running = q.runUntil > w.time;
    // --- Umpan datar ke jalur lari ---
    let tx = qx0 + view.vx[qi]! * 0.55;
    let ty = qy0 + view.vy[qi]! * 0.55;
    if (Math.abs(ty) < PITCH.HALF_W - 0.6 && Math.abs(tx) < PITCH.HALF_L - 0.6) {
      let d = Math.sqrt((tx - p.x) * (tx - p.x) + (ty - p.y) * (ty - p.y));
      const arrive = onlyThrow ? 6 : lerp(6.6, 8.8, clamp01(d / 24)) + 2 * w.tempo;
      let v0 = groundLaunchSpeed(d, arrive);
      let T = groundTime(v0, arrive);
      // Satu iterasi agar titik umpan sesuai lama perjalanan bola.
      tx = qx0 + view.vx[qi]! * Math.min(1.1, T * 0.8);
      ty = qy0 + view.vy[qi]! * Math.min(1.1, T * 0.8);
      d = Math.sqrt((tx - p.x) * (tx - p.x) + (ty - p.y) * (ty - p.y));
      v0 = groundLaunchSpeed(d, arrive);
      T = groundTime(v0, arrive);
      const range = onlyThrow ? 24 : 38;
      if (v0 <= maxGround && d < range && Math.abs(ty) < PITCH.HALF_W - 0.4 && Math.abs(tx) < PITCH.HALF_L - 0.5) {
        const rInt = onlyThrow ? throwRisk(ctx, tx, ty, d) : groundInterceptRisk(ctx, tx, ty, v0, T, d);
        const sig = passSigma(p, 'ground') * (1 + 0.55 * ctx.pressure);
        const exec = Math.exp(-0.5 * Math.pow((sig * d) / 2.1, 2));
        const pS = (1 - rInt) * exec * (seen ? 1 : 0.88) * (1 - offP);
        const c = contest(ctx, tx, ty, T);
        const ttx = tx * dir;
        const tty = ty * dir;
        let ev = pS * receiveValue(ctx, ttx, tty, c.gap, running) - (1 - pS) * lossCost(ctx, ttx, tty);
        if (q.isGK) ev -= 0.006;
        consider(ctx, { type: 'pass', kind: onlyThrow ? 'throw' : 'ground', target: q, x: tx, y: ty, ev, pSuccess: pS, loftIdx: 0, height: 0, arrive }, noise);
      }
    }
    if (onlyThrow || q.isGK) continue;

    // --- Umpan terobosan ke ruang kosong di depan pelari ---
    const attacker = q.slot.depthAtt > 0.4 || running;
    if (attacker && qTx > ctx.px - 8 && !offside) {
      for (let lead = 1; lead <= 3; lead++) {
        const ahead = running ? 5 + lead * 5 : 3 + lead * 4;
        const gx = running ? q.runX : qx0 + dir * ahead;
        const gy = running ? q.runY : qy0 * 0.94;
        const rl = Math.sqrt((gx - qx0) * (gx - qx0) + (gy - qy0) * (gy - qy0)) || 1;
        const sx = qx0 + ((gx - qx0) / rl) * ahead;
        const sy = qy0 + ((gy - qy0) / rl) * ahead;
        const stx = sx * dir;
        if (stx > PITCH.HALF_L - 4 || Math.abs(sy) > PITCH.HALF_W - 2) continue;
        const d = Math.sqrt((sx - p.x) * (sx - p.x) + (sy - p.y) * (sy - p.y));
        if (d < 7 || d > 40) continue;
        const arrive = 4.6;
        const v0 = groundLaunchSpeed(d, arrive);
        if (v0 > maxGround) continue;
        const T = groundTime(v0, arrive);
        const tr = timeTo(q, sx, sy, 0.6);
        const pRec = sigmoid((T + 0.45 - tr) / 0.2);
        if (pRec < 0.25) continue;
        const rInt = groundInterceptRisk(ctx, sx, sy, v0, T, d);
        const c = contest(ctx, sx, sy, Math.max(T, tr));
        const pFirst = sigmoid((c.margin + 0.05) / 0.2);
        const sig = passSigma(p, 'through') * (1 + 0.55 * ctx.pressure);
        const exec = Math.exp(-0.5 * Math.pow((sig * d) / 2.0, 2));
        const pS = (1 - rInt) * pRec * pFirst * exec;
        const val = receiveValue(ctx, stx, sy * dir, c.gap, true) * 1.12;
        const ev = pS * val - (1 - pS) * lossCost(ctx, stx, sy * dir) * 0.8;
        consider(ctx, { type: 'pass', kind: 'through', target: q, x: sx, y: sy, ev, pSuccess: pS, loftIdx: 0, height: 0, arrive }, noise);
      }
    }

    // --- Umpan lambung / pindah sisi / umpan silang ---
    if (d0 > 13 && d0 < 58) {
      const wide = Math.abs(ctx.py) > 11 && ctx.px > 20;
      const inBox = qTx > 28 && Math.abs(qy0) < 17 && qTx > ctx.px - 6;
      const isCross = wide && inBox;
      if (!isCross && d0 < 16) continue;
      const loftIdx = isCross ? (d0 > 26 ? 2 : 1) : d0 > 36 ? 3 : 2;
      const height: 0 | 2 = isCross ? 2 : 0;
      const vCap = 20 + 11 * p.a.passing;
      const guess = solveLoft(d0, loftIdx, height);
      if (guess.speed > vCap + 6) continue;
      let lx: number;
      let ly: number;
      if (isCross) {
        // Kirim ke ruang di depan gawang yang akan diserang pelari, bukan ke kakinya.
        const ahead = clamp(qTx + view.vx[qi]! * dir * guess.time * 0.7 + 3, 40, 47.2);
        lx = ahead * dir;
        ly = clamp(qy0 * 0.78 + view.vy[qi]! * guess.time * 0.5, -10, 10);
      } else {
        lx = clamp(running ? qx0 + (q.runX - qx0) * 0.6 : qx0 + view.vx[qi]! * guess.time * 0.6, -51, 51);
        ly = clamp(running ? qy0 + (q.runY - qy0) * 0.6 : qy0 + view.vy[qi]! * guess.time * 0.6, -32.5, 32.5);
      }
      const d = Math.sqrt((lx - p.x) * (lx - p.x) + (ly - p.y) * (ly - p.y));
      const sol = solveLoft(d, loftIdx, height);
      if (sol.speed > vCap) continue;
      const c = contest(ctx, lx, ly, sol.time);
      const tr = timeTo(q, lx, ly, 0.8);
      const pRec = sigmoid((sol.time + 0.35 - tr) / 0.25);
      const kind: PassKind = isCross ? 'cross' : 'loft';
      const sig = passSigma(p, kind) * (1 + 0.6 * ctx.pressure);
      const exec = Math.exp(-0.5 * Math.pow((sig * d) / 3.1, 2));
      // Bola udara diperebutkan: selisih waktu kecil berarti duel.
      const duel = sigmoid((c.margin + 0.12 + (q.a.heading - 0.5) * 0.35) / 0.3);
      const pS = pRec * exec * duel * (isCross ? 0.86 : 0.8 + 0.15 * q.a.firstTouch) * (1 - offP);
      const ttx = lx * dir;
      const tty = ly * dir;
      let ev: number;
      if (isCross) {
        const head = baseXg(ttx, tty, true) * (0.4 + 0.24 * q.a.heading) + 0.02;
        ev = pS * Math.max(head, pitchValue(ttx, tty) * 0.75) - (1 - pS) * 0.006 + 0.016 * w.tempo;
      } else {
        // Bola panjang tanpa sasaran jelas hanya membuang penguasaan.
        ev = pS * receiveValue(ctx, ttx, tty, c.gap, running) * 0.9 - (1 - pS) * lossCost(ctx, ttx, tty) - (pS < 0.3 ? 0.006 : 0);
      }
      consider(ctx, { type: 'pass', kind, target: q, x: lx, y: ly, ev, pSuccess: pS, loftIdx, height, arrive: 0 }, noise);
    }
  }
}

function throwRisk(ctx: Ctx, tx: number, ty: number, d: number): number {
  const c = contest(ctx, tx, ty, 0.35 + d / 13);
  return sigmoid((0.05 - c.margin) / 0.18);
}

export interface ShotPlan {
  y: number;
  z: number;
  pGoal: number;
  power: number;
  curl: number;
}

/** Pilih sudut gawang terbaik menurut posisi kiper dan pemblokir yang terlihat. */
export function planShot(w: World, p: SimPlayer, t: SimTeam, pressure: number, header: boolean): ShotPlan {
  const dir = t.dir;
  const bx = p.x * dir;
  const by = p.y * dir;
  const gx = PITCH.HALF_L;
  const D = Math.sqrt((gx - bx) * (gx - bx) + by * by);
  const opp = w.teams[(1 - p.side) as 0 | 1]!;
  const gk = opp.players[0]!;
  const power = header ? 13 + 5 * p.a.heading : lerp(22, 30, p.a.longShots * 0.5 + p.a.strength * 0.2 + p.a.finishing * 0.3) + clamp((D - 12) * 0.25, -2, 3);
  const flight = D / (power * 0.88);
  // Sundulan lebih sulit diarahkan, terutama saat berebut di udara.
  const sigma = shotSigma(p, D) * (header ? 1.7 * (1 + 0.8 * pressure) : 1 + 0.45 * pressure);
  let bestP = -1;
  let by_ = 0;
  let bz = 0.4;
  const gxp = gk.active ? gk.x * dir : gx;
  const gyp = gk.active ? gk.y * dir : 0;
  // Proyeksi posisi kiper ke garis gawang dari sudut pandang bola.
  const f = gxp - bx > 0.5 ? (gx - bx) / (gxp - bx) : 1;
  const gkY = by + (gyp - by) * f;
  const gkOut = Math.max(0, gx - gxp);
  for (let s = -1; s <= 1; s += 2) {
    for (let c = 0; c < 2; c++) {
      const margin = lerp(1.05, 0.5, p.a.composure * 0.5 + p.a.finishing * 0.5);
      const ty = s * (PITCH.GOAL_HALF_W - margin - c * 0.9);
      const tz = header ? 0.9 : c === 0 ? 0.35 : 1.7;
      const latSd = sigma * D;
      const pOnY = 1 - 0.5 * Math.exp(-0.72 * Math.pow((PITCH.GOAL_HALF_W - Math.abs(ty)) / latSd, 1.35)) - 0.02;
      const pOnZ = c === 0 ? 0.95 : 1 - 0.5 * Math.exp(-0.72 * Math.pow((PITCH.GOAL_H - tz) / (latSd * 0.75), 1.35));
      const reach = (0.85 + Math.max(0, flight - 0.33) * 4.1) * (1 + gkOut * 0.05);
      const pBeat = gk.active ? sigmoid((Math.abs(ty - gkY) - reach) / 0.42) : 0.98;
      const pg = pOnY * pOnZ * pBeat * (1 - blockRisk(w, p, bx, by, ty, dir));
      const jitter = pg * (1 + w.rng.gauss(0, 0.16));
      if (jitter > bestP) {
        bestP = jitter;
        by_ = ty;
        bz = tz;
      }
    }
  }
  const curl = header ? 0 : clamp((by_ - by) * 0.01, -0.12, 0.12) * (Math.abs(by) > 6 ? 1.4 : 0.5);
  return { y: by_ * dir, z: bz, pGoal: Math.max(0, bestP), power, curl };
}

function blockRisk(w: World, p: SimPlayer, bx: number, by: number, ty: number, dir: number): number {
  const gx = PITCH.HALF_L;
  const dx = gx - bx;
  const dy = ty - by;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  let free = 1;
  for (let i = 0; i < 22; i++) {
    const o = w.players[i]!;
    if (o.side === p.side || !o.active || o.isGK) continue;
    const rx = view.x[i]! * dir - bx;
    const ry = view.y[i]! * dir - by;
    const along = (rx * dx + ry * dy) / l;
    if (along < 0.4 || along > l) continue;
    const lat = Math.abs(-rx * dy + ry * dx) / l;
    const rad = 0.42 + Math.min(1.1, along * 0.055);
    if (lat < rad + 0.5) free *= 1 - 0.3 * clamp01((rad + 0.5 - lat) / 0.9);
  }
  return 1 - free;
}

function shootOption(ctx: Ctx, noise: number): void {
  const { w, p, t } = ctx;
  const D = Math.sqrt((PITCH.HALF_L - ctx.px) * (PITCH.HALF_L - ctx.px) + ctx.py * ctx.py);
  if (D > 33 || ctx.px > PITCH.HALF_L - 0.6) return;
  const plan = planShot(w, p, t, ctx.pressure, false);
  // Badan menghadap menjauh dari gawang membuat tembakan sulit.
  const gx = PITCH.HALF_L * t.dir - p.x;
  const gy = -p.y;
  const gl = Math.sqrt(gx * gx + gy * gy) || 1;
  const face = (Math.cos(p.facing) * gx + Math.sin(p.facing) * gy) / gl;
  const pg = plan.pGoal * (face > 0.2 ? 1 : 0.55 + 0.4 * Math.max(0, face + 0.6));
  // Pada tempo siaran, tim lebih berani menembak daripada pada tempo 90 menit penuh.
  const appetite = lerp(0.85, lerp(1.6, 1.3, smoothstep(17, 25, D)), w.tempo) + 0.18 * (p.a.longShots - 0.5) * smoothstep(16, 24, D);
  const late = w.minute > 80 && w.score[p.side]! < w.score[(1 - p.side) as 0 | 1]! ? 1.2 : 1;
  const ev = pg * appetite * late + (0.003 + 0.01 * p.a.longShots) * smoothstep(28, 19, D) * lerp(0.4, 1, w.tempo);
  consider(ctx, { type: 'shoot', y: plan.y, z: plan.z, power: plan.power, curl: plan.curl, ev, xg: pg }, noise);
}

const DRIB_ANGLES = [0, 0.42, -0.42, 0.85, -0.85, 1.4, -1.4, 2.3, -2.3] as const;

function dribbleOptions(ctx: Ctx, noise: number): void {
  const { w, p, dir } = ctx;
  const goalAng = Math.atan2(-ctx.py * 0.55, PITCH.HALF_L - ctx.px + 6);
  const vd = p.vmax * (0.8 + 0.12 * p.a.dribbling);
  let top: BallAction | null = null;
  let topEv = -9;
  for (const da of DRIB_ANGLES) {
    const ang = goalAng + da;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    const L = 6;
    const nx = ctx.px + ux * L;
    const ny = ctx.py + uy * L;
    if (Math.abs(ny) > PITCH.HALF_W - 1 || nx > PITCH.HALF_L - 1.5 || nx < -PITCH.HALF_L + 2) continue;
    const wx = nx * dir;
    const wy = ny * dir;
    const along = (p.vx * ux + p.vy * uy) * dir;
    const tMe = L / vd + (vd - along) / (p.accel * 3.2);
    let margin = 9;
    let gap = 30;
    let blocker: SimPlayer | null = null;
    for (let i = 0; i < 22; i++) {
      const o = w.players[i]!;
      if (o.side === p.side || !o.active || o.busyUntil > w.time + 0.35) continue;
      const ox = view.x[i]! + view.vx[i]! * 0.2;
      const oy = view.y[i]! + view.vy[i]! * 0.2;
      // Titik tengah dan ujung jalur dribel.
      const mx = p.x + (wx - p.x) * 0.5;
      const my = p.y + (wy - p.y) * 0.5;
      const de = Math.sqrt((wx - ox) * (wx - ox) + (wy - oy) * (wy - oy));
      const m = Math.min(rivalTime(o, i, mx, my, 1.0) + 0.12 - tMe * 0.55, rivalTime(o, i, wx, wy, 1.0) + 0.12 - tMe);
      if (m < margin) {
        margin = m;
        blocker = o;
      }
      if (de < gap) gap = de;
    }
    const pSpace = sigmoid((margin + 0.12) / 0.2);
    let pKeep = pSpace * (0.93 + 0.06 * p.a.dribbling);
    let takeOn: SimPlayer | null = null;
    if (blocker && pSpace < 0.6 && Math.abs(da) < 1) {
      const db = Math.sqrt((blocker.x - p.x) * (blocker.x - p.x) + (blocker.y - p.y) * (blocker.y - p.y));
      if (db < 4.5) {
        const skill = p.a.dribbling * 0.5 + p.a.agility * 0.25 + p.a.acceleration * 0.25;
        const def = blocker.a.tackling * 0.5 + blocker.a.anticipation * 0.25 + blocker.a.agility * 0.25;
        const pBeat = clamp(0.48 + (skill - def) * 0.8, 0.1, 0.8);
        // Menantang bek hanya wajar di area serang; di wilayah sendiri risikonya terlalu besar.
        const zone = ctx.px > 12 || p.slot.depthAtt > 0.75;
        if (zone && pBeat > pKeep) {
          pKeep = pBeat;
          takeOn = blocker;
          gap = Math.max(gap, 4);
        }
      }
    }
    const v = threatAt(ctx, nx, ny) * (0.66 + 0.34 * smoothstep(1, 7, gap));
    const fwd = 0.0009 * (nx - ctx.px) * (0.5 + 0.5 * w.tempo);
    // Menantang bek memberi nilai hiburan dan ruang; menggiring biasa memberi waktu lawan merapat.
    const bonus = takeOn ? 0.004 * (p.slot.depthAtt > 0.75 ? 1 : 0.2) : 0;
    const ev = pKeep * (v * 0.9 + fwd) - (1 - pKeep) * lossCost(ctx, ctx.px, ctx.py) - 0.001 + bonus;
    const jitter = ev * (1 + w.rng.gauss(0, 0.08));
    if (jitter > topEv) {
      topEv = jitter;
      const pace = gap > 7 ? p.vmax * 0.95 : gap > 3.5 ? p.vmax * 0.78 : p.vmax * 0.6;
      top = { type: 'dribble', dx: ux * dir, dy: uy * dir, pace, ev, takeOn };
    }
  }
  if (top) consider(ctx, top, noise * 0.7);
}

function clearOption(ctx: Ctx, noise: number): void {
  if (ctx.px > -14) return;
  const deep = smoothstep(-20, -44, ctx.px);
  const y = clamp(ctx.py + (ctx.py >= 0 ? 12 : -12), -28, 28);
  const x = Math.min(12, ctx.px + 42);
  const ev = -0.012 + 0.008 * deep + 0.008 * ctx.pressure * deep;
  consider(ctx, { type: 'clear', x: x * ctx.dir, y: y * ctx.dir, ev }, noise);
  // Terjepit sambil menghadap gawang sendiri: lebih aman dibuang ke belakang menjadi sepak pojok.
  const back = Math.cos(ctx.p.facing) * ctx.dir < 0.15;
  if (ctx.px < -37 && Math.abs(ctx.py) > 4.4 && ctx.pressure > (back ? 0.22 : 0.55)) {
    consider(ctx, { type: 'clear', x: -61 * ctx.dir, y: (ctx.py + Math.sign(ctx.py) * 6) * ctx.dir, ev: ev + 0.006 + 0.012 * ctx.pressure }, noise);
  }
}

export interface DecideOptions {
  /** Hanya lemparan ke dalam. */
  throwIn?: boolean;
  /** Bola mati: tidak ada dribel atau tahan bola. */
  setPiece?: boolean;
  noShot?: boolean;
}

/** Keputusan utama pemain yang menguasai bola. */
export function decideOnBall(w: World, p: SimPlayer, opts: DecideOptions = {}): BallAction {
  const t = w.teams[p.side]!;
  view.look(w, p);
  const pressure = opts.setPiece ? 0 : pressureOn(w, p);
  const chasing = w.minute > 72 ? (w.score[(1 - p.side) as 0 | 1]! - w.score[p.side]!) * 0.12 : 0;
  const ctx: Ctx = {
    w, p, t, dir: t.dir, pressure,
    px: p.x * t.dir,
    py: p.y * t.dir,
    risk: clamp01(t.params.risk + chasing + t.mentality * 0.15),
  };
  best.a = null;
  best.ev = -9;
  if (decisionTrace.on) decisionTrace.items = [];
  // Pengambil keputusan yang buruk atau tertekan lebih sering salah menilai opsi.
  const noise = lerp(0.42, 0.12, p.a.decisions) * (1 + pressure * (1 - p.a.composure) * 0.9);

  passOptions(ctx, noise, opts.throwIn === true);
  if (!opts.throwIn) {
    if (!opts.noShot && !p.isGK) shootOption(ctx, noise * 0.8);
    if (!opts.setPiece && !p.isGK) dribbleOptions(ctx, noise);
    clearOption(ctx, noise);
  }
  if (!opts.setPiece && !opts.throwIn) {
    const pHold = 1 - 0.62 * pressure * (1.15 - 0.5 * p.a.strength - 0.3 * p.a.balance);
    const ev = pHold * pitchValue(ctx.px, ctx.py) * (0.8 - 0.1 * w.tempo) - (1 - pHold) * lossCost(ctx, ctx.px, ctx.py);
    consider(ctx, { type: 'hold', ev }, noise);
  }
  return best.a ?? { type: 'hold', ev: 0 };
}

/** Evaluasi cepat: apakah layak menembak langsung tanpa mengontrol bola. */
export function firstTimeShot(w: World, p: SimPlayer, header: boolean): ShotPlan | null {
  const t = w.teams[p.side]!;
  const x = p.x * t.dir;
  const y = p.y * t.dir;
  const D = Math.sqrt((PITCH.HALF_L - x) * (PITCH.HALF_L - x) + y * y);
  if (D > (header ? 14 : 21)) return null;
  view.look(w, p);
  const pr = pressureOn(w, p);
  const plan = planShot(w, p, t, pr, header);
  const need = header ? 0.03 : lerp(0.08, 0.055, p.a.composure);
  return plan.pGoal > need ? plan : null;
}
