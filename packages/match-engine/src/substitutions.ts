import { positionFit, PhaseCode, PITCH, dist, type SheetPlayer, type Side } from '@nfc/shared';
import { setJob, setTarget, type SimPlayer } from '@nfc/player-ai';
import type { MatchEngine } from './engine.ts';
import { createSimPlayer } from './player-factory.ts';
import { emptyPlayerStats } from './stats.ts';

export interface SubRequest {
  side: Side;
  /** null = pilih dari bangku cadangan. */
  in: SheetPlayer | null;
  outId: string | null;
  reason: 'tactical' | 'injury' | 'viewer' | 'keeper';
}

export interface PendingSub {
  side: Side;
  out: SimPlayer;
  in: SheetPlayer;
  started: number;
  reason: SubRequest['reason'];
}

export function queueSub(e: MatchEngine, r: SubRequest): void {
  // Cedera dan kiper didahulukan dari permintaan penonton.
  if (r.reason === 'injury' || r.reason === 'keeper') e.subQueue.unshift(r);
  else e.subQueue.push(r);
}

/** Sisa jatah pergantian, termasuk yang sedang berjalan. */
export function subsLeft(e: MatchEngine, side: Side): number {
  return e.config.maxSubs - e.w.teams[side].subsUsed - e.subs.filter((s) => s.side === side).length;
}

function usedIds(e: MatchEngine): Set<string> {
  const ids = new Set(e.stats.keys());
  for (const s of e.subs) ids.add(s.in.id);
  return ids;
}

function benchFor(e: MatchEngine, side: Side, slotPos: SimPlayer['slot']['pos']): SheetPlayer | null {
  const used = usedIds(e);
  let best: SheetPlayer | null = null;
  let bs = 0;
  for (const p of e.w.teams[side].sheet.bench) {
    if (used.has(p.id)) continue;
    if ((slotPos === 'GK') !== (p.position === 'GK')) continue;
    // Penonton di bangku cadangan diutamakan agar semua mendapat giliran tampil.
    const s = positionFit(p.position, slotPos, p.altPositions) * p.overall * (0.6 + 0.4 * (p.fitness / 100)) + (p.isViewer ? 14 : 0);
    if (s > bs) {
      bs = s;
      best = p;
    }
  }
  return best;
}

function pickOut(e: MatchEngine, side: Side, inc: SheetPlayer): SimPlayer | null {
  let best: SimPlayer | null = null;
  let bs = -99;
  for (const p of e.w.teams[side].players) {
    if (!p.active || e.subs.some((s) => s.out === p)) continue;
    if (p.isGK !== (inc.position === 'GK')) continue;
    const st = e.st(p);
    const s = positionFit(inc.position, p.slot.pos, inc.altPositions) * 12 - (p.sheet.isViewer ? 7 : 0) - p.stamina * 3 - st.rating * 0.5 - st.goals * 1.5;
    if (s > bs) {
      bs = s;
      best = p;
    }
  }
  return best;
}

/** Mulai pergantian yang sudah waktunya. true bila ada yang dimulai. */
export function planSubs(e: MatchEngine, side: Side, halfTime: boolean): boolean {
  const t = e.w.teams[side];
  let any = false;
  for (let i = 0; i < e.subQueue.length; i++) {
    const r = e.subQueue[i]!;
    if (r.side !== side) continue;
    if (subsLeft(e, side) <= 0) {
      e.subQueue.splice(i--, 1);
      if (r.reason === 'injury' && r.outId) leaveInjured(e, r.outId);
      continue;
    }
    e.subQueue.splice(i--, 1);
    let out: SimPlayer | null = r.outId ? (t.players.find((p) => p.id === r.outId && p.active) ?? null) : null;
    if (r.reason === 'keeper') out = t.players.filter((p) => p.active && !p.isGK).sort((a, b) => a.slot.depthDef - b.slot.depthDef || a.idx - b.idx).at(-1) ?? null;
    let inc = r.in;
    if (inc && usedIds(e).has(inc.id)) continue;
    if (!out && inc) out = pickOut(e, side, inc);
    if (out && !inc) inc = benchFor(e, side, out.slot.pos);
    if (!out || !inc) {
      if (r.reason === 'injury' && r.outId) leaveInjured(e, r.outId);
      continue;
    }
    start(e, side, out, inc, r.reason);
    any = true;
  }
  // Pergantian taktis: pemain lelah atau tampil buruk. Sisakan jatah untuk penonton baru.
  const m = e.w.minute;
  const reserve = m < 78 ? 2 : 0;
  if ((halfTime || m > 56) && m < 90 && subsLeft(e, side) > reserve && !any) {
    const chance = halfTime ? 0.22 : 0.42;
    if (e.rng.chance(chance)) {
      let out: SimPlayer | null = null;
      let bs = 0;
      for (const p of t.players) {
        if (!p.active || p.isGK || e.subs.some((s) => s.out === p)) continue;
        const played = e.st(p).minutes;
        const viewerFresh = p.sheet.isViewer && played < 45 ? 1.2 : 0;
        const s = (0.72 - p.stamina) * 3 + (6.3 - e.st(p).rating) * 0.5 - viewerFresh - (p.yellow ? -0.25 : 0);
        if (s > bs) {
          bs = s;
          out = p;
        }
      }
      const inc = out ? benchFor(e, side, out.slot.pos) : null;
      if (out && inc) {
        start(e, side, out, inc, 'tactical');
        any = true;
      }
    }
  }
  return any;
}

function leaveInjured(e: MatchEngine, id: string): void {
  const p = e.w.players.find((q) => q.id === id && q.active);
  if (!p) return;
  if (e.w.teams[p.side].players.filter((q) => q.active).length <= 8) return;
  e.closeMinutes(p);
  p.active = false;
  e.walkers.push(p);
}

function start(e: MatchEngine, side: Side, out: SimPlayer, inc: SheetPlayer, reason: SubRequest['reason']): void {
  e.subs.push({ side, out, in: inc, started: e.w.time, reason });
  setJob(e.w, out, 'walk');
  out.watchBall = false;
}

/** Pemain keluar berjalan ke garis samping terdekat, lalu penggantinya masuk dari titik itu. */
export function stepSubs(e: MatchEngine, instant = false): void {
  if (e.subs.length === 0) return;
  const w = e.w;
  for (let i = 0; i < e.subs.length; i++) {
    const s = e.subs[i]!;
    const o = s.out;
    if (!o.active) {
      e.subs.splice(i--, 1);
      continue;
    }
    const ty = (o.y >= 0 ? 1 : -1) * (PITCH.HALF_W + 1);
    if (!instant) {
      setTarget(o, o.x, ty, 6.2);
      if (w.time < o.busyUntil) continue;
      const there = Math.abs(o.y - ty) < 0.8;
      if (!there && w.time - s.started < 6.5) continue;
      if (e.phase === PhaseCode.Play && !there) continue;
    }
    swap(e, s, ty);
    e.subs.splice(i--, 1);
  }
}

function swap(e: MatchEngine, s: PendingSub, ty: number): void {
  const w = e.w;
  const t = w.teams[s.side];
  const o = s.out;
  e.closeMinutes(o);
  e.st(o).fitnessEnd = Math.round(o.stamina * 100);
  const p = createSimPlayer(s.in, s.side, o.idx, o.slot, e.config.homeAdvantage);
  const at = dist(o.x, o.y, o.x, ty) < 3 ? o.y : ty;
  p.x = o.x;
  p.y = at;
  p.facing = ty > 0 ? -Math.PI / 2 : Math.PI / 2;
  o.active = false;
  w.players[o.idx] = p;
  t.players[t.players.indexOf(o)] = p;
  t.subsUsed++;
  for (const q of w.players) if (q.marking === o) q.marking = null;
  if (t.presser === o) t.presser = null;
  if (t.second === o) t.second = null;
  if (t.chaser === o) t.chaser = null;
  if (w.receiver === o) w.receiver = null;
  if (w.lastTouch === o) w.lastTouch = p;
  if (e.lastPass && (e.lastPass.to === o || e.lastPass.from === o)) e.lastPass = null;
  if (e.restart) {
    const spot = e.restart.spotOf.get(o);
    if (spot) {
      spot.p = p;
      e.restart.spotOf.delete(o);
      e.restart.spotOf.set(p, spot);
    }
    if (e.restart.taker === o) e.restart.taker = p;
  }
  e.stats.set(p.id, emptyPlayerStats(s.in, s.side, p.slot.pos, p.slot.label, false));
  e.markEntered(p);
  e.stoppage += 18;
  e.emit('substitution', s.side, p, o, { detail: s.reason, value: o.idx });
}
