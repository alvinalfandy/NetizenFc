import { TRAJ_DT, TRAJ_N } from '@nfc/ball-physics';
import { clamp, dist, lerp, PITCH, type PlayStyle, smoothstep } from '@nfc/shared';
import type { SimPlayer, SimTeam, StyleParams, World } from './types.ts';
import { pitchValue, timeTo } from './util.ts';

export const STYLE_PARAMS: Record<PlayStyle, StyleParams> = {
  possession: { line: 4, press: 0.62, direct: 0.14, risk: 0.36, width: 1.05, compact: 0.96, support: 0.75 },
  counter: { line: -6, press: 0.36, direct: 0.92, risk: 0.62, width: 0.98, compact: 0.9, support: 0.45 },
  'high-press': { line: 8, press: 1, direct: 0.6, risk: 0.55, width: 1, compact: 0.9, support: 0.65 },
  'low-block': { line: -10, press: 0.2, direct: 0.7, risk: 0.45, width: 0.94, compact: 0.82, support: 0.35 },
  balanced: { line: 0, press: 0.52, direct: 0.5, risk: 0.5, width: 1, compact: 0.95, support: 0.55 },
};

/** Batas offside untuk tim t: bek kedua terakhir lawan, bola, atau garis tengah. */
export function offsideLine(w: World, t: SimTeam): number {
  const opp = w.teams[(1 - t.side) as 0 | 1]!;
  let a = -99;
  let b = -99;
  for (const o of opp.players) {
    if (!o.active) continue;
    const x = o.x * t.dir;
    if (x > a) {
      b = a;
      a = x;
    } else if (x > b) b = x;
  }
  return Math.max(0, b, w.ball.x * t.dir);
}

/** Waktu dan titik temu tercepat pemain dengan bola lepas menurut lintasan yang terlihat. */
export function computeIntercept(w: World, p: SimPlayer): void {
  const traj = w.traj;
  // Pemain baru sadar arah bola berubah setelah waktu reaksinya lewat.
  const notice = Math.max(0, w.kickAt + p.react - w.time);
  const i0 = traj.indexAt(w.time);
  const zMax = p.isGK ? 2.5 : 1.95 + 0.35 * p.a.jumping;
  for (let i = i0; i < TRAJ_N; i++) {
    if (traj.z[i]! > zMax) continue;
    const t = traj.t0 + i * TRAJ_DT - w.time;
    const x = traj.x[i]!;
    const y = traj.y[i]!;
    const need = timeTo(p, x, y, 0.75) + notice;
    if (need <= t + 0.04) {
      p.tBall = Math.max(0, t);
      p.ix = x;
      p.iy = y;
      return;
    }
  }
  const last = TRAJ_N - 1;
  p.ix = traj.x[last]!;
  p.iy = traj.y[last]!;
  p.tBall = Math.max(timeTo(p, p.ix, p.iy, 0.7) + notice, traj.t0 + last * TRAJ_DT - w.time);
}

function updateLines(w: World, t: SimTeam): void {
  const bx = w.ball.x * t.dir;
  const s = t.params;
  const m = t.mentality;
  const inPoss = w.possSide === t.side;
  let line: number;
  let front: number;
  if (inPoss) {
    line = clamp(bx - 27 + m * 5 + s.line * 0.4, -38, 7 + s.line * 0.5 + m * 7);
    const want = Math.max(bx + 24, line + 36);
    front = Math.min(want, t.offsideX - 0.7, 47.5);
    front = Math.max(front, Math.min(bx - 0.6, 47.5), line + 16);
  } else {
    line = clamp(bx * 0.62 - 20 + s.line + m * 5, -46, 5 + s.line * 0.6);
    // Dekat gawang sendiri garis bek merapat ke kotak penalti, tidak masuk ke mulut gawang.
    line = Math.max(line, Math.min(-41, bx - 3));
    line = Math.min(line, bx + 6);
    front = line + 33 * s.compact;
  }
  const k = 0.4;
  t.lineX += (line - t.lineX) * k;
  t.frontX += (front - t.frontX) * k;
  if (inPoss && t.frontX > t.offsideX - 0.5) t.frontX = Math.max(t.offsideX - 0.5, t.lineX + 14);
}

function mentalityFor(w: World, t: SimTeam): number {
  const diff = w.score[t.side]! - w.score[(1 - t.side) as 0 | 1]!;
  const m = w.minute;
  if (m < 58) return clamp(-diff * 0.08, -0.3, 0.3);
  const late = smoothstep(58, 86, m);
  // Tertinggal: menyerang makin nekat. Unggul: turun menjaga skor.
  if (diff < 0) return clamp(0.25 + late * 0.75, 0, 1);
  if (diff > 0) return clamp(-0.12 - late * (diff === 1 ? 0.5 : 0.35), -0.7, 0);
  return 0.12 * late;
}

/** Tentukan siapa menekan, melapis, dan menjaga siapa. */
function assignDefence(w: World, t: SimTeam): void {
  const opp = w.teams[(1 - t.side) as 0 | 1]!;
  const carrier = w.owner && w.owner.side === opp.side ? w.owner : null;
  const fx = carrier ? carrier.x + carrier.vx * 0.35 : w.ball.x;
  const fy = carrier ? carrier.y + carrier.vy * 0.35 : w.ball.y;
  const bx = fx * t.dir;

  let p1: SimPlayer | null = null;
  let p2: SimPlayer | null = null;
  let c1 = 99;
  let c2 = 99;
  for (const p of t.players) {
    p.marking = null;
    if (!p.active || p.isGK) continue;
    let c = timeTo(p, fx, fy, 0.8) + Math.max(0, p.busyUntil - w.time);
    const px = p.x * t.dir;
    // Lebih baik ditekan dari sisi gawang sendiri daripada dari belakang.
    if (px > bx + 1.5) c += 0.55;
    // Bek tengah tidak mudah terpancing keluar dari garis.
    if (p.slot.pos === 'CB' && bx > -30) c += 0.45;
    if (p === t.presser) c -= 0.3;
    if (c < c1) {
      c2 = c1;
      p2 = p1;
      c1 = c;
      p1 = p;
    } else if (c < c2) {
      c2 = c;
      p2 = p;
    }
  }
  t.presser = p1;
  t.second = p2;

  // Penjagaan: penyerang paling berbahaya dipasangkan lebih dulu.
  const threats: { o: SimPlayer; v: number }[] = [];
  for (const o of opp.players) {
    if (!o.active || o.isGK || o === carrier) continue;
    const ax = -o.x * t.dir;
    const v = pitchValue(ax, o.y) + (o.runUntil > w.time ? 0.05 : 0);
    threats.push({ o, v });
  }
  threats.sort((a, b) => b.v - a.v);
  for (const { o } of threats) {
    let bestP: SimPlayer | null = null;
    let bestC = 1e9;
    const ox = o.x * t.dir;
    const oy = o.y * t.dir;
    for (const p of t.players) {
      if (!p.active || p.isGK || p === t.presser || p.marking) continue;
      if (p === t.second && bx < -8) continue;
      const zx = lerp(t.lineX, t.frontX, p.slot.depthDef);
      const zy = p.slot.y * 0.74 + w.ball.y * t.dir * 0.4;
      const zone = dist(zx, zy, ox, oy);
      const body = dist(p.x * t.dir, p.y * t.dir, ox, oy);
      const limit = ox < -30 ? 21 : 13.5;
      if (zone > limit) continue;
      // Penyerang tidak ditugaskan menjaga lawan di dekat gawang sendiri.
      const mis = p.slot.depthDef > 0.8 ? 7 : 0;
      const c = zone * 0.55 + body * 0.6 + mis;
      if (c < bestC) {
        bestC = c;
        bestP = p;
      }
    }
    if (bestP) bestP.marking = o;
  }
}

/** Titik dukungan ideal di sekitar pembawa bola [mundur, ke dalam, ke depan] dalam ruang tim. */
function supportSpots(cx: number, cy: number): readonly (readonly [number, number])[] {
  const inward = cy > 0 ? -1 : 1;
  if (Math.abs(cy) > 15) {
    return [
      [cx - 8, cy + inward * 5.5],
      [cx + 1.5, cy + inward * 11],
      [cx + 9.5, cy + inward * 4.5],
    ];
  }
  return [
    [cx - 8.5, cy + inward * 3],
    [cx + 2, cy + inward * 11.5],
    [cx + 3, cy - inward * 11],
  ];
}

const SUPPORT_DEPTH = [0.38, 0.62, 0.8] as const;

/**
 * Bentuk segitiga umpan: tiga rekan terdekat yang cocok diberi titik dukungan di sekitar
 * pembawa bola, sehingga selalu ada opsi aman, opsi ke dalam, dan opsi ke depan.
 */
function assignSupport(w: World, t: SimTeam): void {
  const c = w.owner;
  if (!c || c.side !== t.side || c.isGK) {
    for (const p of t.players) p.sup = 0;
    return;
  }
  const cx = c.x * t.dir;
  const cy = c.y * t.dir;
  const spots = supportSpots(cx, cy);
  const prev = t.players.map((p) => p.sup);
  for (const p of t.players) p.sup = 0;
  for (let k = 0; k < 3; k++) {
    let [sx, sy] = spots[k]!;
    sx = clamp(sx, -46, 48);
    sy = clamp(sy, -32, 32);
    if (sx > t.offsideX - 0.6) sx = Math.max(t.offsideX - 0.6, Math.min(sx, cx - 0.4));
    let best: SimPlayer | null = null;
    let bc = 19;
    for (let i = 0; i < t.players.length; i++) {
      const p = t.players[i]!;
      if (p === c || !p.active || p.isGK || p.sup > 0 || p.runUntil > w.time) continue;
      if (p.slot.pos === 'CB' && (k > 0 || cx > -8)) continue;
      // Penyerang tengah tetap mengancam kotak penalti kecuali bola di tengah.
      if (p.slot.pos === 'ST' && cx > 12 && Math.abs(cy) > 13) continue;
      let cost = dist(p.x * t.dir, p.y * t.dir, sx, sy) + Math.abs(p.slot.depthAtt - SUPPORT_DEPTH[k]!) * 9;
      if (prev[i] === k + 1) cost -= 4;
      if (cost < bc) {
        bc = cost;
        best = p;
      }
    }
    if (best) {
      best.sup = (k + 1) as 1 | 2 | 3;
      best.supX = sx;
      best.supY = sy;
    }
  }
}

/** Pembaruan taktik tim, dipanggil beberapa kali per detik. */
export function updateTeam(w: World, t: SimTeam): void {
  t.mentality = mentalityFor(w, t);
  t.offsideX = offsideLine(w, t);
  updateLines(w, t);
  let c1 = 99;
  let chaser: SimPlayer | null = null;
  if (!w.owner) {
    for (const p of t.players) {
      if (!p.active) {
        p.tBall = 99;
        continue;
      }
      computeIntercept(w, p);
      let c = p.tBall + Math.max(0, p.busyUntil - w.time) * 0.8;
      if (p === w.receiver) c -= 0.35;
      if (p === t.chaser) c -= 0.12;
      if (p.isGK) {
        const inBox = p.ix * t.dir < -PITCH.HALF_L + PITCH.BOX_DEPTH - 1 && Math.abs(p.iy) < PITCH.BOX_HALF_W - 1;
        c += inBox ? 0.1 : 1.6;
      }
      if (c < c1) {
        c1 = c;
        chaser = p;
      }
    }
  }
  t.chaser = chaser;
  assignSupport(w, t);
  if (w.possSide !== t.side || !w.owner) assignDefence(w, t);
  else {
    t.presser = null;
    t.second = null;
    for (const p of t.players) p.marking = null;
  }
}
