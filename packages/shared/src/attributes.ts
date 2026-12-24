export const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LW', 'RW', 'ST'] as const;
export type Position = (typeof POSITIONS)[number];

export const TECHNICAL_KEYS = [
  'finishing', 'passing', 'dribbling', 'firstTouch', 'crossing',
  'tackling', 'heading', 'longShots', 'freeKick', 'penalty',
] as const;
export const MENTAL_KEYS = [
  'vision', 'decisions', 'composure', 'positioning',
  'anticipation', 'teamwork', 'workRate', 'leadership',
] as const;
export const PHYSICAL_KEYS = [
  'pace', 'acceleration', 'strength', 'stamina', 'agility', 'balance', 'jumping',
] as const;
export const GK_KEYS = ['reflexes', 'handling', 'diving', 'oneOnOne', 'distribution'] as const;

export const ATTRIBUTE_KEYS = [...TECHNICAL_KEYS, ...MENTAL_KEYS, ...PHYSICAL_KEYS, ...GK_KEYS] as const;
export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number];
export type Attributes = Record<AttributeKey, number>;

/** Label Indonesia untuk kartu pemain dan dashboard. */
export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  finishing: 'Penyelesaian', passing: 'Umpan', dribbling: 'Dribel', firstTouch: 'Kontrol',
  crossing: 'Umpan silang', tackling: 'Tekel', heading: 'Sundulan', longShots: 'Tembakan jauh',
  freeKick: 'Tendangan bebas', penalty: 'Penalti',
  vision: 'Visi', decisions: 'Keputusan', composure: 'Ketenangan', positioning: 'Penempatan',
  anticipation: 'Antisipasi', teamwork: 'Kerja sama', workRate: 'Etos kerja', leadership: 'Kepemimpinan',
  pace: 'Kecepatan', acceleration: 'Akselerasi', strength: 'Kekuatan', stamina: 'Stamina',
  agility: 'Kelincahan', balance: 'Keseimbangan', jumping: 'Lompatan',
  reflexes: 'Refleks', handling: 'Tangkapan', diving: 'Terjangan', oneOnOne: 'Satu lawan satu',
  distribution: 'Distribusi',
};

export const POSITION_LABELS: Record<Position, string> = {
  GK: 'Kiper', CB: 'Bek tengah', LB: 'Bek kiri', RB: 'Bek kanan', CDM: 'Gelandang bertahan',
  CM: 'Gelandang tengah', CAM: 'Gelandang serang', LW: 'Sayap kiri', RW: 'Sayap kanan', ST: 'Penyerang',
};

type Weights = Partial<Record<AttributeKey, number>>;

const FULLBACK: Weights = {
  tackling: 0.15, pace: 0.13, stamina: 0.1, crossing: 0.1, positioning: 0.1, acceleration: 0.08,
  anticipation: 0.08, passing: 0.08, dribbling: 0.06, workRate: 0.06, agility: 0.03, decisions: 0.03,
};
const WINGER: Weights = {
  dribbling: 0.18, pace: 0.14, acceleration: 0.12, crossing: 0.12, finishing: 0.1, firstTouch: 0.09,
  agility: 0.08, passing: 0.06, vision: 0.05, composure: 0.03, stamina: 0.03,
};

/** Bobot overall per posisi. Setiap baris berjumlah 1. */
export const OVERALL_WEIGHTS: Record<Position, Weights> = {
  GK: {
    reflexes: 0.24, diving: 0.2, handling: 0.18, oneOnOne: 0.12, positioning: 0.08, distribution: 0.06,
    composure: 0.04, decisions: 0.04, jumping: 0.02, agility: 0.02,
  },
  CB: {
    tackling: 0.2, positioning: 0.15, heading: 0.12, anticipation: 0.12, strength: 0.11, pace: 0.06,
    jumping: 0.05, composure: 0.05, decisions: 0.05, passing: 0.05, stamina: 0.02, acceleration: 0.02,
  },
  LB: FULLBACK,
  RB: FULLBACK,
  CDM: {
    tackling: 0.17, anticipation: 0.14, passing: 0.13, positioning: 0.13, stamina: 0.08, strength: 0.08,
    decisions: 0.08, workRate: 0.07, firstTouch: 0.05, composure: 0.04, vision: 0.03,
  },
  CM: {
    passing: 0.18, vision: 0.11, stamina: 0.1, decisions: 0.1, firstTouch: 0.1, dribbling: 0.07,
    tackling: 0.07, workRate: 0.07, composure: 0.06, longShots: 0.05, anticipation: 0.05, teamwork: 0.04,
  },
  CAM: {
    passing: 0.16, vision: 0.16, dribbling: 0.13, firstTouch: 0.12, decisions: 0.08, finishing: 0.08,
    longShots: 0.08, composure: 0.07, agility: 0.06, acceleration: 0.06,
  },
  LW: WINGER,
  RW: WINGER,
  ST: {
    finishing: 0.24, positioning: 0.12, composure: 0.1, pace: 0.09, heading: 0.09, firstTouch: 0.09,
    acceleration: 0.07, strength: 0.06, dribbling: 0.06, anticipation: 0.05, longShots: 0.03,
  },
};

/** Overall mentah (desimal) untuk sebuah posisi. */
export function overallRaw(attrs: Attributes, pos: Position): number {
  const w = OVERALL_WEIGHTS[pos];
  let sum = 0;
  for (const k in w) sum += attrs[k as AttributeKey] * (w[k as AttributeKey] as number);
  return sum;
}

export function computeOverall(attrs: Attributes, pos: Position): number {
  return Math.round(overallRaw(attrs, pos));
}

/** Seberapa cocok pemain berposisi `from` dimainkan di posisi `to` (1 = natural). */
export function positionFit(from: Position, to: Position, alt: readonly Position[] = []): number {
  if (from === to) return 1;
  if (alt.includes(to)) return 0.97;
  if (from === 'GK' || to === 'GK') return 0.3;
  const near: Record<Position, Partial<Record<Position, number>>> = {
    GK: {},
    CB: { CDM: 0.9, LB: 0.87, RB: 0.87 },
    LB: { RB: 0.92, LW: 0.88, CB: 0.87, CDM: 0.82, CM: 0.82 },
    RB: { LB: 0.92, RW: 0.88, CB: 0.87, CDM: 0.82, CM: 0.82 },
    CDM: { CM: 0.95, CB: 0.9, CAM: 0.85 },
    CM: { CDM: 0.95, CAM: 0.95, LW: 0.84, RW: 0.84 },
    CAM: { CM: 0.95, LW: 0.92, RW: 0.92, ST: 0.9 },
    LW: { RW: 0.96, CAM: 0.92, ST: 0.91, LB: 0.8 },
    RW: { LW: 0.96, CAM: 0.92, ST: 0.91, RB: 0.8 },
    ST: { LW: 0.9, RW: 0.9, CAM: 0.9 },
  };
  return near[from][to] ?? 0.74;
}
