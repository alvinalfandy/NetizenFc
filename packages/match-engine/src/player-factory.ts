import { type Attributes, ATTRIBUTE_KEYS, clamp, clamp01, type FormationSlot, GK_KEYS, lerp, MENTAL_KEYS, positionFit, type SheetPlayer, type Side, TECHNICAL_KEYS } from '@nfc/shared';
import type { SimPlayer } from '@nfc/player-ai';

const HOME_KEYS = [...TECHNICAL_KEYS, ...MENTAL_KEYS, ...GK_KEYS] as const;

/** Atribut 1..100 menjadi 0..1 setelah kecocokan posisi dan moral diterapkan. */
export function normalizeAttributes(p: SheetPlayer, slot: FormationSlot): Attributes {
  const fit = positionFit(p.position, slot.pos, p.altPositions);
  const morale = 0.97 + 0.06 * clamp01(p.morale / 100);
  const out = {} as Attributes;
  for (const k of ATTRIBUTE_KEYS) out[k] = clamp01((p.attributes[k] * fit * morale - 22) / 72);
  return out;
}

/** `homeAdvantage` 0..1 dari pengaturan laga. Hanya tuan rumah (sisi 0) yang mendapatkannya, termasuk pemain penggantinya. */
export function createSimPlayer(sheet: SheetPlayer, side: Side, idx: number, slot: FormationSlot, homeAdvantage: number): SimPlayer {
  const a = normalizeAttributes(sheet, slot);
  const homeBoost = side === 0 ? homeAdvantage * 0.1 : 0;
  if (homeBoost !== 0) {
    // Bermain di kandang: sedikit lebih tenang dan yakin di semua keputusan, paling terasa di ketenangan dan etos kerja.
    for (const k of HOME_KEYS) a[k] = clamp01(a[k] + homeBoost * (k === 'composure' || k === 'workRate' ? 1 : 0.6));
  }
  const isGK = slot.pos === 'GK';
  return {
    sheet,
    id: sheet.id,
    side,
    idx,
    slot,
    a,
    isGK,
    active: true,
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    facing: side === 0 ? 0 : Math.PI,
    speed: 0,
    vmax: isGK ? lerp(6.4, 7.9, a.pace) : lerp(7.1, 9.35, a.pace),
    accel: lerp(4.3, 7.2, a.acceleration),
    decel: lerp(8, 11, a.balance),
    turn: lerp(7.5, 12.5, a.agility),
    react: lerp(0.34, 0.17, clamp01(a.anticipation * 0.6 + a.decisions * 0.4)),
    stamina: clamp(sheet.fitness / 100, 0.35, 1),
    tx: 0, ty: 0, pace: 0,
    watchBall: true,
    job: 'shape',
    jobSince: 0,
    nextThink: 0,
    busyUntil: 0,
    noTouchUntil: 0,
    tackleCooldown: 0,
    runUntil: 0, runX: 0, runY: 0,
    nextRunCheck: 0,
    sup: 0, supX: 0, supY: 0,
    marking: null,
    lapseUntil: 0,
    nextLapse: 0,
    tBall: 99,
    ix: 0, iy: 0,
    anim: 0,
    animTick: 0,
    yellow: 0,
    sentOff: false,
    injured: false,
    ctrlSince: 0,
    dribX: side === 0 ? 1 : -1,
    dribY: 0,
  };
}
