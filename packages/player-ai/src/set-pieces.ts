import { clamp, dist, PITCH, type Side } from '@nfc/shared';
import type { SimPlayer, SimTeam, World } from './types.ts';

export type RestartType = 'kickoff' | 'throw' | 'goalkick' | 'corner' | 'freekick' | 'penalty';

export interface RestartInfo {
  type: RestartType;
  side: Side;
  /** Titik bola, koordinat dunia. */
  x: number;
  y: number;
  taker: SimPlayer;
  /** Tendangan bebas langsung ke gawang. */
  direct: boolean;
}

export interface Spot {
  p: SimPlayer;
  x: number;
  y: number;
}

/** Pemain non-kiper aktif, urut menurut skor. */
function sorted(t: SimTeam, score: (p: SimPlayer) => number, exclude: SimPlayer | null = null): SimPlayer[] {
  return t.players
    .filter((p) => p.active && !p.isGK && p !== exclude)
    .map((p) => ({ p, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.p.idx - b.p.idx)
    .map((e) => e.p);
}

function put(out: Spot[], t: SimTeam, p: SimPlayer | undefined, tsx: number, tsy: number): void {
  if (p) out.push({ p, x: tsx * t.dir, y: tsy * t.dir });
}

/** Posisi awal kick-off untuk kedua tim. */
export function kickoffSpots(w: World, r: RestartInfo): Spot[] {
  const out: Spot[] = [];
  for (const t of w.teams) {
    const attacking = t.side === r.side;
    for (const p of t.players) {
      if (!p.active) continue;
      if (p.isGK) {
        put(out, t, p, -48.5, 0);
        continue;
      }
      if (p === r.taker) {
        put(out, t, p, -0.55, 0);
        continue;
      }
      const s = p.slot;
      let x = -36 + s.depthDef * 34;
      let y = s.y * 0.95;
      if (!attacking) {
        const d = Math.sqrt(x * x + y * y);
        if (d < PITCH.CIRCLE_R + 1) {
          x = -Math.sqrt(Math.max(0, (PITCH.CIRCLE_R + 1.2) ** 2 - Math.min(y * y, 90)));
        }
      } else if (s.depthDef > 0.9 && Math.abs(y) < 9) {
        x = -1.2;
        y = y >= 0 ? 6 : -6;
      }
      put(out, t, p, Math.min(x, -0.7), clamp(y, -30, 30));
    }
  }
  return out;
}

/** Posisi untuk sepak pojok, tendangan bebas dekat, dan penalti. Situasi lain memakai AI biasa. */
export function setPieceSpots(w: World, r: RestartInfo): Spot[] | null {
  if (r.type === 'kickoff') return kickoffSpots(w, r);
  if (r.type === 'corner') return cornerSpots(w, r);
  if (r.type === 'penalty') return penaltySpots(w, r);
  if (r.type === 'freekick' && r.direct) return freeKickSpots(w, r);
  return null;
}

function cornerSpots(w: World, r: RestartInfo): Spot[] {
  const out: Spot[] = [];
  const att = w.teams[r.side]!;
  const def = w.teams[(1 - r.side) as Side]!;
  const sgn = r.y * att.dir >= 0 ? 1 : -1;
  const allIn = att.mentality > 0.85;
  const heads = sorted(att, (p) => p.a.heading * 1.2 + p.a.jumping * 0.5 + p.sheet.heightCm * 0.006 + (p.slot.pos === 'CB' || p.slot.pos === 'ST' ? 0.25 : 0), r.taker);
  const jx = (): number => w.rng.range(-0.8, 0.8);
  put(out, att, heads[0], 46.6 + jx(), -sgn * 3.4 + jx());
  put(out, att, heads[1], 47.4 + jx(), sgn * 3.2 + jx());
  put(out, att, heads[2], 44.2 + jx(), jx());
  put(out, att, heads[3], 41.2 + jx(), -sgn * 6 + jx());
  put(out, att, heads[4], 42 + jx(), sgn * 6.4 + jx());
  const rest = heads.slice(5).sort((a, b) => b.slot.depthAtt - a.slot.depthAtt || a.idx - b.idx);
  put(out, att, rest[0], 33.5, sgn * 2);
  put(out, att, rest[1], 44, sgn * 25);
  put(out, att, rest[2], allIn ? 39 : 8, 7);
  put(out, att, rest[3], allIn ? 36 : 4, -7);
  const agk = att.players[0]!;
  if (agk.active) {
    // Menit akhir dan tertinggal satu gol: kiper ikut menyerang.
    if (keeperUp(w, att)) put(out, att, agk, 43, -sgn * 1.5);
    else put(out, att, agk, -38, 0);
  }
  put(out, att, r.taker, 52.7, sgn * 34.5);

  const dsgn = -sgn;
  const dgk = def.players[0]!;
  if (dgk.active) put(out, def, dgk, -51.4, dsgn * 0.4);
  const ds = sorted(def, (p) => p.a.heading + p.a.tackling * 0.4 + (p.slot.depthDef < 0.2 ? 0.3 : 0));
  put(out, def, ds[0], -48.4, 0);
  put(out, def, ds[1], -48.2, dsgn * 3.8);
  put(out, def, ds[2], -47.6, -dsgn * 3.9);
  // Sisanya menjaga penyerang di kotak penalti dari sisi gawang.
  const marks = [heads[0], heads[2], heads[3], heads[4], rest[0]];
  for (let i = 0; i < marks.length; i++) {
    const m = out.find((s) => s.p === marks[i]);
    const d = ds[3 + i];
    if (m && d) out.push({ p: d, x: m.x + att.dir * 1.0, y: m.y * 0.94 });
  }
  put(out, def, ds[8], -20, -dsgn * 6);
  put(out, def, ds[9], -14, dsgn * 8);
  return out;
}

export function keeperUp(w: World, t: SimTeam): boolean {
  return w.minute >= 89 && w.score[(1 - t.side) as Side]! - w.score[t.side]! === 1;
}

function penaltySpots(w: World, r: RestartInfo): Spot[] {
  const out: Spot[] = [];
  const att = w.teams[r.side]!;
  const def = w.teams[(1 - r.side) as Side]!;
  put(out, att, r.taker, PITCH.HALF_L - PITCH.SPOT - 3.2, 1.2);
  const agk = att.players[0]!;
  if (agk.active) put(out, att, agk, -40, 0);
  const dgk = def.players[0]!;
  if (dgk.active) put(out, def, dgk, -PITCH.HALF_L + 0.15, 0);
  const a = sorted(att, (p) => p.slot.depthAtt, r.taker);
  const d = sorted(def, (p) => 1 - p.slot.depthDef);
  const ring = [-15, -10, -5.4, 5.4, 10, 15];
  for (let i = 0; i < a.length; i++) {
    if (i < 6) put(out, att, a[i], 34.6 - (i % 2) * 0.9, ring[i]!);
    else put(out, att, a[i], 6, (i - 7.5) * 14);
  }
  for (let i = 0; i < d.length; i++) {
    if (i < 6) put(out, def, d[i], -34.9 + (i % 2) * 0.8, ring[i]! + 2.4);
    else put(out, def, d[i], -26, (i - 7.5) * 9);
  }
  return out;
}

function freeKickSpots(w: World, r: RestartInfo): Spot[] {
  const out: Spot[] = [];
  const att = w.teams[r.side]!;
  const def = w.teams[(1 - r.side) as Side]!;
  const fx = r.x * att.dir;
  const fy = r.y * att.dir;
  const D = dist(fx, fy, PITCH.HALF_L, 0);
  // Pagar betis menutup sisi dekat gawang pada jarak 9,15 m.
  const near = fy >= 0 ? 1 : -1;
  const aimY = near * (PITCH.GOAL_HALF_W - 1.3);
  const gx = PITCH.HALF_L - fx;
  const gy = aimY - fy;
  const gl = Math.sqrt(gx * gx + gy * gy) || 1;
  const ux = gx / gl;
  const uy = gy / gl;
  const wx = fx + ux * PITCH.CIRCLE_R;
  const wy = fy + uy * PITCH.CIRCLE_R;
  const central = Math.abs(fy) < 14;
  const n = D < 22 ? (central ? 5 : 4) : central ? 4 : 3;
  const wall = sorted(def, (p) => p.sheet.heightCm * 0.01 + p.slot.depthDef * 0.8);
  for (let i = 0; i < n && i < wall.length; i++) {
    const o = (i - (n - 1) / 2) * 0.62;
    // Ruang tim bertahan adalah cermin ruang tim menyerang.
    out.push({ p: wall[i]!, x: (wx - uy * o) * att.dir, y: (wy + ux * o) * att.dir });
  }
  const dgk = def.players[0]!;
  if (dgk.active) out.push({ p: dgk, x: (PITCH.HALF_L - 0.7) * att.dir, y: -near * 0.9 * att.dir });
  const lineX = Math.min(PITCH.HALF_L - 9, Math.max(fx + 7.5, 38));
  const ys = [-10, -5, 0, 5, 10, 15];
  const a = sorted(att, (p) => p.a.heading + p.slot.depthAtt * 0.5, r.taker);
  for (let i = 0; i < a.length; i++) {
    if (i < 5) put(out, att, a[i], lineX - 0.6, ys[i]! + near * 1.5);
    else if (i < 7) put(out, att, a[i], Math.min(fx + 2, 34), (i === 5 ? 1 : -1) * 12);
    else put(out, att, a[i], 6, (i - 8) * 12);
  }
  const rest = wall.slice(n);
  for (let i = 0; i < rest.length; i++) {
    out.push({ p: rest[i]!, x: (lineX + 0.6) * att.dir, y: (ys[i % 6]! + near * 1.5 + 0.8) * att.dir });
  }
  put(out, att, r.taker, fx - ux * 2.6, fy - uy * 2.6);
  const agk = att.players[0]!;
  if (agk.active) put(out, att, agk, -38, 0);
  return out;
}
