import type { Attributes, AttributeKey, Position } from './attributes.ts';
import type { FormationName, PlayStyle } from './formations.ts';
import type { PlayerLook } from './match-types.ts';

export const SQUAD_ROLES = ['key', 'starter', 'rotation', 'reserve', 'youth'] as const;
export type SquadRole = (typeof SQUAD_ROLES)[number];
export const SQUAD_ROLE_LABELS: Record<SquadRole, string> = {
  key: 'Pemain kunci', starter: 'Inti', rotation: 'Rotasi', reserve: 'Cadangan', youth: 'Akademi',
};

/** Pemain sebagaimana tersimpan di database. Atribut desimal; dibulatkan hanya saat ditampilkan. */
export interface PlayerRecord {
  id: string;
  userId: string | null;
  isViewer: boolean;
  name: string;
  displayName: string;
  number: number;
  age: number;
  nationality: string;
  position: Position;
  altPositions: Position[];
  foot: 'L' | 'R';
  weakFoot: number;
  heightCm: number;
  look: PlayerLook;
  clubId: string | null;
  /** Klub pemilik saat pemain dipinjamkan. */
  parentClubId: string | null;
  loanUntilSeason: number | null;
  contractUntilSeason: number;
  /** Gaji virtual per musim. */
  wage: number;
  marketValue: number;
  level: number;
  xp: number;
  overall: number;
  potential: number;
  morale: number;
  fitness: number;
  injury: { name: string; matches: number } | null;
  suspendedMatches: number;
  squadRole: SquadRole;
  status: 'active' | 'retired';
  attributes: Attributes;
  trainingFocus: AttributeKey | null;
  /** Jumlah laga klub yang dilewati sejak terakhir tampil. */
  waited: number;
  appearances: number;
  createdAt: number;
  lastActiveAt: number;
  /** Klub tujuan yang diinginkan penonton lewat !transfer. */
  wishClubId: string | null;
}

export interface ClubRecord {
  id: string;
  name: string;
  short: string;
  city: string;
  nickname: string;
  colors: { primary: string; secondary: string; accent: string };
  stadium: string;
  capacity: number;
  coach: string;
  formation: FormationName;
  style: PlayStyle;
  reputation: number;
  balance: number;
  academy: number;
}

export interface CareerConfig {
  /** Tahun usia virtual yang berlalu tiap musim. */
  yearsPerSeason: number;
  /** Pengali laju perkembangan atribut. */
  growth: number;
  /** Pengali laju penurunan di usia tua. */
  decline: number;
  /** Usia termuda boleh pensiun. */
  retireAge: number;
  /** Pemain penonton tidak pensiun sebelum tampil sebanyak ini. */
  minAppearancesBeforeRetire: number;
}

export const DEFAULT_CAREER: CareerConfig = {
  yearsPerSeason: 0.25,
  growth: 1,
  decline: 1,
  retireAge: 35,
  minAppearancesBeforeRetire: 300,
};

export type TransferKind = 'transfer' | 'free' | 'loan' | 'loan_return' | 'renewal' | 'academy' | 'release';

export const TRANSFER_LABELS: Record<TransferKind, string> = {
  transfer: 'Transfer permanen', free: 'Bebas transfer', loan: 'Peminjaman', loan_return: 'Kembali dari pinjaman',
  renewal: 'Perpanjangan kontrak', academy: 'Promosi akademi', release: 'Dilepas',
};

export const AWARD_TYPES = [
  'golden_boot', 'golden_glove', 'top_assist', 'potm', 'totw', 'pots', 'young_pots', 'world_player', 'mvp', 'record_transfer', 'champion', 'hall_of_fame',
] as const;
export type AwardType = (typeof AWARD_TYPES)[number];
export const AWARD_LABELS: Record<AwardType, string> = {
  golden_boot: 'Sepatu Emas', golden_glove: 'Sarung Tangan Emas', top_assist: 'Raja Assist', potm: 'Player of the Match',
  totw: 'Team of the Week', pots: 'Player of the Season', young_pots: 'Young Player of the Season', world_player: 'World Player of the Year',
  mvp: 'Most Valuable Player', record_transfer: 'Transfer Termahal', champion: 'Juara Liga', hall_of_fame: 'Hall of Fame',
};

/** €1,2 jt / €850 rb, ringkas untuk layar. Semua nominal bersifat virtual. */
export function formatMoney(v: number): string {
  const abs = Math.abs(v);
  const s = v < 0 ? '-' : '';
  if (abs >= 1e6) return `${s}€${trim(abs / 1e6)}M`;
  if (abs >= 1e3) return `${s}€${Math.round(abs / 1e3)}K`;
  return `${s}€${Math.round(abs)}`;
}
function trim(v: number): string {
  return v >= 100 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, '');
}
