import type { Attributes, Position } from './attributes.ts';
import type { FormationName, PlayStyle } from './formations.ts';

/** 0 = tuan rumah, 1 = tamu. */
export type Side = 0 | 1;

export const KIT_PATTERNS = ['solid', 'stripes', 'hoops', 'halves', 'sash', 'sleeves', 'pinstripe', 'chevron', 'center'] as const;
export type KitPattern = (typeof KIT_PATTERNS)[number];

export interface KitColors {
  shirt: string;
  shirt2: string;
  pattern: KitPattern;
  shorts: string;
  socks: string;
  number: string;
}

/** Penampilan karakter: indeks ke palet di renderer. */
export interface PlayerLook {
  skin: number;
  hair: number;
  hairColor: number;
}

export interface SheetPlayer {
  id: string;
  name: string;
  number: number;
  position: Position;
  altPositions: Position[];
  foot: 'L' | 'R';
  /** Kualitas kaki lemah 1..5. */
  weakFoot: number;
  heightCm: number;
  attributes: Attributes;
  overall: number;
  /** Kebugaran saat kick-off, 0..100. */
  fitness: number;
  morale: number;
  isViewer: boolean;
  look: PlayerLook;
}

export interface TeamSheet {
  clubId: string;
  name: string;
  shortName: string;
  kit: KitColors;
  gkKit: KitColors;
  formation: FormationName;
  style: PlayStyle;
  /** Indeks starter = indeks slot formasi. */
  starters: SheetPlayer[];
  bench: SheetPlayer[];
  captainId: string;
}

export interface MatchConfig {
  matchId: string;
  seed: string;
  home: TeamSheet;
  away: TeamSheet;
  /** Durasi fisik satu babak dalam detik (180 = siaran, 2700 = waktu nyata penuh). */
  halfSeconds: number;
  /** Keuntungan kandang 0..1. */
  homeAdvantage: number;
  maxSubs: number;
  /** Skor pertandingan persahabatan tidak menghitung kartu ke liga, dll. Hanya metadata. */
  friendly: boolean;
}

export const MATCH_EVENT_TYPES = [
  'kickoff', 'second_half', 'half_time', 'full_time', 'added_time',
  'pass', 'cross', 'through_ball', 'long_ball', 'switch_play', 'interception', 'tackle', 'dribble', 'clearance',
  'bad_touch', 'counter', 'press_win',
  'shot', 'shot_saved', 'shot_blocked', 'shot_wide', 'shot_post', 'goal', 'claim',
  'foul', 'yellow', 'red', 'offside', 'injury', 'substitution',
  'corner', 'throw_in', 'goal_kick', 'free_kick', 'penalty', 'penalty_saved', 'penalty_missed',
] as const;
export type MatchEventType = (typeof MATCH_EVENT_TYPES)[number];

export interface MatchEvent {
  id: number;
  type: MatchEventType;
  tick: number;
  /** Menit tampilan 1..90 (45 atau 90 saat injury time). */
  minute: number;
  /** Menit tambahan, 0 bila tidak sedang injury time. */
  added: number;
  side: Side | null;
  playerId?: string;
  /** Pemain kedua: assist, pemain yang dilanggar, pemain masuk, kiper. */
  player2Id?: string;
  x: number;
  y: number;
  /** xG untuk tembakan, kecepatan bola, menit tambahan, dst. */
  value?: number;
  detail?: string;
}

/** Event yang layak disimpan ke database dan ditampilkan di linimasa. */
export const KEY_EVENTS: ReadonlySet<MatchEventType> = new Set<MatchEventType>([
  'kickoff', 'second_half', 'half_time', 'full_time', 'added_time', 'goal', 'shot_post', 'yellow', 'red', 'injury',
  'substitution', 'penalty', 'penalty_saved', 'penalty_missed', 'shot_saved', 'shot_wide', 'shot_blocked', 'offside',
  'corner', 'foul',
]);

export interface PlayerMatchStats {
  playerId: string;
  name: string;
  side: Side;
  position: Position;
  slot: string;
  started: boolean;
  /** Menit pertandingan (skala 90). */
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  xa: number;
  keyPasses: number;
  passes: number;
  passesCompleted: number;
  crosses: number;
  crossesCompleted: number;
  dribbles: number;
  dribblesWon: number;
  tackles: number;
  tacklesWon: number;
  interceptions: number;
  clearances: number;
  blocks: number;
  aerialsWon: number;
  aerials: number;
  fouls: number;
  fouled: number;
  offsides: number;
  yellow: number;
  red: number;
  saves: number;
  goalsConceded: number;
  touches: number;
  possessionLost: number;
  recoveries: number;
  errorsLeadingToGoal: number;
  distance: number;
  sprintDistance: number;
  topSpeed: number;
  rating: number;
  injured: boolean;
  /** Kebugaran akhir 0..100. */
  fitnessEnd: number;
}

export interface TeamMatchStats {
  goals: number;
  possession: number;
  shots: number;
  shotsOnTarget: number;
  shotsBlocked: number;
  shotsOffTarget: number;
  xg: number;
  passes: number;
  passesCompleted: number;
  passAccuracy: number;
  crosses: number;
  dribblesWon: number;
  tackles: number;
  interceptions: number;
  fouls: number;
  corners: number;
  offsides: number;
  yellow: number;
  red: number;
  saves: number;
  throwIns: number;
  distance: number;
}

export interface GoalRecord {
  side: Side;
  scorerId: string;
  scorerName: string;
  assistId: string | null;
  assistName: string | null;
  minute: number;
  added: number;
  tick: number;
  ownGoal: boolean;
  penalty: boolean;
  header: boolean;
  xg: number;
  /** Jarak tembakan ke gawang, meter. */
  distance: number;
  /** Kecepatan bola saat ditendang, km/jam. */
  speedKmh: number;
}

export interface MatchResult {
  matchId: string;
  seed: string;
  score: [number, number];
  halfTimeScore: [number, number];
  goals: GoalRecord[];
  teams: [TeamMatchStats, TeamMatchStats];
  players: PlayerMatchStats[];
  /** Hanya event penting (KEY_EVENTS). */
  events: MatchEvent[];
  motmId: string | null;
  ticks: number;
  /** Sidik jari hasil simulasi, untuk uji determinisme dan recovery. */
  checksum: string;
}

/** Input eksternal yang boleh mengubah jalannya pertandingan. Dicatat agar bisa diputar ulang. */
export type MatchCommand =
  | { type: 'sub'; side: Side; in: SheetPlayer; outId?: string }
  | { type: 'tactics'; side: Side; formation?: FormationName; style?: PlayStyle };

export interface LoggedCommand {
  tick: number;
  command: MatchCommand;
}
