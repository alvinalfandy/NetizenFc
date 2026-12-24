import {
  ATTRIBUTE_KEYS, type AttributeKey, type Attributes, clamp, computeOverall, GK_KEYS, lerp, overallRaw, OVERALL_WEIGHTS,
  type PlayerLook, type Position, Rng,
} from '@nfc/shared';

const GK_SET = new Set<string>(GK_KEYS);

/** Kecenderungan bawaan per posisi di luar bobot overall, agar profil pemain terasa berbeda. */
const LEAN: Partial<Record<Position, Partial<Record<AttributeKey, number>>>> = {
  GK: { pace: -16, finishing: -34, dribbling: -26, crossing: -30, tackling: -30, longShots: -30, heading: -24, penalty: -18, freeKick: -24, vision: -8, passing: -10 },
  CB: { finishing: -22, dribbling: -14, crossing: -18, longShots: -16, freeKick: -18, pace: -4, agility: -8, vision: -10 },
  LB: { finishing: -16, heading: -8, longShots: -12, strength: -4 },
  RB: { finishing: -16, heading: -8, longShots: -12, strength: -4 },
  CDM: { finishing: -14, crossing: -10, pace: -5, dribbling: -6 },
  CM: { finishing: -7, heading: -6 },
  CAM: { tackling: -18, heading: -12, strength: -8 },
  LW: { tackling: -20, heading: -12, strength: -10, positioning: -4 },
  RW: { tackling: -20, heading: -12, strength: -10, positioning: -4 },
  ST: { tackling: -26, crossing: -12, passing: -7, vision: -6 },
};

/** Buat satu set atribut yang overall-nya tepat di sekitar target. */
export function generateAttributes(rng: Rng, pos: Position, target: number, spread = 6.5): Attributes {
  const a = {} as Attributes;
  const w = OVERALL_WEIGHTS[pos];
  const lean = LEAN[pos] ?? {};
  for (const k of ATTRIBUTE_KEYS) {
    if (GK_SET.has(k) && pos !== 'GK') {
      a[k] = rng.int(6, 18);
      continue;
    }
    const core = w[k] !== undefined;
    a[k] = clamp(target + (core ? 0 : -5) + (lean[k] ?? 0) + rng.gauss(0, spread), 8, 97);
  }
  return fitToOverall(a, pos, target);
}

/** Geser atribut inti sampai overall sama dengan target. */
export function fitToOverall(a: Attributes, pos: Position, target: number): Attributes {
  const w = OVERALL_WEIGHTS[pos];
  for (let i = 0; i < 8; i++) {
    const diff = target - overallRaw(a, pos);
    if (Math.abs(diff) < 0.2) break;
    for (const k in w) a[k as AttributeKey] = clamp(a[k as AttributeKey] + diff, 5, 98);
  }
  for (const k of ATTRIBUTE_KEYS) a[k] = Math.round(a[k]);
  return a;
}

export function randomLook(rng: Rng): PlayerLook {
  return { skin: rng.weighted([0, 1, 2, 3, 4, 5], (i) => [0.06, 0.16, 0.3, 0.28, 0.13, 0.07][i]!), hair: rng.int(0, 7), hairColor: rng.weighted([0, 1, 2, 3, 4], (i) => [0.72, 0.17, 0.05, 0.04, 0.02][i]!) };
}

export function heightFor(rng: Rng, pos: Position): number {
  const m: Record<Position, number> = { GK: 188, CB: 185, LB: 175, RB: 175, CDM: 179, CM: 176, CAM: 173, LW: 172, RW: 172, ST: 181 };
  return Math.round(clamp(rng.gauss(m[pos], 4.5), 160, 203));
}

/** Potensi NPC: makin muda, makin besar ruang berkembang. */
export function potentialFor(rng: Rng, overall: number, age: number): number {
  const room = lerp(20, 0, clamp((age - 17) / 11, 0, 1));
  return Math.round(clamp(overall + room * rng.range(0.25, 1.05), overall, 95));
}

export interface NpcSeed {
  position: Position;
  age: number;
  overall: number;
  potential: number;
  attributes: Attributes;
  foot: 'L' | 'R';
  weakFoot: number;
  heightCm: number;
  look: PlayerLook;
}

export function generateNpc(rng: Rng, position: Position, target: number, age: number): NpcSeed {
  const attributes = generateAttributes(rng, position, clamp(target, 35, 94));
  const overall = computeOverall(attributes, position);
  const leftish = position === 'LB' || position === 'LW';
  return {
    position,
    age,
    overall,
    potential: potentialFor(rng, overall, age),
    attributes,
    foot: rng.chance(leftish ? 0.72 : 0.2) ? 'L' : 'R',
    weakFoot: rng.weighted([1, 2, 3, 4, 5], (i) => [0.08, 0.27, 0.38, 0.2, 0.07][i - 1]!),
    heightCm: heightFor(rng, position),
    look: randomLook(rng),
  };
}
