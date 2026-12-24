import {
  ATTRIBUTE_KEYS, type Attributes, type AwardType, type ClubRecord, type GoalRecord, type MatchEvent, type PlayerMatchStats, type PlayerRecord, type TeamMatchStats, type TransferKind,
} from '@nfc/shared';
import type { SQLInputValue } from 'node:sqlite';
import type { Db, Row } from './connection.ts';
import { snake, STAT_COLUMNS } from './schema.ts';

const b = (v: unknown): number => (v ? 1 : 0);
const j = (v: unknown): string => JSON.stringify(v);

function insertSql(table: string, cols: readonly string[], conflict = ''): string {
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})${conflict ? ` ${conflict}` : ''}`;
}

export interface UserRow {
  id: string;
  platform: string;
  platformUserId: string;
  username: string;
  displayName: string;
  banned: boolean;
  createdAt: number;
  lastSeenAt: number;
}

export interface SeasonRow {
  id: number;
  name: string;
  status: 'active' | 'finished';
  matchday: number;
  totalMatchdays: number;
  clubIds: string[];
  championId: string | null;
}

export interface FixtureRow {
  id: string;
  seasonId: number;
  matchday: number;
  homeId: string;
  awayId: string;
  status: 'scheduled' | 'live' | 'finished';
  featured: boolean;
}

export type MatchKind = 'league' | 'exhibition' | 'rookie';

export interface MatchRow {
  id: string;
  fixtureId: string | null;
  seasonId: number;
  matchday: number;
  kind: MatchKind;
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  htHome: number;
  htAway: number;
  seed: string;
  featured: boolean;
  motmId: string | null;
  teamStats: [TeamMatchStats, TeamMatchStats];
  goals: GoalRecord[];
  checksum: string;
  finishedAt: number;
}

export interface TransferRow {
  id: number;
  seasonId: number;
  matchday: number;
  playerId: string;
  playerName: string;
  isViewer: boolean;
  kind: TransferKind;
  fromClubId: string | null;
  toClubId: string | null;
  fee: number;
  reason: string;
  createdAt: number;
}

export interface AwardRow {
  id: number;
  seasonId: number;
  type: AwardType;
  playerId: string | null;
  playerName: string | null;
  clubId: string | null;
  value: number;
  detail: string;
  createdAt: number;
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

export interface CareerRow extends SeasonAggregate {
  seasonId: number;
}

const PLAYER_COLS = [
  'id', 'user_id', 'is_viewer', 'name', 'display_name', 'number', 'age', 'nationality', 'position', 'alt_positions', 'foot', 'weak_foot', 'height_cm', 'look', 'club_id',
  'parent_club_id', 'loan_until_season', 'contract_until_season', 'wage', 'market_value', 'level', 'xp', 'overall', 'potential', 'morale', 'fitness', 'injury_name',
  'injury_matches', 'suspended_matches', 'squad_role', 'status', 'training_focus', 'waited', 'appearances', 'wish_club_id', 'created_at', 'last_active_at',
] as const;
const ATTR_COLS = ATTRIBUTE_KEYS.map(snake);
const PLAYER_UPSERT = insertSql('players', PLAYER_COLS, `ON CONFLICT(id) DO UPDATE SET ${PLAYER_COLS.filter((c) => c !== 'id').map((c) => `${c}=excluded.${c}`).join(', ')}`);
const ATTR_UPSERT = insertSql('player_attributes', ['player_id', ...ATTR_COLS], `ON CONFLICT(player_id) DO UPDATE SET ${ATTR_COLS.map((c) => `${c}=excluded.${c}`).join(', ')}`);
const PLAYER_SELECT = `SELECT p.*, ${ATTR_COLS.map((c) => `a.${c} AS attr_${c}`).join(', ')} FROM players p JOIN player_attributes a ON a.player_id = p.id`;
const STAT_COLS = ['match_id', 'player_id', 'club_id', 'season_id', 'matchday', 'kind', 'position', 'slot', 'started', 'rating', 'xg', 'xa', 'distance', 'top_speed', 'clean_sheet', 'motm', ...STAT_COLUMNS.map(snake)];
const AGG = `COUNT(*) AS apps, SUM(goals) AS goals, SUM(assists) AS assists, SUM(clean_sheet) AS clean_sheets, SUM(motm) AS motm, SUM(minutes) AS minutes,
  AVG(rating) AS avg_rating, SUM(yellow) AS yellow, SUM(red) AS red, SUM(saves) AS saves`;

function toPlayer(r: Row): PlayerRecord {
  const attributes = {} as Attributes;
  for (const k of ATTRIBUTE_KEYS) attributes[k] = r[`attr_${snake(k)}`] as number;
  return {
    id: r.id as string, userId: (r.user_id as string | null) ?? null, isViewer: !!r.is_viewer, name: r.name as string, displayName: r.display_name as string,
    number: r.number as number, age: r.age as number, nationality: r.nationality as string, position: r.position as PlayerRecord['position'],
    altPositions: JSON.parse(r.alt_positions as string) as PlayerRecord['altPositions'], foot: r.foot as 'L' | 'R', weakFoot: r.weak_foot as number,
    heightCm: r.height_cm as number, look: JSON.parse(r.look as string) as PlayerRecord['look'], clubId: (r.club_id as string | null) ?? null,
    parentClubId: (r.parent_club_id as string | null) ?? null, loanUntilSeason: (r.loan_until_season as number | null) ?? null,
    contractUntilSeason: r.contract_until_season as number, wage: r.wage as number, marketValue: r.market_value as number, level: r.level as number, xp: r.xp as number,
    overall: r.overall as number, potential: r.potential as number, morale: r.morale as number, fitness: r.fitness as number,
    injury: r.injury_name ? { name: r.injury_name as string, matches: r.injury_matches as number } : null, suspendedMatches: r.suspended_matches as number,
    squadRole: r.squad_role as PlayerRecord['squadRole'], status: r.status as PlayerRecord['status'], attributes,
    trainingFocus: (r.training_focus as PlayerRecord['trainingFocus']) ?? null, waited: r.waited as number, appearances: r.appearances as number,
    wishClubId: (r.wish_club_id as string | null) ?? null, createdAt: r.created_at as number, lastActiveAt: r.last_active_at as number,
  };
}

function toMatch(r: Row): MatchRow {
  return {
    id: r.id as string, fixtureId: (r.fixture_id as string | null) ?? null, seasonId: r.season_id as number, matchday: r.matchday as number, kind: r.kind as MatchKind,
    homeId: r.home_id as string, awayId: r.away_id as string, homeName: r.home_name as string, awayName: r.away_name as string, homeGoals: r.home_goals as number,
    awayGoals: r.away_goals as number, htHome: r.ht_home as number, htAway: r.ht_away as number, seed: r.seed as string, featured: !!r.featured,
    motmId: (r.motm_id as string | null) ?? null, teamStats: JSON.parse(r.team_stats as string) as MatchRow['teamStats'], goals: JSON.parse(r.goals as string) as GoalRecord[],
    checksum: r.checksum as string, finishedAt: r.finished_at as number,
  };
}

const toAgg = (r: Row): SeasonAggregate => ({
  playerId: r.player_id as string, clubId: r.club_id as string, apps: r.apps as number, goals: r.goals as number, assists: r.assists as number,
  cleanSheets: r.clean_sheets as number, motm: r.motm as number, minutes: r.minutes as number, avgRating: r.avg_rating as number, yellow: r.yellow as number,
  red: r.red as number, saves: (r.saves as number | undefined) ?? 0,
});

const toFixture = (r: Row): FixtureRow => ({
  id: r.id as string, seasonId: r.season_id as number, matchday: r.matchday as number, homeId: r.home_id as string, awayId: r.away_id as string,
  status: r.status as FixtureRow['status'], featured: !!r.featured,
});

const toSeason = (r: Row): SeasonRow => ({
  id: r.id as number, name: r.name as string, status: r.status as SeasonRow['status'], matchday: r.matchday as number, totalMatchdays: r.total_matchdays as number,
  clubIds: JSON.parse(r.club_ids as string) as string[], championId: (r.champion_id as string | null) ?? null,
});

/** Semua akses data permainan. Tidak ada SQL di luar paket ini. */
export class Repo {
  constructor(readonly db: Db) {}

  // --- Pengguna ---------------------------------------------------------------------------------

  findUser(platform: string, platformUserId: string): UserRow | null {
    const r = this.db.get('SELECT * FROM users WHERE platform = ? AND platform_user_id = ?', platform, platformUserId);
    return r ? this.toUser(r) : null;
  }

  private toUser(r: Row): UserRow {
    return {
      id: r.id as string, platform: r.platform as string, platformUserId: r.platform_user_id as string, username: r.username as string, displayName: r.display_name as string,
      banned: !!r.banned, createdAt: r.created_at as number, lastSeenAt: r.last_seen_at as number,
    };
  }

  insertUser(u: UserRow, nameOk: boolean): void {
    this.db.run(
      insertSql('users', ['id', 'platform', 'platform_user_id', 'username', 'display_name', 'name_ok', 'banned', 'created_at', 'last_seen_at']),
      u.id, u.platform, u.platformUserId, u.username, u.displayName, b(nameOk), b(u.banned), u.createdAt, u.lastSeenAt,
    );
  }

  touchUser(id: string, at: number, field: 'commands' | 'follows' | 'gifts' = 'commands', n = 1): void {
    this.db.run(`UPDATE users SET last_seen_at = ?, ${field} = ${field} + ? WHERE id = ?`, at, n, id);
  }

  setBanned(userId: string, banned: boolean): void {
    this.db.run('UPDATE users SET banned = ? WHERE id = ?', b(banned), userId);
  }

  // --- Klub -------------------------------------------------------------------------------------

  saveClub(c: ClubRecord): void {
    this.db.run(
      insertSql('clubs', ['id', 'name', 'short', 'city', 'nickname', 'colors', 'stadium', 'capacity', 'coach', 'formation', 'style', 'reputation', 'balance', 'academy'],
        'ON CONFLICT(id) DO UPDATE SET formation=excluded.formation, style=excluded.style, reputation=excluded.reputation, balance=excluded.balance, academy=excluded.academy, coach=excluded.coach'),
      c.id, c.name, c.short, c.city, c.nickname, j(c.colors), c.stadium, c.capacity, c.coach, c.formation, c.style, c.reputation, c.balance, c.academy,
    );
  }

  clubs(): ClubRecord[] {
    return this.db.all('SELECT * FROM clubs ORDER BY id').map((r) => ({
      id: r.id as string, name: r.name as string, short: r.short as string, city: r.city as string, nickname: r.nickname as string,
      colors: JSON.parse(r.colors as string) as ClubRecord['colors'], stadium: r.stadium as string, capacity: r.capacity as number, coach: r.coach as string,
      formation: r.formation as ClubRecord['formation'], style: r.style as ClubRecord['style'], reputation: r.reputation as number, balance: r.balance as number, academy: r.academy as number,
    }));
  }

  // --- Pemain -----------------------------------------------------------------------------------

  savePlayer(p: PlayerRecord): void {
    this.db.run(
      PLAYER_UPSERT,
      p.id, p.userId, b(p.isViewer), p.name, p.displayName, p.number, p.age, p.nationality, p.position, j(p.altPositions), p.foot, p.weakFoot, p.heightCm, j(p.look), p.clubId,
      p.parentClubId, p.loanUntilSeason, p.contractUntilSeason, p.wage, p.marketValue, p.level, p.xp, p.overall, p.potential, p.morale, p.fitness, p.injury?.name ?? null,
      p.injury?.matches ?? 0, p.suspendedMatches, p.squadRole, p.status, p.trainingFocus, p.waited, p.appearances, p.wishClubId, p.createdAt, p.lastActiveAt,
    );
    this.db.run(ATTR_UPSERT, p.id, ...ATTRIBUTE_KEYS.map((k) => p.attributes[k]));
  }

  player(id: string): PlayerRecord | null {
    const r = this.db.get(`${PLAYER_SELECT} WHERE p.id = ?`, id);
    return r ? toPlayer(r) : null;
  }

  playerByUser(userId: string): PlayerRecord | null {
    const r = this.db.get(`${PLAYER_SELECT} WHERE p.user_id = ?`, userId);
    return r ? toPlayer(r) : null;
  }

  activePlayers(): PlayerRecord[] {
    return this.db.all(`${PLAYER_SELECT} WHERE p.status = 'active' ORDER BY p.id`).map(toPlayer);
  }

  searchPlayers(o: { q?: string; clubId?: string; viewers?: boolean; status?: string; sort?: string; limit: number; offset: number }): { rows: PlayerRecord[]; total: number } {
    const where: string[] = [];
    const args: SQLInputValue[] = [];
    if (o.q) {
      where.push('(p.display_name LIKE ? OR p.name LIKE ?)');
      args.push(`%${o.q}%`, `%${o.q}%`);
    }
    if (o.clubId) {
      where.push('p.club_id = ?');
      args.push(o.clubId);
    }
    if (o.viewers !== undefined) {
      where.push('p.is_viewer = ?');
      args.push(b(o.viewers));
    }
    where.push('p.status = ?');
    args.push(o.status ?? 'active');
    const sort: Record<string, string> = { overall: 'p.overall DESC', value: 'p.market_value DESC', new: 'p.created_at DESC', name: 'p.display_name', potential: 'p.potential DESC', apps: 'p.appearances DESC' };
    const w = `WHERE ${where.join(' AND ')}`;
    const total = this.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM players p ${w}`, ...args)!.n;
    const rows = this.db.all(`${PLAYER_SELECT} ${w} ORDER BY ${sort[o.sort ?? 'overall'] ?? sort.overall}, p.id LIMIT ? OFFSET ?`, ...args, o.limit, o.offset).map(toPlayer);
    return { rows, total };
  }

  viewerCount(): number {
    return this.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM players WHERE is_viewer = 1 AND status = 'active'")!.n;
  }

  addContract(c: { playerId: string; clubId: string; kind: string; start: number; until: number; wage: number; at: number }): void {
    this.db.run(insertSql('contracts', ['player_id', 'club_id', 'kind', 'start_season', 'until_season', 'wage', 'created_at']), c.playerId, c.clubId, c.kind, c.start, c.until, c.wage, c.at);
  }

  addInjury(i: { playerId: string; matchId: string; seasonId: number; name: string; matches: number; at: number }): void {
    this.db.run(insertSql('injuries', ['player_id', 'match_id', 'season_id', 'name', 'matches', 'created_at']), i.playerId, i.matchId, i.seasonId, i.name, i.matches, i.at);
  }

  healInjuries(playerId: string, at: number): void {
    this.db.run('UPDATE injuries SET healed_at = ? WHERE player_id = ? AND healed_at IS NULL', at, playerId);
  }

  // --- Musim dan jadwal ---------------------------------------------------------------------------

  insertSeason(s: SeasonRow, at: number): void {
    this.db.run(insertSql('seasons', ['id', 'name', 'status', 'matchday', 'total_matchdays', 'club_ids', 'champion_id', 'started_at']), s.id, s.name, s.status, s.matchday, s.totalMatchdays, j(s.clubIds), s.championId, at);
  }

  currentSeason(): SeasonRow | null {
    const r = this.db.get('SELECT * FROM seasons ORDER BY id DESC LIMIT 1');
    return r ? toSeason(r) : null;
  }

  seasons(): SeasonRow[] {
    return this.db.all('SELECT * FROM seasons ORDER BY id DESC').map(toSeason);
  }

  setMatchday(id: number, matchday: number): void {
    this.db.run('UPDATE seasons SET matchday = ? WHERE id = ?', matchday, id);
  }

  finishSeason(id: number, championId: string, at: number): void {
    this.db.run("UPDATE seasons SET status = 'finished', champion_id = ?, finished_at = ? WHERE id = ?", championId, at, id);
  }

  insertFixture(f: FixtureRow): void {
    this.db.run(insertSql('fixtures', ['id', 'season_id', 'matchday', 'home_id', 'away_id', 'status', 'featured']), f.id, f.seasonId, f.matchday, f.homeId, f.awayId, f.status, b(f.featured));
  }

  fixtures(seasonId: number, matchday?: number): FixtureRow[] {
    return (matchday === undefined
      ? this.db.all('SELECT * FROM fixtures WHERE season_id = ? ORDER BY matchday, id', seasonId)
      : this.db.all('SELECT * FROM fixtures WHERE season_id = ? AND matchday = ? ORDER BY id', seasonId, matchday)
    ).map(toFixture);
  }

  setFixture(id: string, status: FixtureRow['status'], featured: boolean): void {
    this.db.run('UPDATE fixtures SET status = ?, featured = ? WHERE id = ?', status, b(featured), id);
  }

  // --- Pertandingan -------------------------------------------------------------------------------

  matchExists(id: string): boolean {
    return this.db.get('SELECT 1 AS x FROM matches WHERE id = ?', id) !== undefined;
  }

  insertMatch(m: MatchRow): void {
    this.db.run(
      insertSql('matches', ['id', 'fixture_id', 'season_id', 'matchday', 'kind', 'home_id', 'away_id', 'home_name', 'away_name', 'home_goals', 'away_goals', 'ht_home', 'ht_away', 'seed', 'featured', 'motm_id', 'team_stats', 'goals', 'checksum', 'finished_at']),
      m.id, m.fixtureId, m.seasonId, m.matchday, m.kind, m.homeId, m.awayId, m.homeName, m.awayName, m.homeGoals, m.awayGoals, m.htHome, m.htAway, m.seed, b(m.featured), m.motmId,
      j(m.teamStats), j(m.goals), m.checksum, m.finishedAt,
    );
  }

  insertEvents(matchId: string, events: readonly MatchEvent[]): void {
    const sql = insertSql('match_events', ['match_id', 'seq', 'type', 'minute', 'added', 'side', 'player_id', 'player2_id', 'x', 'y', 'value', 'detail']);
    for (const e of events) this.db.run(sql, matchId, e.id, e.type, e.minute, e.added, e.side, e.playerId ?? null, e.player2Id ?? null, e.x, e.y, e.value ?? null, e.detail ?? null);
  }

  insertPlayerStats(m: { matchId: string; seasonId: number; matchday: number; kind: MatchKind; clubId: string; cleanSheet: boolean; motm: boolean }, s: PlayerMatchStats): void {
    this.db.run(
      insertSql('player_match_stats', STAT_COLS),
      m.matchId, s.playerId, m.clubId, m.seasonId, m.matchday, m.kind, s.position, s.slot, b(s.started), s.rating, s.xg, s.xa, s.distance, s.topSpeed, b(m.cleanSheet), b(m.motm),
      ...STAT_COLUMNS.map((k) => s[k]),
    );
  }

  match(id: string): MatchRow | null {
    const r = this.db.get('SELECT * FROM matches WHERE id = ?', id);
    return r ? toMatch(r) : null;
  }

  matches(o: { seasonId?: number; matchday?: number; clubId?: string; kind?: MatchKind; featured?: boolean; limit?: number }): MatchRow[] {
    const w: string[] = [];
    const a: SQLInputValue[] = [];
    if (o.seasonId !== undefined) {
      w.push('season_id = ?');
      a.push(o.seasonId);
    }
    if (o.matchday !== undefined) {
      w.push('matchday = ?');
      a.push(o.matchday);
    }
    if (o.clubId !== undefined) {
      w.push('(home_id = ? OR away_id = ?)');
      a.push(o.clubId, o.clubId);
    }
    if (o.kind !== undefined) {
      w.push('kind = ?');
      a.push(o.kind);
    }
    if (o.featured !== undefined) {
      w.push('featured = ?');
      a.push(b(o.featured));
    }
    return this.db.all(`SELECT * FROM matches ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY finished_at DESC, id LIMIT ?`, ...a, o.limit ?? 1000).map(toMatch);
  }

  matchEvents(id: string): MatchEvent[] {
    return this.db.all('SELECT * FROM match_events WHERE match_id = ? ORDER BY seq', id).map((r) => ({
      id: r.seq as number, type: r.type as MatchEvent['type'], tick: 0, minute: r.minute as number, added: r.added as number, side: (r.side as 0 | 1 | null) ?? null,
      ...(r.player_id ? { playerId: r.player_id as string } : {}), ...(r.player2_id ? { player2Id: r.player2_id as string } : {}), x: r.x as number, y: r.y as number,
      ...(r.value !== null ? { value: r.value as number } : {}), ...(r.detail ? { detail: r.detail as string } : {}),
    }));
  }

  matchPlayers(id: string): Row[] {
    return this.db.all('SELECT s.*, p.display_name, p.is_viewer, p.number FROM player_match_stats s JOIN players p ON p.id = s.player_id WHERE s.match_id = ? ORDER BY s.rating DESC', id);
  }

  // --- Agregat ----------------------------------------------------------------------------------

  /** Statistik musim per pemain, dihitung dari baris pertandingan liga. */
  seasonStats(seasonId: number, order: 'goals' | 'assists' | 'clean_sheets' | 'avg_rating' | 'motm' = 'goals', limit = 20, minApps = 1): SeasonAggregate[] {
    const tie = order === 'goals' ? 'assists DESC, minutes ASC' : 'goals DESC, minutes ASC';
    return this.db
      .all(`SELECT player_id, MAX(club_id) AS club_id, ${AGG} FROM player_match_stats WHERE season_id = ? AND kind = 'league' GROUP BY player_id HAVING COUNT(*) >= ? ORDER BY ${order} DESC, ${tie}, player_id LIMIT ?`, seasonId, minApps, limit)
      .map(toAgg);
  }

  playerSeason(playerId: string, seasonId: number): SeasonAggregate | null {
    const r = this.db.get(`SELECT player_id, MAX(club_id) AS club_id, ${AGG} FROM player_match_stats WHERE player_id = ? AND season_id = ? AND kind = 'league' GROUP BY player_id`, playerId, seasonId);
    return r ? toAgg(r) : null;
  }

  playerRecent(playerId: string, limit = 5): { rating: number; goals: number; assists: number; minutes: number; matchId: string }[] {
    return this.db
      .all('SELECT s.rating, s.goals, s.assists, s.minutes, s.match_id FROM player_match_stats s JOIN matches m ON m.id = s.match_id WHERE s.player_id = ? ORDER BY m.finished_at DESC LIMIT ?', playerId, limit)
      .map((r) => ({ rating: r.rating as number, goals: r.goals as number, assists: r.assists as number, minutes: r.minutes as number, matchId: r.match_id as string }));
  }

  addCareer(c: { playerId: string; seasonId: number; clubId: string; goals: number; assists: number; cleanSheet: boolean; motm: boolean; minutes: number; rating: number; yellow: number; red: number }): void {
    this.db.run(
      `${insertSql('career_history', ['player_id', 'season_id', 'club_id', 'apps', 'goals', 'assists', 'clean_sheets', 'motm', 'minutes', 'rating_sum', 'yellow', 'red'])}
       ON CONFLICT(player_id, season_id, club_id) DO UPDATE SET apps=apps+1, goals=goals+excluded.goals, assists=assists+excluded.assists, clean_sheets=clean_sheets+excluded.clean_sheets,
       motm=motm+excluded.motm, minutes=minutes+excluded.minutes, rating_sum=rating_sum+excluded.rating_sum, yellow=yellow+excluded.yellow, red=red+excluded.red`,
      c.playerId, c.seasonId, c.clubId, 1, c.goals, c.assists, b(c.cleanSheet), b(c.motm), c.minutes, c.rating, c.yellow, c.red,
    );
  }

  career(playerId: string): CareerRow[] {
    return this.db.all('SELECT *, rating_sum / MAX(apps, 1) AS avg_rating FROM career_history WHERE player_id = ? ORDER BY season_id DESC', playerId).map((r) => ({ ...toAgg(r), seasonId: r.season_id as number }));
  }

  careerTotals(playerId: string): { apps: number; goals: number; assists: number; cleanSheets: number; motm: number; seasons: number; avgRating: number } {
    const r = this.db.get('SELECT COALESCE(SUM(apps),0) AS apps, COALESCE(SUM(goals),0) AS goals, COALESCE(SUM(assists),0) AS assists, COALESCE(SUM(clean_sheets),0) AS cs, COALESCE(SUM(motm),0) AS motm, COUNT(DISTINCT season_id) AS seasons, COALESCE(SUM(rating_sum),0) AS rs FROM career_history WHERE player_id = ?', playerId)!;
    const apps = r.apps as number;
    return { apps, goals: r.goals as number, assists: r.assists as number, cleanSheets: r.cs as number, motm: r.motm as number, seasons: r.seasons as number, avgRating: apps ? (r.rs as number) / apps : 0 };
  }

  // --- Transfer, penghargaan, berita ----------------------------------------------------------------

  addTransfer(t: Omit<TransferRow, 'id'> & { wage: number }): number {
    return this.db.run(
      insertSql('transfers', ['season_id', 'matchday', 'player_id', 'player_name', 'is_viewer', 'kind', 'from_club_id', 'to_club_id', 'fee', 'wage', 'reason', 'created_at']),
      t.seasonId, t.matchday, t.playerId, t.playerName, b(t.isViewer), t.kind, t.fromClubId, t.toClubId, t.fee, t.wage, t.reason, t.createdAt,
    ).lastId;
  }

  transfers(o: { id?: number; seasonId?: number; playerId?: string; kinds?: TransferKind[]; limit: number }): TransferRow[] {
    const w: string[] = [];
    const a: SQLInputValue[] = [];
    if (o.id !== undefined) {
      w.push('id = ?');
      a.push(o.id);
    }
    if (o.seasonId !== undefined) {
      w.push('season_id = ?');
      a.push(o.seasonId);
    }
    if (o.playerId) {
      w.push('player_id = ?');
      a.push(o.playerId);
    }
    if (o.kinds?.length) {
      w.push(`kind IN (${o.kinds.map(() => '?').join(',')})`);
      a.push(...o.kinds);
    }
    return this.db.all(`SELECT * FROM transfers ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`, ...a, o.limit).map((r) => ({
      id: r.id as number, seasonId: r.season_id as number, matchday: r.matchday as number, playerId: r.player_id as string, playerName: r.player_name as string, isViewer: !!r.is_viewer,
      kind: r.kind as TransferKind, fromClubId: (r.from_club_id as string | null) ?? null, toClubId: (r.to_club_id as string | null) ?? null, fee: r.fee as number, reason: r.reason as string, createdAt: r.created_at as number,
    }));
  }

  recordTransfer(seasonId?: number): TransferRow | null {
    const r = seasonId === undefined ? this.db.get<{ id: number }>("SELECT id FROM transfers WHERE kind = 'transfer' ORDER BY fee DESC, id LIMIT 1") : this.db.get<{ id: number }>("SELECT id FROM transfers WHERE kind = 'transfer' AND season_id = ? ORDER BY fee DESC, id LIMIT 1", seasonId);
    return r ? (this.transfers({ id: r.id, limit: 1 })[0] ?? null) : null;
  }

  /** false bila penghargaan yang sama sudah tercatat. */
  addAward(a: Omit<AwardRow, 'id'>): boolean {
    return this.db.run(
      `${insertSql('awards', ['season_id', 'type', 'player_id', 'player_name', 'club_id', 'value', 'detail', 'created_at'])} ON CONFLICT DO NOTHING`,
      a.seasonId, a.type, a.playerId, a.playerName, a.clubId, a.value, a.detail, a.createdAt,
    ).changes > 0;
  }

  awards(o: { seasonId?: number; playerId?: string; types?: AwardType[]; limit: number }): AwardRow[] {
    const w: string[] = [];
    const a: SQLInputValue[] = [];
    if (o.seasonId !== undefined) {
      w.push('season_id = ?');
      a.push(o.seasonId);
    }
    if (o.playerId) {
      w.push('player_id = ?');
      a.push(o.playerId);
    }
    if (o.types?.length) {
      w.push(`type IN (${o.types.map(() => '?').join(',')})`);
      a.push(...o.types);
    }
    return this.db.all(`SELECT * FROM awards ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`, ...a, o.limit).map((r) => ({
      id: r.id as number, seasonId: r.season_id as number, type: r.type as AwardType, playerId: (r.player_id as string | null) ?? null, playerName: (r.player_name as string | null) ?? null,
      clubId: (r.club_id as string | null) ?? null, value: r.value as number, detail: r.detail as string, createdAt: r.created_at as number,
    }));
  }

  addNews(kind: string, text: string, seasonId: number, at: number, payload: unknown = null): void {
    this.db.run(insertSql('news', ['season_id', 'kind', 'text', 'payload', 'created_at']), seasonId, kind, text, payload === null ? null : j(payload), at);
  }

  news(limit = 20): { id: number; kind: string; text: string; createdAt: number }[] {
    return this.db.all('SELECT id, kind, text, created_at FROM news ORDER BY id DESC LIMIT ?', limit).map((r) => ({ id: r.id as number, kind: r.kind as string, text: r.text as string, createdAt: r.created_at as number }));
  }

  // --- Pengaturan dan sesi siaran -------------------------------------------------------------------

  getSetting<T>(key: string): T | null {
    const r = this.db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
    return r ? (JSON.parse(r.value) as T) : null;
  }

  setSetting(key: string, value: unknown): void {
    this.db.run(`${insertSql('settings', ['key', 'value', 'updated_at'])} ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, j(value), Date.now());
  }

  saveLive(matchId: string, payload: unknown): void {
    this.db.run(`${insertSql('live_session', ['id', 'match_id', 'payload', 'tick', 'commands', 'updated_at'])} ON CONFLICT(id) DO UPDATE SET match_id = excluded.match_id, payload = excluded.payload, tick = excluded.tick, commands = excluded.commands, updated_at = excluded.updated_at`, 1, matchId, j(payload), 0, '[]', Date.now());
  }

  /** Autosave ringan: hanya posisi tick dan log input. State lengkap dibangun ulang dari seed. */
  updateLive(matchId: string, tick: number, commands: unknown): void {
    this.db.run('UPDATE live_session SET tick = ?, commands = ?, updated_at = ? WHERE id = 1 AND match_id = ?', tick, j(commands), Date.now(), matchId);
  }

  liveSession<T>(): { matchId: string; payload: T; tick: number; commands: unknown[]; updatedAt: number } | null {
    const r = this.db.get('SELECT * FROM live_session WHERE id = 1');
    return r ? { matchId: r.match_id as string, payload: JSON.parse(r.payload as string) as T, tick: r.tick as number, commands: JSON.parse(r.commands as string) as unknown[], updatedAt: r.updated_at as number } : null;
  }

  clearLive(matchId: string): void {
    this.db.run('DELETE FROM live_session WHERE id = 1 AND match_id = ?', matchId);
  }

  /** true bila event ini baru; false bila sudah pernah diproses, termasuk sebelum restart. */
  markProcessed(eventId: string, at: number): boolean {
    return this.db.run('INSERT INTO processed_events (id, at) VALUES (?, ?) ON CONFLICT DO NOTHING', eventId, at).changes > 0;
  }

  /** Buang detail lama agar database tidak tumbuh tanpa batas. Riwayat karier dan hasil laga tetap utuh. */
  prune(keepSeasonsFrom: number, processedBefore: number): { stats: number; events: number } {
    return this.db.tx(() => {
      const ev = this.db.run('DELETE FROM match_events WHERE match_id IN (SELECT id FROM matches WHERE season_id < ?)', keepSeasonsFrom).changes;
      const st = this.db.run('DELETE FROM player_match_stats WHERE season_id < ?', keepSeasonsFrom).changes;
      this.db.run('DELETE FROM processed_events WHERE at < ?', processedBefore);
      this.db.run('DELETE FROM news WHERE id < (SELECT COALESCE(MAX(id), 0) - 2000 FROM news)');
      return { stats: st, events: ev };
    });
  }

  counts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of ['users', 'players', 'matches', 'match_events', 'player_match_stats', 'transfers', 'awards', 'fixtures', 'seasons']) out[t] = this.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`)!.n;
    return out;
  }
}
