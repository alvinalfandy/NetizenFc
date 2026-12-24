import type { Position } from '@nfc/shared';
import type { SeasonAggregate } from '@nfc/database';

/** Empat angka musim ini yang paling relevan untuk posisi pemain. */
export function positionStats(pos: Position, s: SeasonAggregate | null): { label: string; value: string }[] {
  const apps = s?.apps ?? 0;
  const rating = apps ? (s?.avgRating ?? 0).toFixed(1) : '-';
  const base = [{ label: 'Main', value: String(apps) }];
  if (pos === 'GK') return [...base, { label: 'Clean sheet', value: String(s?.cleanSheets ?? 0) }, { label: 'Penyelamatan', value: String(s?.saves ?? 0) }, { label: 'Rating', value: rating }];
  return [...base, { label: 'Gol', value: String(s?.goals ?? 0) }, { label: 'Assist', value: String(s?.assists ?? 0) }, { label: 'Rating', value: rating }];
}
