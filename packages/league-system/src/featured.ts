import { isDerby } from './clubs.ts';
import { type StandingRow, titleContext } from './standings.ts';

export interface FeaturedCandidate {
  fixtureId: string;
  home: string;
  away: string;
  /** Pemain penonton yang akan tampil atau duduk di bangku cadangan. */
  viewers: { active: boolean; matchesWaited: number; debut: boolean }[];
}

export interface FeaturedScore {
  fixtureId: string;
  score: number;
  reasons: string[];
}

/**
 * Nilai kelayakan siaran. Pemain penonton yang belum tampil dan paling lama menunggu
 * mendapat bobot terbesar, lalu derby, papan atas, dan laga penentu gelar.
 */
export function scoreFeatured(c: FeaturedCandidate, table: readonly StandingRow[], matchday: number, total: number): FeaturedScore {
  const reasons: string[] = [];
  let score = 0;
  let debut = 0;
  for (const v of c.viewers) {
    score += v.active ? 12 : 3;
    score += Math.min(30, v.matchesWaited * 5);
    if (v.debut) {
      score += 18;
      debut++;
    }
  }
  if (c.viewers.length > 0) reasons.push(`${c.viewers.length} pemain penonton`);
  if (debut > 0) reasons.push(`${debut} debut`);
  if (isDerby(c.home, c.away)) {
    score += 14;
    reasons.push('Derby');
  }
  const ctx = titleContext(table, matchday, total);
  if (ctx.topClash(c.home, c.away)) {
    score += 16;
    reasons.push('Papan atas');
  }
  if (ctx.clinchers.includes(c.home) || ctx.clinchers.includes(c.away)) {
    score += 28;
    reasons.push('Penentu gelar');
  }
  const rank = new Map(table.map((r) => [r.clubId, r.rank]));
  score += Math.max(0, 10 - ((rank.get(c.home) ?? 10) + (rank.get(c.away) ?? 10)) / 2) * 0.6;
  return { fixtureId: c.fixtureId, score, reasons };
}

export function pickFeatured(cands: readonly FeaturedCandidate[], table: readonly StandingRow[], matchday: number, total: number): FeaturedScore | null {
  let best: FeaturedScore | null = null;
  for (const c of cands) {
    const s = scoreFeatured(c, table, matchday, total);
    if (!best || s.score > best.score || (s.score === best.score && s.fixtureId < best.fixtureId)) best = s;
  }
  return best;
}
