import { computeOverall, type Position, POSITIONS, Rng } from '@nfc/shared';
import { generateAttributes, heightFor, randomLook, type NpcSeed } from './generator.ts';

/** Kemampuan awal semua penonton sama rata: total dibatasi, yang berbeda hanya sebarannya. */
export const ROOKIE = { overallMin: 57, overallMax: 61, potentialMin: 78, potentialMax: 94, age: 17 } as const;

const ALT: Record<Position, Position[]> = {
  GK: [], CB: ['CDM'], LB: ['LW'], RB: ['RW'], CDM: ['CM'], CM: ['CDM', 'CAM'], CAM: ['CM', 'ST'], LW: ['RW', 'ST'], RW: ['LW', 'ST'], ST: ['CAM'],
};

/** Karakter penonton baru. Deterministik terhadap seed sehingga pendaftaran ganda tidak menghasilkan karakter berbeda. */
export function createRookie(seed: string, position: Position): NpcSeed & { altPositions: Position[] } {
  const rng = new Rng(`rookie-${seed}`);
  const target = rng.int(ROOKIE.overallMin, ROOKIE.overallMax);
  const attributes = generateAttributes(rng, position, target, 7);
  // Potensi condong ke tengah; kombinasi overall awal rendah mendapat potensi lebih tinggi.
  const roll = (rng.next() + rng.next()) / 2;
  const potential = Math.round(ROOKIE.potentialMin + (ROOKIE.potentialMax - ROOKIE.potentialMin) * roll) + (ROOKIE.overallMax - target > 2 ? 1 : 0);
  return {
    position,
    age: ROOKIE.age,
    overall: computeOverall(attributes, position),
    potential,
    attributes,
    foot: rng.chance(position === 'LB' || position === 'LW' ? 0.7 : 0.2) ? 'L' : 'R',
    weakFoot: rng.int(2, 4),
    heightCm: heightFor(rng, position),
    look: randomLook(rng),
    altPositions: rng.chance(0.65) && ALT[position].length > 0 ? [rng.pick(ALT[position])] : [],
  };
}

/** Terjemahkan masukan penonton (ST, kiper, bek kiri, dst.) menjadi posisi resmi. */
export function parsePosition(text: string): Position | null {
  const q = text.trim().toUpperCase();
  if ((POSITIONS as readonly string[]).includes(q)) return q as Position;
  const map: Record<string, Position> = {
    KIPER: 'GK', PENJAGA: 'GK', GOALKEEPER: 'GK', BEK: 'CB', STOPPER: 'CB', DEFENDER: 'CB', 'BEK TENGAH': 'CB', 'BEK KIRI': 'LB', 'BEK KANAN': 'RB',
    LWB: 'LB', RWB: 'RB', DM: 'CDM', DMF: 'CDM', GELANDANG: 'CM', MID: 'CM', MF: 'CM', CMF: 'CM', AM: 'CAM', AMF: 'CAM', PLAYMAKER: 'CAM',
    LM: 'LW', RM: 'RW', LWF: 'LW', RWF: 'RW', SAYAP: 'RW', WINGER: 'RW', 'SAYAP KIRI': 'LW', 'SAYAP KANAN': 'RW',
    CF: 'ST', FW: 'ST', STRIKER: 'ST', PENYERANG: 'ST', BOMBER: 'ST',
  };
  return map[q] ?? null;
}
