/** Bentuk jawaban API dan pesan /ws/admin. Sumber kebenarannya apps/server/src/net/api.ts. */
import type {
  Attributes, AttributeKey, AwardType, BroadcastSettings, CareerConfig, ClubRecord, FormationName, FormMarkView, GoalRecord, LiveInfo, MatchEvent, MatchInfo, MatchKindView, PhaseCodeValue,
  PlayerMatchStats, PlayStyle, Position, Scene, TeamMatchStats, TransferKind,
} from '@nfc/shared';

export type SpeedMode = 'broadcast' | 'realtime' | 'fast2' | 'fast4' | 'fast8' | 'max';

export interface ClubBrief {
  id: string;
  name: string;
  short: string;
}

export interface SimProgress {
  active: boolean;
  label: string;
  done: number;
  total: number;
  startedAt: number;
}

export interface LiveMatch {
  id: string;
  kind: MatchKindView;
  home: string;
  away: string;
  homeId: string;
  awayId: string;
  score: [number, number];
  minute: { minute: number; added: number };
  phase: PhaseCodeValue;
  tick: number;
  half: 1 | 2;
  /** Pemain penonton di kedua tim, termasuk cadangan. */
  viewers: number;
  formations: [FormationName, FormationName];
  styles: [PlayStyle, PlayStyle];
}

export interface DirectorStatus {
  scene: Scene;
  paused: boolean;
  speed: SpeedMode;
  /** Laga berikutnya memakai babak 45 menit. */
  realtimeNext: boolean;
  rate: number;
  sim: SimProgress;
  match: LiveMatch | null;
  queue: { cards: number; stage: number };
}

export interface Season {
  id: number;
  name: string;
  status: 'active' | 'finished';
  matchday: number;
  totalMatchdays: number;
  clubIds: string[];
  championId: string | null;
}

export interface QueueStats {
  size: number;
  accepted: number;
  processed: number;
  rejected: { duplicate: number; full: number; rate: number; spam: number; muted: number };
}

export interface ProviderStatus {
  name: string;
  connected: boolean;
  detail: string;
  received: number;
}

export interface ServerStatus extends DirectorStatus {
  instance: string;
  season: Season;
  viewers: number;
  chat: { queue: QueueStats; providers: ProviderStatus[] };
  clients: number;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export interface LogEntry {
  at: number;
  level: LogLevel;
  scope: string;
  msg: string;
}

export type ChatKind = 'comment' | 'follow' | 'gift';
export type ChatOutcome = 'ok' | 'cooldown' | 'rejected' | 'ignored' | 'error' | 'filtered' | 'dropped' | 'chat';
export interface ChatLogEntry {
  at: number;
  kind: ChatKind;
  username: string;
  text: string;
  outcome: ChatOutcome;
  reply: string;
}

export interface MetricSample {
  at: number;
  procCpu: number;
  sysCpu: number;
  rssMb: number;
  heapMb: number;
  loopP99Ms: number;
  tickMs: number;
  tickP95Ms: number;
  clients: number;
}

export interface ClientPerf {
  at: number;
  fps: number;
  frameMs: number;
  p95Ms: number;
  quality: string;
  renderer: string;
  heapMb: number | null;
  width: number;
  height: number;
}

export interface MetricsSummary {
  uptimeSec: number;
  node: string;
  platform: string;
  cpuModel: string;
  cores: number;
  totalMemMb: number;
  freeMemMb: number;
  load: number[];
  dbMb: number;
  history: MetricSample[];
  pool: { workers: number; queued: number; busy: number; done: number; avgMs: number };
  counts: Record<string, number>;
}

export interface PlayerBrief {
  id: string;
  name: string;
  fullName: string;
  number: number;
  age: number;
  position: Position;
  overall: number;
  potential: number;
  club: ClubBrief | null;
  isViewer: boolean;
  marketValue: number;
  level: number;
  fitness: number;
  morale: number;
  injury: { name: string; matches: number } | null;
  suspended: number;
  appearances: number;
  /** Laga klub yang dilewati sejak terakhir tampil. */
  waited: number;
  role: string;
  status: 'active' | 'retired';
}

export interface SeasonAggregate {
  playerId: string;
  clubId: string;
  apps: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  motm: number;
  minutes: number;
  avgRating: number;
  yellow: number;
  red: number;
  saves: number;
}

export interface TransferItem {
  id: number;
  seasonId: number;
  matchday: number;
  playerId: string;
  playerName: string;
  isViewer: boolean;
  kind: TransferKind;
  fee: number;
  reason: string;
  createdAt: number;
  label: string;
  from: ClubBrief | null;
  to: ClubBrief | null;
}

export interface AwardItem {
  id: number;
  seasonId: number;
  type: AwardType;
  playerId: string | null;
  playerName: string | null;
  clubId: string | null;
  value: number;
  detail: string;
  createdAt: number;
  label: string;
}

export interface PlayerDetail extends PlayerBrief {
  nationality: string;
  altPositions: Position[];
  foot: 'L' | 'R';
  weakFoot: number;
  heightCm: number;
  contractUntilSeason: number;
  wage: number;
  xp: number;
  parentClub: ClubBrief | null;
  wishClub: ClubBrief | null;
  trainingFocus: AttributeKey | null;
  createdAt: number;
  attributes: Attributes;
  season: SeasonAggregate | null;
  totals: { apps: number; goals: number; assists: number; cleanSheets: number; motm: number; seasons: number; avgRating: number };
  career: (SeasonAggregate & { seasonId: number; club: ClubBrief | null })[];
  recent: { rating: number; goals: number; assists: number; minutes: number; matchId: string }[];
  transfers: TransferItem[];
  awards: AwardItem[];
  /** Belum dikirim server; bila nanti ada, tombol blokir langsung mengikuti keadaannya. */
  banned?: boolean;
}

export interface ClubSummary extends ClubRecord {
  inLeague: boolean;
  rank: number | null;
  points: number;
  squad: number;
  viewers: number;
  level: number;
}

export interface MatchRow {
  id: string;
  seasonId: number;
  matchday: number;
  kind: MatchKindView;
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  htHome: number;
  htAway: number;
  featured: boolean;
  motmId: string | null;
  teamStats: [TeamMatchStats, TeamMatchStats];
  goals: GoalRecord[];
  finishedAt: number;
}

/** Baris mentah tabel player_match_stats, jadi nama kolomnya memakai garis bawah. */
export interface MatchPlayerRow {
  player_id: string;
  club_id: string;
  display_name: string;
  number: number;
  is_viewer: number;
  position: Position;
  rating: number;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  shots_on_target: number;
  passes: number;
  passes_completed: number;
  tackles_won: number;
  interceptions: number;
  saves: number;
  distance: number;
  yellow: number;
  red: number;
}

export interface MatchDetail extends MatchRow {
  events: MatchEvent[];
  players: MatchPlayerRow[];
}

export interface ClubDetail extends ClubRecord {
  players: PlayerBrief[];
  matches: MatchRow[];
}

export interface StandingRow {
  rank: number;
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  form: FormMarkView[];
  club: ClubBrief | null;
}

export interface FixtureItem {
  id: string;
  matchday: number;
  homeId: string;
  awayId: string;
  status: 'scheduled' | 'live' | 'finished';
  featured: boolean;
  home: ClubBrief | null;
  away: ClubBrief | null;
  result: { home: number; away: number; matchId: string } | null;
}

export interface FixtureList {
  matchday: number;
  total: number;
  rows: FixtureItem[];
}

export interface LiveSnapshot {
  match: MatchInfo;
  live: LiveInfo;
  players: PlayerMatchStats[];
  events: MatchEvent[];
  names: Record<string, string>;
}

export interface LeaderRow extends SeasonAggregate {
  name: string;
  position?: Position;
  isViewer: boolean;
  club: ClubBrief | null;
}
export type LeaderKey = 'goals' | 'assists' | 'cleanSheets' | 'rating' | 'motm';

export interface AwardsPage {
  seasons: (Season & { champion: ClubBrief | null })[];
  awards: (AwardItem & { club: ClubBrief | null })[];
  totw: { name: string; position: Position; rating: number; clubId: string; playerId: string; club: ClubBrief | null }[];
  recordTransfer: (Omit<TransferItem, 'label' | 'from' | 'to'> & { fromClubId: string | null; toClubId: string | null }) | null;
}

export interface NewsItem {
  id: number;
  kind: string;
  text: string;
  createdAt: number;
}

export interface SettingsPage {
  broadcast: BroadcastSettings;
  defaults: BroadcastSettings;
  career: CareerConfig;
}

export interface BackupItem {
  name: string;
  bytes: number;
  at: number;
}

export type AdminMessage =
  | { t: 'hello'; status: DirectorStatus; logs: LogEntry[]; chat: ChatLogEntry[]; metrics: MetricSample[] }
  | { t: 'log'; e: LogEntry }
  | { t: 'chat'; e: ChatLogEntry }
  | { t: 'metrics'; s: MetricSample; perf: ClientPerf[]; status: DirectorStatus; queue: QueueStats };
