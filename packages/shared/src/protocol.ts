/**
 * Kontrak antara server dan layar broadcast. Server memegang seluruh state; layar hanya
 * menampilkan, sehingga boleh ditutup, dimuat ulang, atau dibuka di beberapa jendela.
 */
import type { Position } from './attributes.ts';
import type { FormationName, PlayStyle } from './formations.ts';
import type { AwardType, TransferKind } from './domain.ts';
import type { KitColors, PlayerLook, Side, TeamMatchStats } from './match-types.ts';
import type { PhaseCodeValue } from './frame.ts';

export interface PitchPlayer {
  idx: number;
  id: string;
  name: string;
  number: number;
  position: Position;
  slot: string;
  isViewer: boolean;
  isGK: boolean;
  captain: boolean;
  overall: number;
  heightCm: number;
  look: PlayerLook;
}

export interface BenchPlayer {
  id: string;
  name: string;
  number: number;
  position: Position;
  isViewer: boolean;
}

export type FormMarkView = 'W' | 'D' | 'L';

export interface TeamInfo {
  clubId: string;
  name: string;
  short: string;
  nickname: string;
  colors: { primary: string; secondary: string; accent: string };
  kit: KitColors;
  gkKit: KitColors;
  formation: FormationName;
  style: PlayStyle;
  coach: string;
  /** Peringkat klasemen, null untuk laga non-liga. */
  rank: number | null;
  points: number | null;
  form: FormMarkView[];
  strength: number;
  starters: PitchPlayer[];
  bench: BenchPlayer[];
}

export type MatchKindView = 'league' | 'exhibition' | 'rookie';
export type Atmosphere = 'night' | 'dusk' | 'day' | 'rain';

export interface MatchInfo {
  id: string;
  kind: MatchKindView;
  competition: string;
  round: string;
  stadium: string;
  capacity: number;
  attendance: number;
  atmosphere: Atmosphere;
  tags: string[];
  home: TeamInfo;
  away: TeamInfo;
  /** Detik pertandingan per detik simulasi. */
  clockRate: number;
  /** Kecepatan putar normal (1 = fisika waktu nyata). */
  baseRate: number;
}

export interface GoalView {
  side: Side;
  scorer: string;
  assist: string | null;
  minute: string;
  penalty: boolean;
  own: boolean;
  isViewer: boolean;
}

export interface LiveInfo {
  score: [number, number];
  half: 1 | 2;
  phase: PhaseCodeValue;
  minute: number;
  added: number;
  addedShown: number;
  goals: GoalView[];
  reds: [number, number];
  stats: [TeamMatchStats, TeamMatchStats];
  /** Jejak tekanan serangan per menit, -1 tamu .. +1 tuan rumah. */
  momentum: number[];
  paused: boolean;
  /** Kecepatan putar saat ini relatif terhadap fisika. */
  rate: number;
}

export type SceneType = 'idle' | 'preview' | 'lineup' | 'live' | 'halftime' | 'fulltime' | 'season';

export interface Scene {
  type: SceneType;
  startedAt: number;
  /** Milidetik; 0 bila tidak dibatasi waktu. */
  duration: number;
  note?: string;
}

export interface TableRowView {
  rank: number;
  prev: number;
  clubId: string;
  name: string;
  short: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gd: number;
  points: number;
  form: FormMarkView[];
}

export interface LeaderView {
  playerId: string;
  name: string;
  clubId: string;
  clubShort: string;
  value: number;
  apps: number;
  isViewer: boolean;
}

export interface OtherMatchView {
  home: string;
  away: string;
  homeId: string;
  awayId: string;
  score: [number, number];
  status: 'live' | 'ft';
}

export interface FeaturedPlayerView {
  playerId: string;
  name: string;
  clubId: string;
  clubName: string;
  position: Position;
  overall: number;
  potential: number;
  isViewer: boolean;
  onPitch: boolean;
  line: string;
  stats: { label: string; value: string }[];
}

export interface PlayerCardView {
  playerId: string;
  name: string;
  number: number;
  age: number;
  position: Position;
  overall: number;
  potential: number;
  level: number;
  clubId: string;
  clubName: string;
  clubColors: { primary: string; secondary: string; accent: string };
  marketValue: string;
  isViewer: boolean;
  look: PlayerLook;
  attributes: { label: string; value: number }[];
}

export type CardItem =
  | { id: number; kind: 'join'; ms: number; player: PlayerCardView; note: string }
  | { id: number; kind: 'profile'; ms: number; player: PlayerCardView; title: string; stats: { label: string; value: string }[]; note: string }
  | { id: number; kind: 'joins'; ms: number; total: number; names: { name: string; position: Position; club: string }[] };

export type StageItem =
  | { id: number; kind: 'goal'; ms: number; side: Side; scorer: string; number: number; assist: string | null; minute: string; clubId: string; clubName: string; colors: TeamInfo['colors']; seasonGoals: number | null; matchGoals: number; score: [number, number]; isViewer: boolean; tag: string; speedKmh: number; distance: number }
  | { id: number; kind: 'red'; ms: number; side: Side; name: string; clubId: string; minute: string }
  | { id: number; kind: 'transfer'; ms: number; player: string; isViewer: boolean; move: TransferKind; label: string; fromId: string | null; fromName: string; toId: string | null; toName: string; fee: string; overall: number; position: Position }
  | { id: number; kind: 'news'; ms: number; title: string; text: string; tag?: string }
  | { id: number; kind: 'thanks'; ms: number; name: string; text: string };

export interface SubView {
  side: Side;
  clubId: string;
  inName: string;
  inNumber: number;
  outName: string;
  outNumber: number;
  inViewer: boolean;
  minute: string;
}

export interface ToastItem {
  id: number;
  tone: 'ok' | 'info' | 'warn';
  who: string;
  text: string;
}

export interface TickerItem {
  id: string;
  kind: 'goal' | 'transfer' | 'injury' | 'result' | 'award' | 'info';
  text: string;
}

export interface QueueView {
  viewers: number;
  waitingDebut: number;
  nextEstimateMin: number | null;
  pendingCards: number;
}

export interface AwardView {
  type: AwardType;
  label: string;
  name: string;
  clubId: string | null;
  club: string;
  value: string;
  isViewer: boolean;
}

export interface FullTimeView {
  motm: { playerId: string; name: string; clubId: string; clubName: string; colors: TeamInfo['colors']; rating: number; position: Position; isViewer: boolean; stats: { label: string; value: string }[] } | null;
  ratings: { side: Side; name: string; position: Position; rating: number; isViewer: boolean; goals: number }[];
  results: OtherMatchView[];
  /** Kenaikan pemain penonton di laga ini. */
  growth: { name: string; from: number; to: number; rating: number; clubId: string }[];
  nextLabel: string;
}

export interface SeasonEndView {
  season: string;
  championId: string;
  championName: string;
  points: number;
  awards: AwardView[];
  hallOfFame: string[];
}

export interface HalfTimeView {
  goalsFirst: GoalView[];
}

export type GraphicsQuality = 'auto' | 'high' | 'medium' | 'low' | 'canvas';

export interface BroadcastSettings {
  /** Ruang kosong untuk antarmuka TikTok, piksel pada desain 1080x1920. */
  safeTop: number;
  safeBottom: number;
  safeSide: number;
  quality: GraphicsQuality;
  maxFps: 0 | 24 | 30 | 60;
  /** Tampilkan semua nama (debug). */
  allNames: boolean;
  tacticalView: boolean;
  swapDirection: boolean;
  sound: boolean;
  volume: number;
  speech: boolean;
  showFps: boolean;
  confetti: boolean;
  /** Efek kosmetik dari gift. Mati secara default. */
  supporterFx: boolean;
  /** Tulisan khusus di papan LED tepi lapangan. Kosong berarti hanya merek fiktif bawaan. */
  boards: readonly string[];
}

export const DEFAULT_SETTINGS: BroadcastSettings = {
  safeTop: 96, safeBottom: 300, safeSide: 0, quality: 'auto', maxFps: 0, allNames: false, tacticalView: false, swapDirection: true, sound: true, volume: 0.6,
  speech: false, showFps: false, confetti: true, supporterFx: false, boards: [],
};

export interface SeasonInfo {
  id: number;
  name: string;
  matchday: number;
  totalMatchdays: number;
}

export interface BroadcastState {
  instanceId: string;
  serverTime: number;
  scene: Scene;
  season: SeasonInfo;
  match: MatchInfo | null;
  live: LiveInfo | null;
  table: TableRowView[];
  scorers: LeaderView[];
  assists: LeaderView[];
  others: OtherMatchView[];
  next: { label: string; home: string; away: string; homeId: string; awayId: string }[];
  ticker: TickerItem[];
  queue: QueueView;
  featured: FeaturedPlayerView | null;
  fulltime: FullTimeView | null;
  halftime: HalfTimeView | null;
  seasonEnd: SeasonEndView | null;
  /** Nama pendukung yang disorot di papan LED selama laga ini. */
  spotlight: readonly string[];
  settings: BroadcastSettings;
}

export type PanelKind = 'stats' | 'table' | 'scorers' | 'featured' | 'howto' | 'others' | 'next';

export interface SayLine {
  id: number;
  text: string;
  tone: 'info' | 'build' | 'chance' | 'save' | 'goal' | 'card' | 'news';
  side: Side | null;
  priority: 0 | 1 | 2 | 3;
}

export interface ReplayInfo {
  id: number;
  label: string;
  minute: string;
  scorer: string;
  side: Side;
  /** Tick saat bola melewati garis. */
  goalTick: number;
  frames: number;
  /** Kecepatan putar relatif terhadap fisika. */
  rate: number;
  ms: number;
}

export type ServerMessage =
  | { t: 'state'; s: BroadcastState }
  | { t: 'patch'; p: Partial<BroadcastState> }
  | { t: 'sub'; player: PitchPlayer; side: Side; tick: number; view: SubView }
  | { t: 'say'; line: SayLine }
  | { t: 'card'; card: CardItem }
  | { t: 'stage'; item: StageItem }
  | { t: 'toast'; toast: ToastItem }
  | { t: 'panel'; kind: PanelKind; ms: number }
  | { t: 'fx'; kind: 'confetti' | 'flash' | 'roar' | 'whistle' | 'kick' | 'post' | 'save' | 'groan' | 'net'; side: Side | null; power: number }
  | { t: 'replay'; info: ReplayInfo }
  | { t: 'replay_end'; id: number };

export type ClientMessage = { t: 'perf'; fps: number; frameMs: number; p95Ms: number; quality: string; renderer: string; heapMb: number | null; width: number; height: number };

/** Byte pertama pesan biner. */
export const BIN_FRAME = 1;
export const BIN_REPLAY = 2;
