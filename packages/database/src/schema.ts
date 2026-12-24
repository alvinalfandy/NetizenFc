import { ATTRIBUTE_KEYS } from '@nfc/shared';

/** Tipe kolom netral dialek. DDL SQLite dan PostgreSQL dihasilkan dari definisi yang sama. */
export type ColType = 'text' | 'int' | 'big' | 'real' | 'json' | 'bool' | 'serial';

export interface Column {
  type: ColType;
  pk?: boolean;
  notNull?: boolean;
  unique?: boolean;
  default?: string | number;
  ref?: string;
}

export interface Table {
  name: string;
  columns: Record<string, Column>;
  primaryKey?: string[];
  unique?: string[][];
  indexes?: string[][];
}

export const snake = (s: string): string => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const T: Column = { type: 'text' };
const TN: Column = { type: 'text', notNull: true };
const I: Column = { type: 'int' };
const I0: Column = { type: 'int', notNull: true, default: 0 };
const R0: Column = { type: 'real', notNull: true, default: 0 };
const AT: Column = { type: 'big', notNull: true };

export const STAT_COLUMNS = [
  'minutes', 'goals', 'assists', 'shots', 'shotsOnTarget', 'keyPasses', 'passes', 'passesCompleted', 'crosses', 'crossesCompleted', 'dribbles', 'dribblesWon',
  'tackles', 'tacklesWon', 'interceptions', 'clearances', 'blocks', 'aerials', 'aerialsWon', 'fouls', 'fouled', 'offsides', 'yellow', 'red', 'saves',
  'goalsConceded', 'touches', 'possessionLost', 'recoveries',
] as const;

export const TABLES: readonly Table[] = [
  {
    name: 'users',
    columns: {
      id: { type: 'text', pk: true }, platform: TN, platform_user_id: TN, username: TN, display_name: TN, name_ok: { type: 'bool', notNull: true, default: 1 },
      follows: I0, gifts: I0, commands: I0, banned: { type: 'bool', notNull: true, default: 0 }, created_at: AT, last_seen_at: AT,
    },
    unique: [['platform', 'platform_user_id']],
  },
  {
    name: 'clubs',
    columns: {
      id: { type: 'text', pk: true }, name: TN, short: TN, city: TN, nickname: TN, colors: { type: 'json', notNull: true }, stadium: TN, capacity: I0, coach: TN,
      formation: TN, style: TN, reputation: R0, balance: { type: 'real', notNull: true, default: 0 }, academy: I0,
    },
  },
  {
    name: 'players',
    columns: {
      id: { type: 'text', pk: true }, user_id: { type: 'text', unique: true, ref: 'users(id)' }, is_viewer: { type: 'bool', notNull: true, default: 0 },
      name: TN, display_name: TN, number: I0, age: R0, nationality: TN, position: TN, alt_positions: { type: 'json', notNull: true }, foot: TN, weak_foot: I0,
      height_cm: I0, look: { type: 'json', notNull: true }, club_id: { type: 'text', ref: 'clubs(id)' }, parent_club_id: T, loan_until_season: I,
      contract_until_season: I0, wage: R0, market_value: R0, level: { type: 'int', notNull: true, default: 1 }, xp: I0, overall: I0, potential: I0,
      morale: R0, fitness: R0, injury_name: T, injury_matches: I0, suspended_matches: I0, squad_role: TN, status: TN, training_focus: T, waited: I0,
      appearances: I0, wish_club_id: T, created_at: AT, last_active_at: AT,
    },
    indexes: [['club_id', 'status'], ['is_viewer', 'status']],
  },
  {
    name: 'player_attributes',
    columns: { player_id: { type: 'text', pk: true, ref: 'players(id)' }, ...Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [snake(k), R0])) },
  },
  {
    name: 'seasons',
    columns: {
      id: { type: 'int', pk: true }, name: TN, status: TN, matchday: I0, total_matchdays: I0, club_ids: { type: 'json', notNull: true }, champion_id: T,
      started_at: AT, finished_at: { type: 'big' },
    },
  },
  {
    name: 'fixtures',
    columns: {
      id: { type: 'text', pk: true }, season_id: { type: 'int', notNull: true, ref: 'seasons(id)' }, matchday: I0, home_id: TN, away_id: TN, status: TN,
      featured: { type: 'bool', notNull: true, default: 0 },
    },
    unique: [['season_id', 'home_id', 'away_id']],
    indexes: [['season_id', 'matchday']],
  },
  {
    name: 'matches',
    columns: {
      id: { type: 'text', pk: true }, fixture_id: { type: 'text', unique: true, ref: 'fixtures(id)' }, season_id: { type: 'int', notNull: true }, matchday: I0,
      kind: TN, home_id: TN, away_id: TN, home_name: TN, away_name: TN, home_goals: I0, away_goals: I0, ht_home: I0, ht_away: I0, seed: TN,
      featured: { type: 'bool', notNull: true, default: 0 }, motm_id: T, team_stats: { type: 'json', notNull: true }, goals: { type: 'json', notNull: true },
      checksum: TN, finished_at: AT,
    },
    indexes: [['season_id', 'matchday'], ['finished_at']],
  },
  {
    name: 'match_events',
    columns: {
      match_id: { type: 'text', notNull: true, ref: 'matches(id)' }, seq: I0, type: TN, minute: I0, added: I0, side: I, player_id: T, player2_id: T, x: R0, y: R0,
      value: { type: 'real' }, detail: T,
    },
    primaryKey: ['match_id', 'seq'],
  },
  {
    name: 'player_match_stats',
    columns: {
      match_id: { type: 'text', notNull: true, ref: 'matches(id)' }, player_id: TN, club_id: TN, season_id: I0, matchday: I0, kind: TN, position: TN, slot: TN,
      started: { type: 'bool', notNull: true, default: 0 }, rating: R0, xg: R0, xa: R0, distance: R0, top_speed: R0, clean_sheet: { type: 'bool', notNull: true, default: 0 },
      motm: { type: 'bool', notNull: true, default: 0 }, ...Object.fromEntries(STAT_COLUMNS.map((k) => [snake(k), I0])),
    },
    primaryKey: ['match_id', 'player_id'],
    indexes: [['season_id', 'player_id'], ['player_id']],
  },
  {
    name: 'contracts',
    columns: {
      id: { type: 'serial' }, player_id: { type: 'text', notNull: true, ref: 'players(id)' }, club_id: TN, kind: TN, start_season: I0, until_season: I0, wage: R0, created_at: AT,
    },
    indexes: [['player_id']],
  },
  {
    name: 'injuries',
    columns: { id: { type: 'serial' }, player_id: { type: 'text', notNull: true, ref: 'players(id)' }, match_id: T, season_id: I0, name: TN, matches: I0, created_at: AT, healed_at: { type: 'big' } },
    indexes: [['player_id']],
  },
  {
    name: 'transfers',
    columns: {
      id: { type: 'serial' }, season_id: I0, matchday: I0, player_id: { type: 'text', notNull: true, ref: 'players(id)' }, player_name: TN, is_viewer: { type: 'bool', notNull: true, default: 0 },
      kind: TN, from_club_id: T, to_club_id: T, fee: R0, wage: R0, reason: TN, created_at: AT,
    },
    indexes: [['season_id'], ['player_id']],
  },
  {
    name: 'awards',
    columns: { id: { type: 'serial' }, season_id: I0, type: TN, player_id: T, player_name: T, club_id: T, value: R0, detail: { type: 'text', notNull: true, default: "''" }, created_at: AT },
    unique: [['season_id', 'type', 'detail']],
    indexes: [['player_id']],
  },
  {
    name: 'career_history',
    columns: {
      player_id: { type: 'text', notNull: true, ref: 'players(id)' }, season_id: I0, club_id: TN, apps: I0, goals: I0, assists: I0, clean_sheets: I0, motm: I0,
      minutes: I0, rating_sum: R0, yellow: I0, red: I0,
    },
    primaryKey: ['player_id', 'season_id', 'club_id'],
  },
  { name: 'settings', columns: { key: { type: 'text', pk: true }, value: { type: 'json', notNull: true }, updated_at: AT } },
  {
    name: 'live_session',
    columns: { id: { type: 'int', pk: true }, match_id: TN, payload: { type: 'json', notNull: true }, tick: I0, commands: { type: 'json', notNull: true }, updated_at: AT },
  },
  { name: 'processed_events', columns: { id: { type: 'text', pk: true }, at: AT } },
  { name: 'news', columns: { id: { type: 'serial' }, season_id: I0, kind: TN, text: TN, payload: { type: 'json' }, created_at: AT }, indexes: [['created_at']] },
];

export type Dialect = 'sqlite' | 'postgres';

const TYPES: Record<Dialect, Record<ColType, string>> = {
  sqlite: { text: 'TEXT', int: 'INTEGER', big: 'INTEGER', real: 'REAL', json: 'TEXT', bool: 'INTEGER', serial: 'INTEGER' },
  postgres: { text: 'TEXT', int: 'INTEGER', big: 'BIGINT', real: 'DOUBLE PRECISION', json: 'JSONB', bool: 'BOOLEAN', serial: 'BIGSERIAL' },
};

function columnSql(name: string, c: Column, d: Dialect): string {
  if (c.type === 'serial') return d === 'sqlite' ? `${name} INTEGER PRIMARY KEY AUTOINCREMENT` : `${name} BIGSERIAL PRIMARY KEY`;
  let s = `${name} ${TYPES[d][c.type]}`;
  if (c.pk) s += ' PRIMARY KEY';
  if (c.notNull) s += ' NOT NULL';
  if (c.unique) s += ' UNIQUE';
  if (c.default !== undefined) s += ` DEFAULT ${c.type === 'bool' && d === 'postgres' ? (c.default ? 'TRUE' : 'FALSE') : c.default}`;
  if (c.ref) s += ` REFERENCES ${c.ref}`;
  return s;
}

/** DDL lengkap untuk satu dialek. */
export function createSchemaSql(d: Dialect): string[] {
  const out: string[] = [];
  for (const t of TABLES) {
    const lines = Object.entries(t.columns).map(([n, c]) => `  ${columnSql(n, c, d)}`);
    if (t.primaryKey) lines.push(`  PRIMARY KEY (${t.primaryKey.join(', ')})`);
    for (const u of t.unique ?? []) lines.push(`  UNIQUE (${u.join(', ')})`);
    out.push(`CREATE TABLE ${t.name} (\n${lines.join(',\n')}\n)`);
    for (const ix of t.indexes ?? []) out.push(`CREATE INDEX idx_${t.name}_${ix.join('_')} ON ${t.name} (${ix.join(', ')})`);
  }
  return out;
}
