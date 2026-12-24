import { clamp, type PlayerRecord } from '@nfc/shared';

/** Nilai pasar virtual dari overall, potensi, usia, dan performa. */
export function marketValue(p: Pick<PlayerRecord, 'overall' | 'potential' | 'age'>, avgRating = 6.7, goals = 0): number {
  // Eksponensial terhadap overall: 58 sekitar €66K, 70 sekitar €1M, 80 sekitar €9M, 90 sekitar €80M (sebelum faktor usia).
  const base = 11_200 * Math.exp((p.overall - 50) * 0.222);
  const room = Math.max(0, p.potential - p.overall);
  const youth = p.age < 24 ? 1 + room * 0.045 * clamp((24 - p.age) / 6, 0.2, 1.1) : 1 + room * 0.012;
  const old = p.age > 29 ? Math.max(0.08, 1 - (p.age - 29) * 0.13) : 1;
  const form = clamp(1 + (avgRating - 6.7) * 0.28 + goals * 0.008, 0.7, 1.6);
  return roundMoney(base * youth * old * form);
}

/** Gaji virtual per musim. */
export function wageFor(value: number, reputation: number): number {
  return roundMoney(clamp(value * 0.085 * (0.75 + reputation / 200), 8_000, 14_000_000));
}

export function roundMoney(v: number): number {
  if (v >= 1e7) return Math.round(v / 5e5) * 5e5;
  if (v >= 1e6) return Math.round(v / 1e5) * 1e5;
  if (v >= 1e5) return Math.round(v / 1e4) * 1e4;
  return Math.max(1000, Math.round(v / 1e3) * 1e3);
}
