import {
  ATTRIBUTE_KEYS, type AttributeKey, type Attributes, type CareerConfig, clamp, computeOverall, GK_KEYS, lerp, OVERALL_WEIGHTS, PHYSICAL_KEYS,
  type PlayerMatchStats, type PlayerRecord, type Rng, round,
} from '@nfc/shared';
import { marketValue } from './economy.ts';

const GK_SET = new Set<string>(GK_KEYS);
const PHYS_SET = new Set<string>(PHYSICAL_KEYS);

/** XP kumulatif yang dibutuhkan untuk sebuah level. */
export function xpForLevel(level: number): number {
  return Math.round(120 * (level - 1) + 38 * (level - 1) * (level - 1));
}
export function levelFromXp(xp: number): number {
  let l = 1;
  while (l < 99 && xp >= xpForLevel(l + 1)) l++;
  return l;
}

export function matchXp(s: PlayerMatchStats, won: boolean, drawn: boolean, motm: boolean): number {
  if (s.minutes <= 0) return 0;
  const base = 22 * (s.minutes / 90) + 14 * Math.max(0, s.rating - 5.5);
  return Math.round(base + s.goals * 18 + s.assists * 12 + s.saves * 3 + (won ? 14 : drawn ? 5 : 0) + (motm ? 25 : 0));
}

/** Faktor belajar menurut usia: puncak di bawah 21, habis di sekitar 30. */
export function ageGrowth(age: number): number {
  if (age <= 19) return 1.15;
  if (age <= 23) return lerp(1.15, 0.75, (age - 19) / 4);
  if (age <= 30) return lerp(0.75, 0.08, (age - 23) / 7);
  return 0;
}

/** Atribut yang ikut terasah oleh apa yang benar-benar dilakukan pemain di laga. */
function learnedFrom(s: PlayerMatchStats): Partial<Record<AttributeKey, number>> {
  const n = s.minutes / 90;
  return {
    finishing: s.goals * 0.9 + s.shotsOnTarget * 0.25,
    composure: s.goals * 0.4 + n * 0.15,
    longShots: s.shots * 0.12,
    passing: s.passesCompleted * 0.04,
    vision: s.keyPasses * 0.35 + s.assists * 0.6,
    crossing: s.crossesCompleted * 0.5 + s.crosses * 0.08,
    dribbling: s.dribblesWon * 0.3,
    firstTouch: s.touches * 0.02,
    tackling: s.tacklesWon * 0.35,
    anticipation: s.interceptions * 0.35 + s.recoveries * 0.06,
    positioning: s.blocks * 0.3 + s.interceptions * 0.12 + n * 0.1,
    heading: s.aerialsWon * 0.3,
    strength: s.aerials * 0.08,
    stamina: n * 0.35,
    workRate: n * 0.15,
    reflexes: s.saves * 0.5,
    diving: s.saves * 0.4,
    handling: s.saves * 0.35,
    oneOnOne: s.saves * 0.25,
    distribution: s.passesCompleted * 0.03,
  };
}

export interface GrowthResult {
  overallBefore: number;
  overallAfter: number;
  /** Atribut yang angka tampilannya naik atau turun. */
  changes: { key: AttributeKey; from: number; to: number }[];
}

/** Sebarkan sejumlah poin overall ke atribut. Mengubah `a` di tempat. */
function distribute(a: Attributes, p: PlayerRecord, points: number, extra: Partial<Record<AttributeKey, number>>): void {
  const w = OVERALL_WEIGHTS[p.position];
  let total = 0;
  const share: [AttributeKey, number][] = [];
  for (const k of ATTRIBUTE_KEYS) {
    if (GK_SET.has(k) && p.position !== 'GK') continue;
    let v = (w[k] ?? 0) * 6 + 0.12 + (extra[k] ?? 0);
    if (p.trainingFocus === k) v += 1.1;
    // Fisik lebih sulit ditingkatkan daripada teknik.
    if (PHYS_SET.has(k)) v *= 0.7;
    // Makin tinggi, makin lambat.
    v *= clamp((99 - a[k]) / 35, 0.05, 1);
    share.push([k, v]);
    total += v * (w[k] ?? 0);
  }
  if (total <= 0) return;
  // Skala agar kenaikan overall sama dengan `points`.
  const f = points / total;
  for (const [k, v] of share) a[k] = round(clamp(a[k] + v * f, 1, 99), 3);
}

export interface MatchProgressContext {
  config: CareerConfig;
  academy: number;
  won: boolean;
  drawn: boolean;
  motm: boolean;
  rng: Rng;
}

/** Terapkan hasil satu pertandingan ke catatan pemain. Mengubah `p` di tempat. */
export function applyMatch(p: PlayerRecord, s: PlayerMatchStats, ctx: MatchProgressContext): GrowthResult {
  const before = computeOverall(p.attributes, p.position);
  const old = { ...p.attributes };
  if (s.minutes > 0) {
    const gap = Math.max(0, p.potential - before);
    const perf = clamp(0.55 + (s.rating - 5.6) * 0.42, 0.25, 2);
    const mins = Math.sqrt(clamp(s.minutes / 90, 0, 1));
    const env = (0.8 + ctx.academy * 0.02) * (0.85 + 0.3 * (p.morale / 100));
    const pts = 0.0125 * Math.pow(gap, 0.8) * ageGrowth(p.age) * perf * mins * env * ctx.config.growth;
    if (pts > 0) distribute(p.attributes, p, pts, learnedFrom(s));
    p.xp += matchXp(s, ctx.won, ctx.drawn, ctx.motm);
    p.level = levelFromXp(p.xp);
    p.appearances++;
    p.waited = 0;
    p.fitness = clamp(s.fitnessEnd, 20, 100);
  }
  const mood = (ctx.won ? 3.5 : ctx.drawn ? 0.3 : -3) + (s.minutes > 0 ? (s.rating - 6.5) * 3 : -1.2) + (ctx.motm ? 4 : 0);
  p.morale = round(clamp(p.morale + mood, 10, 100), 1);
  if (s.injured && !p.injury) p.injury = rollInjury(ctx.rng);
  if (s.red > 0) p.suspendedMatches = Math.max(p.suspendedMatches, 1);
  p.overall = computeOverall(p.attributes, p.position);
  p.marketValue = marketValue(p, s.minutes > 0 ? s.rating : 6.5);
  return { overallBefore: before, overallAfter: p.overall, changes: diff(old, p.attributes) };
}

function diff(a: Attributes, b: Attributes): GrowthResult['changes'] {
  const out: GrowthResult['changes'] = [];
  for (const k of ATTRIBUTE_KEYS) {
    const from = Math.round(a[k]);
    const to = Math.round(b[k]);
    if (from !== to) out.push({ key: k, from, to });
  }
  return out;
}

const INJURIES: readonly [string, number, number, number][] = [
  ['Memar paha', 1, 2, 5],
  ['Keseleo engkel', 2, 4, 4],
  ['Tarikan hamstring', 3, 5, 3],
  ['Cedera pangkal paha', 3, 6, 2],
  ['Cedera lutut', 6, 10, 1],
];

export function rollInjury(rng: Rng): { name: string; matches: number } {
  const [name, lo, hi] = rng.weighted(INJURIES, (i) => i[3]);
  return { name, matches: rng.int(lo, hi) };
}

export interface TrainingResult extends GrowthResult {
  focus: AttributeKey;
  gain: number;
}

/** Sesi latihan dari perintah !latihan: kenaikan kecil di satu atribut, dibatasi potensi. */
export function train(p: PlayerRecord, focus: AttributeKey, config: CareerConfig, academy: number, rng: Rng): TrainingResult {
  const before = computeOverall(p.attributes, p.position);
  const old = { ...p.attributes };
  const cap = p.potential + 6;
  const cur = p.attributes[focus];
  const gain = Math.max(0, 0.34 * rng.range(0.7, 1.3) * Math.max(0.12, ageGrowth(p.age)) * (0.8 + academy * 0.02) * config.growth * clamp((cap - cur) / 18, 0, 1));
  p.attributes[focus] = round(clamp(cur + gain, 1, 99), 3);
  p.trainingFocus = focus;
  p.xp += 8;
  p.level = levelFromXp(p.xp);
  p.fitness = clamp(p.fitness - 2, 20, 100);
  p.overall = computeOverall(p.attributes, p.position);
  p.marketValue = marketValue(p);
  return { focus, gain: round(p.attributes[focus] - cur, 2), overallBefore: before, overallAfter: p.overall, changes: diff(old, p.attributes) };
}

/** Pemulihan antar-matchday: kebugaran, cedera, dan skorsing. Mengembalikan true bila baru sembuh. */
export function recover(p: PlayerRecord): boolean {
  p.fitness = round(clamp(p.fitness + 17 + p.attributes.stamina * 0.16, 0, 100), 1);
  // Moral kembali perlahan ke netral.
  p.morale = round(p.morale + (58 - p.morale) * 0.04, 1);
  if (p.suspendedMatches > 0) p.suspendedMatches--;
  if (p.injury) {
    p.injury.matches--;
    if (p.injury.matches <= 0) {
      p.injury = null;
      return true;
    }
  }
  return false;
}

/** Pergantian musim: bertambah usia dan penurunan fisik di usia tua. */
export function ageOneSeason(p: PlayerRecord, config: CareerConfig): void {
  p.age = round(p.age + config.yearsPerSeason, 3);
  if (p.age > 30) {
    const sev = (p.age - 30) * 0.85 * config.yearsPerSeason * config.decline;
    for (const k of ATTRIBUTE_KEYS) {
      if (GK_SET.has(k) && p.position !== 'GK') continue;
      const phys = PHYS_SET.has(k);
      // Kiper menua lebih lambat; kecerdasan bermain bertahan paling lama.
      const rate = (phys ? 1.35 : k === 'vision' || k === 'leadership' || k === 'composure' ? 0.1 : 0.5) * (p.position === 'GK' ? 0.55 : 1);
      p.attributes[k] = round(clamp(p.attributes[k] - sev * rate, 1, 99), 3);
    }
    p.potential = Math.min(p.potential, computeOverall(p.attributes, p.position));
  }
  p.overall = computeOverall(p.attributes, p.position);
  p.marketValue = marketValue(p);
}

/** Peluang pensiun di akhir musim. Pemain penonton dilindungi oleh jumlah laga minimum. */
export function shouldRetire(p: PlayerRecord, config: CareerConfig, rng: Rng): boolean {
  if (p.age < config.retireAge) return false;
  if (p.isViewer && p.appearances < config.minAppearancesBeforeRetire) return false;
  const over = p.age - config.retireAge;
  const pr = clamp((0.1 + over * 0.16 + Math.max(0, 62 - p.overall) * 0.02) * Math.min(1, config.yearsPerSeason * 2), 0, 0.9);
  return p.age >= config.retireAge + 6 || rng.chance(pr);
}

/** Skor legenda untuk Hall of Fame. */
export function legacyScore(c: { appearances: number; goals: number; assists: number; motm: number; awards: number; titles: number; cleanSheets: number }): number {
  return Math.round(c.appearances * 0.5 + c.goals * 2 + c.assists * 1.4 + c.cleanSheets * 2 + c.motm * 5 + c.awards * 18 + c.titles * 15);
}
export const HALL_OF_FAME_SCORE = 420;
