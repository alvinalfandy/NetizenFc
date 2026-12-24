import { Rng } from '@nfc/shared';

export interface FixturePairing {
  /** 1..(2n-2) */
  matchday: number;
  home: string;
  away: string;
}

/**
 * Jadwal kompetisi penuh kandang-tandang dengan metode lingkaran.
 * Putaran kedua adalah cermin putaran pertama dengan tuan rumah ditukar.
 */
export function generateFixtures(clubIds: readonly string[], seed: string): FixturePairing[] {
  const n = clubIds.length;
  if (n < 2 || n % 2 !== 0) throw new Error(`Jumlah klub harus genap, diterima ${n}`);
  if (new Set(clubIds).size !== n) throw new Error('Id klub ganda pada jadwal');
  const rng = new Rng(`fixtures-${seed}`);
  const t = rng.shuffle([...clubIds]);
  const rounds = n - 1;
  const leg1: FixturePairing[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = i === 0 ? t[n - 1]! : t[(r + n - 1 - i) % (n - 1)]!;
      const b = t[(r + i) % (n - 1)]!;
      // Pola Berger: kandang dan tandang berselang-seling, paling banyak dua laga beruntun di tempat yang sama per putaran.
      const swap = i === 0 ? r % 2 === 1 : i % 2 === 1;
      leg1.push({ matchday: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
  }
  const leg2 = leg1.map((f) => ({ matchday: f.matchday + rounds, home: f.away, away: f.home }));
  return [...leg1, ...leg2];
}

export interface FixtureCheck {
  ok: boolean;
  errors: string[];
}

/** Validasi: setiap pasangan bertemu tepat dua kali (kandang dan tandang), satu laga per klub per matchday. */
export function validateFixtures(fixtures: readonly FixturePairing[], clubIds: readonly string[]): FixtureCheck {
  const errors: string[] = [];
  const n = clubIds.length;
  const seen = new Map<string, number>();
  const perDay = new Map<number, Set<string>>();
  for (const f of fixtures) {
    if (f.home === f.away) errors.push(`Klub melawan diri sendiri: ${f.home}`);
    const k = `${f.home}>${f.away}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
    const day = perDay.get(f.matchday) ?? new Set<string>();
    for (const c of [f.home, f.away]) {
      if (day.has(c)) errors.push(`Matchday ${f.matchday}: ${c} main lebih dari sekali`);
      day.add(c);
    }
    perDay.set(f.matchday, day);
  }
  for (const a of clubIds) {
    for (const b of clubIds) {
      if (a !== b && seen.get(`${a}>${b}`) !== 1) errors.push(`${a} vs ${b}: ${seen.get(`${a}>${b}`) ?? 0} laga kandang`);
    }
  }
  if (fixtures.length !== n * (n - 1)) errors.push(`Jumlah laga ${fixtures.length}, seharusnya ${n * (n - 1)}`);
  if (perDay.size !== 2 * (n - 1)) errors.push(`Jumlah matchday ${perDay.size}`);
  return { ok: errors.length === 0, errors };
}
