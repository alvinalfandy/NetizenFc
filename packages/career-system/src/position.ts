import { computeOverall, type PlayerRecord, type Position } from '@nfc/shared';
import { marketValue } from './economy.ts';

/** Posisi yang masuk akal dipelajari dari tiap posisi utama. Kiper dan pemain lapangan tidak pernah bertukar. */
export const RELATED: Record<Position, readonly Position[]> = {
  GK: [], CB: ['LB', 'RB', 'CDM'], LB: ['RB', 'LW', 'CB'], RB: ['LB', 'RW', 'CB'], CDM: ['CM', 'CB'], CM: ['CDM', 'CAM'], CAM: ['CM', 'LW', 'RW', 'ST'], LW: ['RW', 'CAM', 'ST'], RW: ['LW', 'CAM', 'ST'], ST: ['CAM', 'LW', 'RW'],
};

/** Laga yang dibutuhkan untuk membuka setiap posisi tambahan. */
export const MATCHES_PER_POSITION = 8;
export const MAX_ALT_POSITIONS = 3;

export type PositionRequest = { ok: true; learned: boolean } | { ok: false; reason: 'same' | 'keeper' | 'unrelated' | 'full' | 'experience'; matchesLeft: number };

/** Boleh atau tidaknya pindah posisi. Posisi alternatif yang sudah dikuasai selalu boleh. */
export function canChangePosition(p: PlayerRecord, to: Position): PositionRequest {
  const no = (reason: Extract<PositionRequest, { ok: false }>['reason'], matchesLeft = 0): PositionRequest => ({ ok: false, reason, matchesLeft });
  if (to === p.position) return no('same');
  if (to === 'GK' || p.position === 'GK') return no('keeper');
  if (p.altPositions.includes(to)) return { ok: true, learned: false };
  if (!RELATED[p.position].includes(to)) return no('unrelated');
  if (p.altPositions.length >= MAX_ALT_POSITIONS) return no('full');
  const need = p.altPositions.length * MATCHES_PER_POSITION;
  return p.appearances >= need ? { ok: true, learned: true } : no('experience', need - p.appearances);
}

/** Jadikan `to` posisi utama; posisi lama tetap dikuasai sebagai alternatif. Mengubah `p` di tempat. */
export function changePosition(p: PlayerRecord, to: Position): { from: Position; overallBefore: number; overallAfter: number } {
  const from = p.position;
  const overallBefore = p.overall;
  p.altPositions = [from, ...p.altPositions.filter((x) => x !== to && x !== from)];
  p.position = to;
  p.overall = computeOverall(p.attributes, to);
  p.marketValue = marketValue(p);
  return { from, overallBefore, overallAfter: p.overall };
}
