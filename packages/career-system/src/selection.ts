import {
  clamp, computeOverall, FORMATIONS, type FormationName, overallRaw, type PlayerRecord, type Position, positionFit, type SheetPlayer, type SquadRole,
} from '@nfc/shared';

export function isAvailable(p: PlayerRecord): boolean {
  return p.status === 'active' && !p.injury && p.suspendedMatches === 0;
}

/** Kekuatan pemain di sebuah posisi pada hari ini. */
export function slotRating(p: PlayerRecord, pos: Position): number {
  const fit = positionFit(p.position, pos, p.altPositions);
  // Atribut dinilai menurut posisi yang dimainkan, bukan posisi asal.
  const raw = Math.max(overallRaw(p.attributes, p.position) * fit, overallRaw(p.attributes, pos) * Math.min(1, fit + 0.04));
  return raw * (0.72 + 0.28 * clamp(p.fitness / 92, 0, 1)) * (0.985 + 0.03 * (p.morale / 100));
}

/** Prioritas penonton: makin lama menunggu, makin besar peluang menjadi starter. NPC tidak mendapat bonus. */
export function viewerPriority(p: PlayerRecord): number {
  if (!p.isViewer) return 0;
  const debut = p.appearances === 0 ? 10 : 0;
  return 7 + debut + Math.min(24, p.waited * 6);
}

export interface Selection {
  starters: PlayerRecord[];
  bench: PlayerRecord[];
}

/** Pilih sebelas pertama dan cadangan. Slot dengan kandidat terbaik paling langka diisi lebih dulu. */
export function selectSquad(players: readonly PlayerRecord[], formation: FormationName, benchSize = 9): Selection {
  const slots = FORMATIONS[formation];
  let pool = players.filter(isAvailable);
  // Skuad terlalu tipis: pemain cedera ringan ikut dimasukkan daripada bermain kurang orang.
  if (pool.length < 14) pool = players.filter((p) => p.status === 'active');
  const taken = new Set<string>();
  const picked: (PlayerRecord | null)[] = slots.map(() => null);
  const score = (p: PlayerRecord, pos: Position): number => slotRating(p, pos) + (positionFit(p.position, pos, p.altPositions) > 0.8 ? viewerPriority(p) : 0);

  const order = slots.map((s, i) => ({ i, pos: s.pos })).sort((a, b) => {
    const n = (q: Position): number => pool.filter((p) => positionFit(p.position, q, p.altPositions) >= 0.95).length;
    return n(a.pos) - n(b.pos) || a.i - b.i;
  });
  for (const { i, pos } of order) {
    let best: PlayerRecord | null = null;
    let bs = -1;
    for (const p of pool) {
      if (taken.has(p.id)) continue;
      const s = score(p, pos);
      if (s > bs || (s === bs && best && p.id < best.id)) {
        bs = s;
        best = p;
      }
    }
    if (best) {
      taken.add(best.id);
      picked[i] = best;
    }
  }
  const starters = picked.filter((p): p is PlayerRecord => p !== null);

  const rest = pool.filter((p) => !taken.has(p.id));
  const bench: PlayerRecord[] = [];
  const add = (f: (p: PlayerRecord) => boolean, n: number): void => {
    for (const p of rest.filter((q) => !bench.includes(q) && f(q)).sort((a, b) => viewerPriority(b) * 2 + b.overall - viewerPriority(a) * 2 - a.overall || (a.id < b.id ? -1 : 1)).slice(0, n)) bench.push(p);
  };
  add((p) => p.position === 'GK', 1);
  add((p) => p.isViewer && p.position !== 'GK', benchSize - 3);
  add((p) => ['CB', 'LB', 'RB'].includes(p.position), 2);
  add((p) => ['CDM', 'CM', 'CAM'].includes(p.position), 2);
  add((p) => ['LW', 'RW', 'ST'].includes(p.position), 2);
  add((p) => p.position !== 'GK', benchSize - bench.length);
  return { starters, bench: bench.slice(0, benchSize) };
}

export function toSheetPlayer(p: PlayerRecord): SheetPlayer {
  const attributes = { ...p.attributes };
  return {
    id: p.id, name: p.displayName, number: p.number, position: p.position, altPositions: p.altPositions, foot: p.foot, weakFoot: p.weakFoot,
    heightCm: p.heightCm, attributes, overall: computeOverall(attributes, p.position), fitness: p.fitness, morale: p.morale, isViewer: p.isViewer, look: p.look,
  };
}

/** Status skuad dari peringkat kekuatan di posisinya. */
export function rolesFor(players: readonly PlayerRecord[]): Map<string, SquadRole> {
  const out = new Map<string, SquadRole>();
  const sorted = [...players].sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  sorted.forEach((p, i) => {
    out.set(p.id, i < 4 ? 'key' : i < 12 ? 'starter' : i < 18 ? 'rotation' : p.age < 20 ? 'youth' : 'reserve');
  });
  return out;
}
