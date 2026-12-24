import type { Position } from './attributes.ts';

export const FORMATION_NAMES = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '3-4-3', '5-3-2'] as const;
export type FormationName = (typeof FORMATION_NAMES)[number];

export const PLAY_STYLES = ['possession', 'counter', 'high-press', 'low-block', 'balanced'] as const;
export type PlayStyle = (typeof PLAY_STYLES)[number];

export const STYLE_LABELS: Record<PlayStyle, string> = {
  possession: 'Penguasaan bola',
  counter: 'Serangan balik',
  'high-press': 'Tekanan tinggi',
  'low-block': 'Blok rendah',
  balanced: 'Seimbang',
};

/**
 * Satu slot formasi dalam ruang tim: tim selalu menyerang ke +x, sisi kiri tim = +y.
 * depthAtt/depthDef: 0 = garis bek, 1 = garis depan, saat menyerang/bertahan.
 */
export interface FormationSlot {
  label: string;
  pos: Position;
  /** Posisi lateral dasar dalam meter. */
  y: number;
  depthAtt: number;
  depthDef: number;
}

const gk: FormationSlot = { label: 'GK', pos: 'GK', y: 0, depthAtt: 0, depthDef: 0 };
const s = (label: string, pos: Position, y: number, depthAtt: number, depthDef: number): FormationSlot => ({
  label, pos, y, depthAtt, depthDef,
});

export const FORMATIONS: Record<FormationName, readonly FormationSlot[]> = {
  '4-3-3': [
    gk,
    s('LB', 'LB', 25, 0.45, 0.03), s('LCB', 'CB', 8.5, 0.0, 0.0), s('RCB', 'CB', -8.5, 0.0, 0.0), s('RB', 'RB', -25, 0.45, 0.03),
    s('CDM', 'CDM', 0, 0.3, 0.3), s('LCM', 'CM', 12, 0.62, 0.48), s('RCM', 'CM', -12, 0.62, 0.48),
    s('LW', 'LW', 25, 0.94, 0.72), s('ST', 'ST', 0, 1.0, 1.0), s('RW', 'RW', -25, 0.94, 0.72),
  ],
  '4-2-3-1': [
    gk,
    s('LB', 'LB', 25, 0.45, 0.03), s('LCB', 'CB', 8.5, 0.0, 0.0), s('RCB', 'CB', -8.5, 0.0, 0.0), s('RB', 'RB', -25, 0.45, 0.03),
    s('LDM', 'CDM', 8, 0.32, 0.32), s('RDM', 'CDM', -8, 0.42, 0.32),
    s('LW', 'LW', 24, 0.9, 0.62), s('CAM', 'CAM', 0, 0.78, 0.74), s('RW', 'RW', -24, 0.9, 0.62),
    s('ST', 'ST', 0, 1.0, 1.0),
  ],
  '4-4-2': [
    gk,
    s('LB', 'LB', 25, 0.42, 0.03), s('LCB', 'CB', 8.5, 0.0, 0.0), s('RCB', 'CB', -8.5, 0.0, 0.0), s('RB', 'RB', -25, 0.42, 0.03),
    s('LM', 'LW', 25, 0.82, 0.45), s('LCM', 'CM', 8, 0.38, 0.38), s('RCM', 'CM', -8, 0.56, 0.4), s('RM', 'RW', -25, 0.82, 0.45),
    s('LST', 'ST', 7, 1.0, 0.95), s('RST', 'ST', -7, 0.94, 0.86),
  ],
  '3-5-2': [
    gk,
    s('LCB', 'CB', 15, 0.04, 0.0), s('CB', 'CB', 0, 0.0, 0.0), s('RCB', 'CB', -15, 0.04, 0.0),
    s('LWB', 'LB', 28, 0.72, 0.14), s('LCM', 'CM', 11, 0.6, 0.45), s('CDM', 'CDM', 0, 0.3, 0.3), s('RCM', 'CM', -11, 0.6, 0.45), s('RWB', 'RB', -28, 0.72, 0.14),
    s('LST', 'ST', 7, 1.0, 0.95), s('RST', 'ST', -7, 0.94, 0.88),
  ],
  '3-4-3': [
    gk,
    s('LCB', 'CB', 15, 0.04, 0.0), s('CB', 'CB', 0, 0.0, 0.0), s('RCB', 'CB', -15, 0.04, 0.0),
    s('LWB', 'LB', 28, 0.68, 0.12), s('LCM', 'CM', 8, 0.44, 0.38), s('RCM', 'CM', -8, 0.54, 0.38), s('RWB', 'RB', -28, 0.68, 0.12),
    s('LW', 'LW', 20, 0.92, 0.7), s('ST', 'ST', 0, 1.0, 1.0), s('RW', 'RW', -20, 0.92, 0.7),
  ],
  '5-3-2': [
    gk,
    s('LWB', 'LB', 27, 0.5, 0.04), s('LCB', 'CB', 13, 0.0, 0.0), s('CB', 'CB', 0, 0.0, 0.0), s('RCB', 'CB', -13, 0.0, 0.0), s('RWB', 'RB', -27, 0.5, 0.04),
    s('LCM', 'CM', 12, 0.62, 0.42), s('CDM', 'CDM', 0, 0.32, 0.3), s('RCM', 'CM', -12, 0.62, 0.42),
    s('LST', 'ST', 7, 1.0, 0.95), s('RST', 'ST', -7, 0.94, 0.88),
  ],
};

export function isFormation(v: string): v is FormationName {
  return (FORMATION_NAMES as readonly string[]).includes(v);
}
export function isPlayStyle(v: string): v is PlayStyle {
  return (PLAY_STYLES as readonly string[]).includes(v);
}
