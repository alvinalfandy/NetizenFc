import { randomUUID } from 'node:crypto';
import {
  ageOneSeason, applyMatch, canChangePosition, changePosition, createRookie, generateName, generateNpc, type GrowthResult, HALL_OF_FAME_SCORE, isAvailable, legacyScore, marketValue, parsePosition, recover, RELATED,
  rolesFor, selectSquad, shouldRetire, toSheetPlayer, train, type TrainingResult, viewerPriority, wageFor,
} from '@nfc/career-system';
import { CommandRejected, ModerationService } from '@nfc/chat-adapter';
import type { FixtureRow, MatchKind, MatchRow, Repo, SeasonRow } from '@nfc/database';
import { type ClubDef, CLUB_BY_ID, CLUBS, computeStandings, generateFixtures, type MatchKits, resolveKits, type StandingRow } from '@nfc/league-system';
import {
  AWARD_LABELS, type AwardType, type AwardView, type AttributeKey, ATTRIBUTE_LABELS, type CareerConfig, clamp, type ClubRecord, DEFAULT_CAREER, FORMATIONS, formatMoney,
  type FormationName, KEY_EVENTS, type KitColors, type MatchConfig, type MatchResult, type PlayerMatchStats, type PlayerRecord, type PlayStyle, type Position, POSITIONS, Rng, type SeasonEndView, type SheetPlayer,
  type TeamSheet, TRANSFER_LABELS,
} from '@nfc/shared';
import { type PlayerForm, runTransferWindow, settleContracts, SQUAD_MAX, SQUAD_MIN, type TransferDeal } from '@nfc/transfer-system';
import type { AppConfig } from '../config.ts';
import type { Logger } from '../logger.ts';

/** Detik fisik per babak: 210 detik fisika diputar 1,167x menjadi 180 detik siaran. */
export const BROADCAST_HALF = 210;
export const BROADCAST_RATE = BROADCAST_HALF / 180;

const SQUAD_PLAN: readonly Position[] = [
  'GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'CAM', 'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST',
];
const PREFERRED: Record<Position, readonly number[]> = {
  GK: [1, 12, 31], CB: [4, 5, 3, 15, 23], LB: [3, 13, 33], RB: [2, 22, 32], CDM: [6, 16, 26], CM: [8, 18, 14, 28], CAM: [10, 20, 21], LW: [11, 17, 27], RW: [7, 19, 37], ST: [9, 24, 29, 99],
};

export interface Registration {
  player: PlayerRecord;
  created: boolean;
  club: ClubRecord;
}

export interface CommitMeta {
  kind: MatchKind;
  fixture: FixtureRow | null;
  featured: boolean;
  homeClub: string;
  awayClub: string;
}

/** Berita singkat tentang pemain penonton setelah sebuah laga. */
export interface Headline {
  kind: 'goal' | 'award' | 'injury';
  title: string;
  text: string;
  /** Versi pendek untuk teks berjalan. */
  brief: string;
}

export interface PlayerGrowth extends GrowthResult {
  player: PlayerRecord;
  rating: number;
}

export interface AppliedDeal {
  deal: TransferDeal;
  player: PlayerRecord;
}

/**
 * Dunia permanen: klub, pemain, musim, jadwal. Semua perubahan ditulis ke database dalam
 * transaksi; salinan di memori hanya cache agar siaran tidak pernah menunggu disk.
 */
export class World {
  readonly clubs = new Map<string, ClubRecord>();
  readonly players = new Map<string, PlayerRecord>();
  season!: SeasonRow;
  fixtures: FixtureRow[] = [];
  results: MatchRow[] = [];
  career: CareerConfig = { ...DEFAULT_CAREER };
  readonly moderation = new ModerationService();
  private rng: Rng;

  constructor(readonly repo: Repo, private readonly log: Logger, private readonly cfg: AppConfig) {
    this.rng = new Rng(`${cfg.worldSeed}-${Date.now()}`);
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  boot(): void {
    const applied = this.repo.db.migrate();
    if (applied.length) this.log.info('db', `Migrasi diterapkan: ${applied.join(', ')}`);
    if (this.repo.clubs().length === 0) {
      this.log.info('world', 'Database kosong, membangun dunia awal');
      this.repo.db.tx(() => this.createWorld());
    }
    this.reload();
    this.log.info('world', `${this.clubs.size} klub, ${this.players.size} pemain (${this.viewers().length} penonton), ${this.season.name} matchday ${this.season.matchday}`);
  }

  reload(): void {
    this.clubs.clear();
    for (const c of this.repo.clubs()) this.clubs.set(c.id, c);
    this.players.clear();
    for (const p of this.repo.activePlayers()) this.players.set(p.id, p);
    this.season = this.repo.currentSeason()!;
    this.fixtures = this.repo.fixtures(this.season.id);
    this.results = this.repo.matches({ seasonId: this.season.id, kind: 'league' });
    this.career = { ...DEFAULT_CAREER, ...(this.repo.getSetting<Partial<CareerConfig>>('career') ?? {}) };
  }

  /** Seed dunia yang bisa direproduksi: worldSeed sama menghasilkan klub dan NPC yang sama. */
  private createWorld(): void {
    const rng = new Rng(`world-${this.cfg.worldSeed}`);
    const now = Date.now();
    for (const d of CLUBS) {
      this.repo.saveClub({
        id: d.id, name: d.name, short: d.short, city: d.city, nickname: d.nickname, colors: d.colors, stadium: d.stadium, capacity: d.capacity, coach: d.coach,
        formation: d.formation, style: d.style, reputation: d.reputation, balance: d.budget, academy: d.academy,
      });
      const taken = new Set<string>();
      const used = new Set<number>();
      SQUAD_PLAN.forEach((pos, i) => {
        const depth = SQUAD_PLAN.slice(0, i).filter((q) => q === pos).length;
        const p = this.makeNpc(rng, d, pos, d.level - depth * 3.4 + rng.gauss(0, 2.2) + (depth === 0 ? 2 : 0), rng.int(18, 33), taken, used, 1, now);
        this.repo.savePlayer(p);
      });
    }
    this.openSeason(1, CLUBS.slice(0, this.cfg.leagueSize).map((c) => c.id), now);
  }

  private makeNpc(rng: Rng, club: ClubDef | ClubRecord, pos: Position, target: number, age: number, taken: Set<string>, used: Set<number>, season: number, now: number): PlayerRecord {
    const n = generateNpc(rng, pos, target, age);
    const nm = generateName(rng, taken);
    const id = `npc-${[1, 2, 3, 4].map(() => Math.floor(rng.next() * 0x10000).toString(16).padStart(4, '0')).join('')}`;
    const value = marketValue({ overall: n.overall, potential: n.potential, age });
    return {
      id, userId: null, isViewer: false, name: nm.full, displayName: nm.display, number: this.freeNumber(pos, used), age, nationality: nm.nationality, position: pos, altPositions: [],
      foot: n.foot, weakFoot: n.weakFoot, heightCm: n.heightCm, look: n.look, clubId: club.id, parentClubId: null, loanUntilSeason: null, contractUntilSeason: season + rng.int(1, 4),
      wage: wageFor(value, club.reputation), marketValue: value, level: 1, xp: 0, overall: n.overall, potential: n.potential, morale: rng.int(48, 72), fitness: 100, injury: null,
      suspendedMatches: 0, squadRole: 'rotation', status: 'active', attributes: n.attributes, trainingFocus: null, waited: 0, appearances: 0, createdAt: now, lastActiveAt: now, wishClubId: null,
    };
  }

  private freeNumber(pos: Position, used: Set<number>): number {
    for (const n of PREFERRED[pos]) {
      if (!used.has(n)) {
        used.add(n);
        return n;
      }
    }
    for (let n = 2; n < 100; n++) {
      if (!used.has(n)) {
        used.add(n);
        return n;
      }
    }
    return 99;
  }

  private openSeason(id: number, clubIds: string[], now: number): void {
    const pairs = generateFixtures(clubIds, `${this.cfg.worldSeed}-${id}`);
    const total = 2 * (clubIds.length - 1);
    this.repo.insertSeason({ id, name: `Musim ${id}`, status: 'active', matchday: 1, totalMatchdays: total, clubIds, championId: null }, now);
    pairs.forEach((f, i) => {
      this.repo.insertFixture({ id: `s${id}-m${String(f.matchday).padStart(2, '0')}-${String(i).padStart(3, '0')}`, seasonId: id, matchday: f.matchday, homeId: f.home, awayId: f.away, status: 'scheduled', featured: false });
    });
  }

  // -------------------------------------------------------------------------
  // Kueri
  // -------------------------------------------------------------------------

  club(id: string): ClubRecord {
    const c = this.clubs.get(id);
    if (!c) throw new Error(`Klub tidak dikenal: ${id}`);
    return c;
  }

  squad(clubId: string): PlayerRecord[] {
    const out: PlayerRecord[] = [];
    for (const p of this.players.values()) if (p.clubId === clubId) out.push(p);
    return out.sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  viewers(): PlayerRecord[] {
    return [...this.players.values()].filter((p) => p.isViewer);
  }

  todays(): FixtureRow[] {
    return this.fixtures.filter((f) => f.matchday === this.season.matchday);
  }

  standings(exclude: ReadonlySet<string> = new Set(), extra: { home: string; away: string; homeGoals: number; awayGoals: number; matchday: number }[] = []): StandingRow[] {
    return computeStandings(this.season.clubIds, [
      ...this.results.filter((m) => !exclude.has(m.id)).map((m) => ({ home: m.homeId, away: m.awayId, homeGoals: m.homeGoals, awayGoals: m.awayGoals, matchday: m.matchday })),
      ...extra,
    ]);
  }

  /** Penonton yang belum pernah tampil, terlama lebih dulu. */
  debutQueue(): PlayerRecord[] {
    return this.viewers().filter((p) => p.appearances === 0 && isAvailable(p)).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  }

  // -------------------------------------------------------------------------
  // Pendaftaran penonton
  // -------------------------------------------------------------------------

  /** Posisi paling dibutuhkan bila penonton tidak memilih. */
  private neededPosition(): Position {
    const count = new Map<Position, number>(POSITIONS.map((p) => [p, 0]));
    for (const p of this.viewers()) count.set(p.position, (count.get(p.position) ?? 0) + 1);
    const want: Record<Position, number> = { GK: 1, CB: 2, LB: 1, RB: 1, CDM: 1, CM: 2, CAM: 1.2, LW: 1.3, RW: 1.3, ST: 1.6 };
    return [...POSITIONS].sort((a, b) => count.get(a)! / want[a] - count.get(b)! / want[b])[0]!;
  }

  /** Klub yang paling membutuhkan, dengan sedikit prioritas untuk klub yang sedang tayang. */
  private clubFor(pos: Position, onAir: readonly string[]): ClubRecord {
    let best: ClubRecord | null = null;
    let bs = Infinity;
    for (const id of this.season.clubIds) {
      const v = this.squad(id).filter((p) => p.isViewer);
      const same = v.filter((p) => p.position === pos).length;
      // Pemain tersebar rata: klub dengan penonton lebih sedikit selalu didahulukan.
      const s = v.length * 1 + same * 2.2 - (onAir.includes(id) ? 2.6 : 0) + this.rng.next() * 0.8;
      if (s < bs) {
        bs = s;
        best = this.club(id);
      }
    }
    return best!;
  }

  register(req: { platform: string; platformUserId: string; username: string; position: string; at: number; onAir: readonly string[] }): Registration {
    const wanted = req.position ? parsePosition(req.position) : null;
    if (req.position && !wanted) throw new CommandRejected(`Posisi "${req.position.slice(0, 12)}" tidak dikenal. Contoh: !join ST`);
    return this.repo.db.tx(() => {
      const user = this.ensureUser(req.platform, req.platformUserId, req.username, req.at);
      if (user.banned) throw new CommandRejected('Akun ini tidak bisa mendaftar');
      const old = this.repo.playerByUser(user.id);
      if (old) {
        const live = this.players.get(old.id) ?? old;
        live.lastActiveAt = req.at;
        this.repo.savePlayer(live);
        return { player: live, created: false, club: this.club(live.clubId ?? live.parentClubId ?? this.season.clubIds[0]!) };
      }
      const pos = wanted ?? this.neededPosition();
      const club = this.clubFor(pos, req.onAir);
      const r = createRookie(`${req.platform}:${req.platformUserId}`, pos);
      const used = new Set(this.squad(club.id).map((p) => p.number));
      const value = marketValue(r);
      const p: PlayerRecord = {
        id: randomUUID(), userId: user.id, isViewer: true, name: user.displayName, displayName: user.displayName, number: this.freeNumber(pos, used), age: r.age, nationality: 'Indonesia',
        position: pos, altPositions: r.altPositions, foot: r.foot, weakFoot: r.weakFoot, heightCm: r.heightCm, look: r.look, clubId: club.id, parentClubId: null, loanUntilSeason: null,
        contractUntilSeason: this.season.id + 3, wage: wageFor(value, club.reputation), marketValue: value, level: 1, xp: 0, overall: r.overall, potential: r.potential, morale: 65, fitness: 100,
        injury: null, suspendedMatches: 0, squadRole: 'youth', status: 'active', attributes: r.attributes, trainingFocus: null, waited: 0, appearances: 0, createdAt: req.at, lastActiveAt: req.at, wishClubId: null,
      };
      this.repo.savePlayer(p);
      this.repo.addContract({ playerId: p.id, clubId: club.id, kind: 'academy', start: this.season.id, until: p.contractUntilSeason, wage: p.wage, at: req.at });
      this.repo.addTransfer({ seasonId: this.season.id, matchday: this.season.matchday, playerId: p.id, playerName: p.displayName, isViewer: true, kind: 'academy', fromClubId: null, toClubId: club.id, fee: 0, wage: p.wage, reason: 'Bergabung lewat kolom komentar', createdAt: req.at });
      this.players.set(p.id, p);
      this.makeRoom(club, pos, req.at);
      return { player: p, created: true, club };
    });
  }

  private ensureUser(platform: string, platformUserId: string, username: string, at: number): { id: string; displayName: string; banned: boolean } {
    const u = this.repo.findUser(platform, platformUserId);
    if (u) {
      this.repo.touchUser(u.id, at);
      return u;
    }
    const nm = this.moderation.displayName(username, platformUserId);
    const row = { id: randomUUID(), platform, platformUserId, username: nm.ok ? username.slice(0, 32) : nm.text, displayName: nm.text, banned: false, createdAt: at, lastSeenAt: at };
    this.repo.insertUser(row, nm.ok);
    return row;
  }

  /** NPC terlemah memberi tempat ketika skuad melebihi batas, tanpa membuat satu posisi kosong. */
  private makeRoom(club: ClubRecord, _pos: Position, at: number): void {
    const squad = this.squad(club.id);
    const npc = squad.filter((p) => !p.isViewer && !p.parentClubId);
    if (squad.length <= SQUAD_MAX || npc.length <= 6) return;
    const count = (q: Position): number => squad.filter((p) => p.position === q).length;
    const out = npc.filter((p) => count(p.position) > (p.position === 'GK' ? 2 : 1)).sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0];
    if (!out) return;
    this.apply({ playerId: out.id, kind: 'release', fromClubId: club.id, toClubId: null, fee: 0, wage: 0, contractUntilSeason: this.season.id, loanUntilSeason: null, reason: 'Memberi tempat bagi pemain baru' }, at);
  }

  playerOf(platform: string, platformUserId: string): PlayerRecord {
    const u = this.repo.findUser(platform, platformUserId);
    const p = u ? this.repo.playerByUser(u.id) : null;
    if (!p) throw new CommandRejected('Kamu belum punya pemain. Ketik !join dulu');
    return this.players.get(p.id) ?? p;
  }

  // -------------------------------------------------------------------------
  // Tindakan karier
  // -------------------------------------------------------------------------

  trainPlayer(p: PlayerRecord, text: string, at: number): TrainingResult {
    const key = text ? attributeFrom(text) : (p.trainingFocus ?? bestFocus(p));
    if (!key) throw new CommandRejected('Atribut tidak dikenal. Contoh: !latihan finishing');
    if (p.injury) throw new CommandRejected(`Masih cedera (${p.injury.name}), belum bisa latihan`);
    if (p.status !== 'active') throw new CommandRejected('Pemain sudah pensiun');
    const club = p.clubId ? this.club(p.clubId) : null;
    const r = train(p, key, this.career, club?.academy ?? 10, this.rng);
    p.lastActiveAt = at;
    this.repo.savePlayer(p);
    return r;
  }

  /** Pindah posisi utama lewat !posisi. Berlaku mulai laga berikutnya. */
  switchPosition(p: PlayerRecord, text: string, at: number): { from: Position; learned: boolean; overallBefore: number; overallAfter: number } {
    if (p.status !== 'active') throw new CommandRejected('Pemain sudah pensiun');
    const to = parsePosition(text);
    if (!to) throw new CommandRejected(`Posisi "${text.slice(0, 12)}" tidak dikenal. Contoh: !posisi LW`);
    const r = canChangePosition(p, to);
    if (!r.ok) {
      const why = {
        same: `Posisi utamamu memang ${to}`,
        keeper: 'Kiper dan pemain lapangan tidak bisa bertukar posisi',
        unrelated: `Dari ${p.position} kamu bisa pindah ke ${RELATED[p.position].join(', ')}`,
        full: `Sudah menguasai ${p.altPositions.length} posisi lain: ${p.altPositions.join(', ')}`,
        experience: `Posisi ${to} bisa dipelajari setelah ${r.matchesLeft} laga lagi`,
      };
      throw new CommandRejected(why[r.reason]);
    }
    const c = changePosition(p, to);
    p.lastActiveAt = at;
    this.repo.savePlayer(p);
    return { ...c, learned: r.learned };
  }

  wishTransfer(p: PlayerRecord, club: ClubRecord | null, at: number): void {
    p.wishClubId = club ? club.id : null;
    p.lastActiveAt = at;
    this.repo.savePlayer(p);
  }

  setClubTactics(id: string, formation?: FormationName, style?: PlayStyle): ClubRecord {
    const c = this.club(id);
    if (formation) c.formation = formation;
    if (style) c.style = style;
    this.repo.saveClub(c);
    return c;
  }

  setCareer(patch: Partial<CareerConfig>): CareerConfig {
    this.career = { ...this.career, ...patch };
    this.repo.setSetting('career', this.career);
    return this.career;
  }

  // -------------------------------------------------------------------------
  // Menyusun pertandingan
  // -------------------------------------------------------------------------

  sheet(clubId: string, kit: KitColors, gkKit: KitColors, over: { formation?: FormationName; style?: PlayStyle } = {}): TeamSheet {
    const c = this.club(clubId);
    const formation = over.formation ?? c.formation;
    const sel = selectSquad(this.squad(clubId), formation);
    const starters = sel.starters.map(toSheetPlayer);
    const captain = [...starters].sort((a, b) => b.attributes.leadership - a.attributes.leadership || (a.id < b.id ? -1 : 1))[0]!;
    return {
      clubId, name: c.name, shortName: c.short, kit, gkKit, formation, style: over.style ?? c.style, starters, bench: sel.bench.map(toSheetPlayer), captainId: captain.id,
    };
  }

  kits(home: string, away: string): MatchKits {
    return resolveKits(CLUB_BY_ID.get(home)!, CLUB_BY_ID.get(away)!);
  }

  fixtureConfig(f: FixtureRow, halfSeconds = BROADCAST_HALF): MatchConfig {
    const k = this.kits(f.homeId, f.awayId);
    return {
      matchId: `lg-${f.id}`, seed: `${this.cfg.worldSeed}-${f.id}`, home: this.sheet(f.homeId, k.home, k.homeGk), away: this.sheet(f.awayId, k.away, k.awayGk),
      halfSeconds, homeAdvantage: 1, maxSubs: 5, friendly: false,
    };
  }

  exhibitionConfig(home: string, away: string, seed: string, over: { hf?: FormationName; af?: FormationName; hs?: PlayStyle; as?: PlayStyle }, halfSeconds = BROADCAST_HALF): MatchConfig {
    const k = this.kits(home, away);
    return {
      matchId: `ex-${seed}`, seed: `exhibition-${seed}`,
      home: this.sheet(home, k.home, k.homeGk, { ...(over.hf ? { formation: over.hf } : {}), ...(over.hs ? { style: over.hs } : {}) }),
      away: this.sheet(away, k.away, k.awayGk, { ...(over.af ? { formation: over.af } : {}), ...(over.as ? { style: over.as } : {}) }),
      halfSeconds, homeAdvantage: 0, maxSubs: 5, friendly: true,
    };
  }

  /** Laga khusus pemain baru: penonton yang belum debut mengisi dua tim, sisanya NPC akademi. */
  rookieConfig(seed: string, halfSeconds = BROADCAST_HALF): MatchConfig {
    const rng = new Rng(`rookie-${seed}`);
    const queue = [...this.debutQueue()];
    if (queue.length < 22) {
      const more = this.viewers().filter((p) => p.appearances > 0 && isAvailable(p)).sort((a, b) => b.waited - a.waited || a.appearances - b.appearances || (a.id < b.id ? -1 : 1));
      queue.push(...more.slice(0, 22 - queue.length));
    }
    const slots = FORMATIONS['4-3-3'];
    const sides: (SheetPlayer | null)[][] = [slots.map(() => null), slots.map(() => null)];
    const bench: SheetPlayer[][] = [[], []];
    const fallback: PlayerRecord[] = [];
    for (const p of queue) {
      let placed = false;
      for (const s of sides[0]!.filter(Boolean).length <= sides[1]!.filter(Boolean).length ? [0, 1] : [1, 0]) {
        const i = slots.findIndex((sl, k) => sl.pos === p.position && !sides[s]![k]);
        if (i >= 0) {
          sides[s]![i] = toSheetPlayer(p);
          placed = true;
          break;
        }
      }
      if (!placed) fallback.push(p);
    }
    for (const p of fallback) {
      const s = bench[0]!.length <= bench[1]!.length ? 0 : 1;
      if (bench[s]!.length < 9) bench[s]!.push(toSheetPlayer(p));
    }
    const mk = (side: number): TeamSheet => {
      const taken = new Set<string>();
      const used = new Set(sides[side]!.filter((p): p is SheetPlayer => p !== null).map((p) => p.number));
      const fill = (pos: Position, i: number): SheetPlayer => {
        const n = generateNpc(rng, pos, 58 + rng.gauss(0, 1.5), 18);
        const nm = generateName(rng, taken);
        return { id: `tmp-${seed}-${side}-${i}`, name: nm.display, number: this.freeNumber(pos, used), position: pos, altPositions: [], foot: n.foot, weakFoot: n.weakFoot, heightCm: n.heightCm, attributes: n.attributes, overall: n.overall, fitness: 100, morale: 60, isViewer: false, look: n.look };
      };
      const starters = sides[side]!.map((p, i) => p ?? fill(slots[i]!.pos, i));
      // Nomor punggung ganda dalam satu tim diganti nomor bebas.
      const seen = new Set<number>();
      for (const p of [...starters, ...bench[side]!]) {
        while (seen.has(p.number)) p.number = (p.number % 98) + 1;
        seen.add(p.number);
      }
      const subs = [...bench[side]!];
      (['GK', 'CB', 'CM', 'ST'] as const).forEach((pos, i) => subs.push(fill(pos, 20 + i)));
      const green: KitColors = { shirt: '#1DF27A', shirt2: '#0A1428', pattern: 'chevron', shorts: '#0A1428', socks: '#1DF27A', number: '#0A1428' };
      const white: KitColors = { shirt: '#F8FAFC', shirt2: '#0A1428', pattern: 'sash', shorts: '#F8FAFC', socks: '#F8FAFC', number: '#0A1428' };
      const gk: KitColors[] = [
        { shirt: '#F472B6', shirt2: '#BE185D', pattern: 'solid', shorts: '#BE185D', socks: '#F472B6', number: '#FFFFFF' },
        { shirt: '#FB923C', shirt2: '#7C2D12', pattern: 'solid', shorts: '#7C2D12', socks: '#FB923C', number: '#FFFFFF' },
      ];
      return {
        clubId: side === 0 ? 'rookie-hijau' : 'rookie-putih', name: side === 0 ? 'Rookie Hijau' : 'Rookie Putih', shortName: side === 0 ? 'RKH' : 'RKP', kit: side === 0 ? green : white, gkKit: gk[side]!,
        formation: '4-3-3', style: 'balanced', starters, bench: subs.slice(0, 12), captainId: starters.find((p) => p.isViewer)?.id ?? starters[5]!.id,
      };
    };
    return { matchId: `rk-${seed}`, seed: `rookie-${seed}`, home: mk(0), away: mk(1), halfSeconds, homeAdvantage: 0, maxSubs: 7, friendly: true };
  }

  // -------------------------------------------------------------------------
  // Hasil pertandingan
  // -------------------------------------------------------------------------

  /**
   * Simpan hasil dan perbarui karier dalam satu transaksi. Pemanggilan kedua untuk laga yang
   * sama tidak berefek apa pun, sehingga restart di saat buruk tidak menggandakan statistik.
   */
  commitMatch(cfg: MatchConfig, r: MatchResult, meta: CommitMeta): { fresh: boolean; growth: PlayerGrowth[]; headlines: Headline[] } {
    if (this.repo.matchExists(cfg.matchId)) return { fresh: false, growth: [], headlines: [] };
    const now = Date.now();
    const growth: PlayerGrowth[] = [];
    const headlines: Headline[] = [];
    const league = meta.kind === 'league';
    const matchday = meta.fixture?.matchday ?? this.season.matchday;
    const row: MatchRow = {
      id: cfg.matchId, fixtureId: meta.fixture?.id ?? null, seasonId: this.season.id, matchday, kind: meta.kind, homeId: meta.homeClub, awayId: meta.awayClub, homeName: cfg.home.name,
      awayName: cfg.away.name, homeGoals: r.score[0], awayGoals: r.score[1], htHome: r.halfTimeScore[0], htAway: r.halfTimeScore[1], seed: cfg.seed, featured: meta.featured, motmId: r.motmId,
      teamStats: r.teams, goals: r.goals, checksum: r.checksum, finishedAt: now,
    };
    const snapshot = new Map<string, PlayerRecord>();
    try {
      this.repo.db.tx(() => {
        this.repo.insertMatch(row);
        // Laga latar hanya menyimpan momen kunci agar database tetap ramping.
        const small = new Set(['goal', 'red', 'yellow', 'injury', 'substitution', 'penalty_saved', 'penalty_missed']);
        this.repo.insertEvents(cfg.matchId, r.events.filter((e) => (meta.featured ? KEY_EVENTS.has(e.type) : small.has(e.type))));
        for (const s of r.players) {
          const p = this.players.get(s.playerId);
          if (!p || s.minutes <= 0) continue;
          snapshot.set(p.id, structuredClone(p));
          const side = s.side;
          const gf = r.score[side];
          const ga = r.score[side === 0 ? 1 : 0];
          const clubId = side === 0 ? meta.homeClub : meta.awayClub;
          const motm = r.motmId === p.id;
          const clean = ga === 0 && s.minutes >= 60 && ['GK', 'CB', 'LB', 'RB'].includes(s.position);
          this.repo.insertPlayerStats({ matchId: cfg.matchId, seasonId: this.season.id, matchday, kind: meta.kind, clubId, cleanSheet: clean, motm }, s);
          const eff: PlayerMatchStats = league ? s : { ...s, injured: false, red: 0, fitnessEnd: p.fitness };
          const g = applyMatch(p, eff, { config: league ? this.career : { ...this.career, growth: this.career.growth * 0.6 }, academy: this.clubs.get(p.clubId ?? '')?.academy ?? 12, won: gf > ga, drawn: gf === ga, motm, rng: this.rng });
          if (league) this.repo.addCareer({ playerId: p.id, seasonId: this.season.id, clubId, goals: s.goals, assists: s.assists, cleanSheet: clean && s.position === 'GK', motm, minutes: s.minutes, rating: s.rating, yellow: s.yellow, red: s.red });
          if (eff.injured && p.injury) this.repo.addInjury({ playerId: p.id, matchId: cfg.matchId, seasonId: this.season.id, name: p.injury.name, matches: p.injury.matches, at: now });
          this.repo.savePlayer(p);
          growth.push({ ...g, player: p, rating: s.rating });
          if (p.isViewer && league) headlines.push(...this.milestones(p, s, snapshot.get(p.id)!.overall, side === 0 ? cfg.away.name : cfg.home.name));
        }
        for (const h of headlines) this.repo.addNews('milestone', `${h.title}: ${h.text}`, this.season.id, now);
        if (league) {
          const played = new Set(r.players.filter((s) => s.minutes > 0).map((s) => s.playerId));
          for (const c of [meta.homeClub, meta.awayClub]) {
            for (const p of this.squad(c)) {
              if (!p.isViewer || played.has(p.id) || !isAvailable(p)) continue;
              if (!snapshot.has(p.id)) snapshot.set(p.id, structuredClone(p));
              p.waited++;
              this.repo.savePlayer(p);
            }
            const club = this.club(c);
            club.balance += Math.round((c === meta.homeClub ? club.capacity * 4.2 : 40_000) + club.reputation * 1500);
            this.repo.saveClub(club);
          }
        }
        if (meta.fixture) this.repo.setFixture(meta.fixture.id, 'finished', meta.featured);
      });
    } catch (err) {
      // Transaksi dibatalkan: kembalikan cache memori ke keadaan sebelum laga.
      for (const [id, p] of snapshot) this.players.set(id, p);
      throw err;
    }
    if (meta.fixture) {
      meta.fixture.status = 'finished';
      meta.fixture.featured = meta.featured;
      this.results.push(row);
    }
    return { fresh: true, growth, headlines };
  }

  /** Momen yang pantas menjadi berita bagi pemain penonton, paling penting lebih dulu. */
  private milestones(p: PlayerRecord, s: PlayerMatchStats, before: number, rival: string): Headline[] {
    const out: Headline[] = [];
    const club = this.clubs.get(p.clubId ?? '')?.name ?? '';
    if (s.goals >= 3) out.push({ kind: 'award', title: s.goals === 3 ? 'Hattrick' : `${s.goals} gol satu laga`, text: `${p.displayName} mencetak ${s.goals} gol ke gawang ${rival}`, brief: `${s.goals === 3 ? 'Hattrick' : `${s.goals} gol`} ${p.displayName} ke gawang ${rival}` });
    if (s.goals > 0) {
      const total = this.repo.careerTotals(p.id).goals;
      if (total === s.goals) out.push({ kind: 'goal', title: 'Gol perdana', text: `${p.displayName} mencetak gol pertamanya untuk ${club}`, brief: `Gol perdana ${p.displayName}, ${club}` });
      const mark = [100, 50, 25, 10].find((n) => total >= n && total - s.goals < n);
      if (mark) out.push({ kind: 'award', title: `${mark} gol liga`, text: `${p.displayName} mencapai ${mark} gol sepanjang karier`, brief: `${p.displayName} mencapai ${mark} gol liga` });
    }
    const step = [90, 85, 80, 75, 70].find((n) => p.overall >= n && before < n);
    if (step) out.push({ kind: 'award', title: `OVR ${step}`, text: `${p.displayName} naik ke OVR ${step} bersama ${club}`, brief: `${p.displayName} naik ke OVR ${step}` });
    if (s.injured && p.injury) out.push({ kind: 'injury', title: 'Cedera', text: `${p.displayName} absen ${p.injury.matches} laga karena ${p.injury.name.toLowerCase()}`, brief: `${p.displayName} cedera, absen ${p.injury.matches} laga` });
    return out;
  }

  // -------------------------------------------------------------------------
  // Pergantian matchday dan musim
  // -------------------------------------------------------------------------

  form(): Map<string, PlayerForm> {
    const m = new Map<string, PlayerForm>();
    for (const s of this.repo.seasonStats(this.season.id, 'goals', 100_000)) m.set(s.playerId, { avgRating: s.avgRating, goals: s.goals, assists: s.assists, minutes: s.minutes });
    return m;
  }

  /** Tim terbaik pekan ini dari rating laga liga. */
  teamOfTheWeek(matchday: number): { name: string; position: Position; rating: number; clubId: string; playerId: string }[] {
    const rows = this.repo.db.all(
      `SELECT s.player_id, s.club_id, s.position, s.rating, p.display_name FROM player_match_stats s JOIN players p ON p.id = s.player_id
       WHERE s.season_id = ? AND s.matchday = ? AND s.kind = 'league' AND s.minutes >= 45 ORDER BY s.rating DESC, s.goals DESC, s.player_id`,
      this.season.id, matchday,
    );
    const need: [Position[], number][] = [[['GK'], 1], [['LB'], 1], [['CB'], 2], [['RB'], 1], [['CDM', 'CM', 'CAM'], 3], [['LW', 'RW', 'ST'], 3]];
    const out: ReturnType<World['teamOfTheWeek']> = [];
    for (const [pos, n] of need) {
      for (const r of rows.filter((x) => pos.includes(x.position as Position)).slice(0, n)) {
        out.push({ name: r.display_name as string, position: r.position as Position, rating: r.rating as number, clubId: r.club_id as string, playerId: r.player_id as string });
      }
    }
    return out;
  }

  /** Dipanggil setelah semua laga satu matchday selesai. */
  advanceMatchday(): { deals: AppliedDeal[]; healed: PlayerRecord[]; seasonOver: boolean } {
    const md = this.season.matchday;
    const now = Date.now();
    const healed: PlayerRecord[] = [];
    let deals: AppliedDeal[] = [];
    const over = md >= this.season.totalMatchdays;
    this.repo.db.tx(() => {
      this.teamOfTheWeek(md).forEach((t, i) => this.repo.addAward({ seasonId: this.season.id, type: 'totw', playerId: t.playerId, playerName: t.name, clubId: t.clubId, value: t.rating, detail: `MD${md}#${i + 1} ${t.position}`, createdAt: now }));
      for (const p of this.players.values()) {
        if (recover(p)) {
          healed.push(p);
          this.repo.healInjuries(p.id, now);
        }
      }
      for (const id of this.season.clubIds) {
        const sq = this.squad(id);
        const roles = rolesFor(sq);
        for (const p of sq) p.squadRole = roles.get(p.id)!;
      }
      for (const p of this.players.values()) this.repo.savePlayer(p);
      if (!over) {
        const half = Math.floor(this.season.totalMatchdays / 2);
        if (md === half) deals = this.window(12, true, now);
        else if (md % 5 === 0) deals = this.window(3, false, now);
        this.repo.setMatchday(this.season.id, md + 1);
      }
    });
    if (!over) this.season.matchday = md + 1;
    return { deals, healed, seasonOver: over };
  }

  private window(maxDeals: number, loans: boolean, now: number): AppliedDeal[] {
    const list = runTransferWindow({ season: this.season.id, clubs: this.season.clubIds.map((c) => this.club(c)), players: [...this.players.values()], form: this.form() }, this.rng, { maxDeals, loans });
    return list.map((d) => this.apply(d, now));
  }

  /** Terapkan satu kesepakatan ke pemain, klub, dan catatan transfer. */
  private apply(d: TransferDeal, now: number): AppliedDeal {
    const p = this.players.get(d.playerId)!;
    const from = d.fromClubId ? this.clubs.get(d.fromClubId) : undefined;
    const to = d.toClubId ? this.clubs.get(d.toClubId) : undefined;
    if (d.kind === 'loan') {
      p.parentClubId = d.fromClubId;
      p.loanUntilSeason = d.loanUntilSeason;
    } else if (d.kind === 'loan_return') {
      p.parentClubId = null;
      p.loanUntilSeason = null;
    } else {
      p.contractUntilSeason = d.contractUntilSeason;
      if (d.wage > 0) p.wage = d.wage;
      if (d.kind !== 'renewal') p.parentClubId = null;
    }
    if (d.kind !== 'renewal') p.clubId = d.toClubId;
    if (d.toClubId && d.kind !== 'renewal') {
      const used = new Set(this.squad(d.toClubId).filter((q) => q.id !== p.id).map((q) => q.number));
      if (used.has(p.number)) p.number = this.freeNumber(p.position, used);
      p.waited = 0;
    }
    if (d.fee > 0) {
      if (from) from.balance += d.fee;
      if (to) to.balance -= d.fee;
    }
    if (from) this.repo.saveClub(from);
    if (to) this.repo.saveClub(to);
    if (p.wishClubId && p.wishClubId === d.toClubId) p.wishClubId = null;
    if (d.kind === 'release' && !p.isViewer) {
      p.status = 'retired';
      this.players.delete(p.id);
    }
    this.repo.savePlayer(p);
    if (d.kind === 'transfer' || d.kind === 'free' || d.kind === 'renewal') this.repo.addContract({ playerId: p.id, clubId: d.toClubId!, kind: d.kind, start: this.season.id, until: d.contractUntilSeason, wage: p.wage, at: now });
    this.repo.addTransfer({ seasonId: this.season.id, matchday: this.season.matchday, playerId: p.id, playerName: p.displayName, isViewer: p.isViewer, kind: d.kind, fromClubId: d.fromClubId, toClubId: d.toClubId, fee: d.fee, wage: d.wage, reason: d.reason, createdAt: now });
    if (d.kind === 'transfer' || d.kind === 'loan' || d.kind === 'free') {
      this.repo.addNews('transfer', `${TRANSFER_LABELS[d.kind]}: ${p.displayName}, ${from?.name ?? 'bebas transfer'} ke ${to?.name ?? '-'}${d.fee > 0 ? ` (${formatMoney(d.fee)})` : ''}`, this.season.id, now);
    }
    return { deal: d, player: p };
  }

  /** Tutup musim: penghargaan, kontrak, transfer, usia, pensiun, akademi, lalu buka musim baru. */
  endSeason(): { view: SeasonEndView; deals: AppliedDeal[]; retired: PlayerRecord[] } {
    const now = Date.now();
    const s = this.season;
    const table = this.standings();
    const champ = this.club(table[0]!.clubId);
    let view!: SeasonEndView;
    let deals: AppliedDeal[] = [];
    const retired: PlayerRecord[] = [];
    this.repo.db.tx(() => {
      const awards = this.seasonAwards(table, now);
      const hof = this.hallOfFame(now);
      this.repo.finishSeason(s.id, champ.id, now);
      view = { season: s.name, championId: champ.id, championName: champ.name, points: table[0]!.points, awards, hallOfFame: hof };

      const form = this.form();
      const n = table.length;
      for (const r of table) {
        const c = this.club(r.clubId);
        const prize = 3_000_000 + 22_000_000 * Math.pow((n - r.rank) / Math.max(1, n - 1), 1.6);
        const wages = this.squad(c.id).reduce((t, p) => t + p.wage, 0);
        c.balance = Math.max(2_000_000, c.balance + prize - wages * 0.6);
        c.reputation = clamp(c.reputation + ((n + 1) / 2 - r.rank) * 0.12, 35, 97);
        this.repo.saveClub(c);
      }
      const state = { season: s.id, clubs: s.clubIds.map((c) => this.club(c)), players: [...this.players.values()], form };
      const settled = settleContracts(state, this.rng).map((d) => this.apply(d, now));

      for (const p of [...this.players.values()]) {
        ageOneSeason(p, this.career);
        if (shouldRetire(p, this.career, this.rng)) {
          p.status = 'retired';
          retired.push(p);
          this.players.delete(p.id);
          this.repo.addNews('retire', `${p.displayName} pensiun pada usia ${Math.floor(p.age)} tahun`, s.id, now);
        }
        p.fitness = 100;
        p.suspendedMatches = 0;
        this.repo.savePlayer(p);
      }
      this.academyIntake(s.id + 1, now);
      this.openSeason(s.id + 1, s.clubIds, now);
      this.season = this.repo.currentSeason()!;
      this.fixtures = this.repo.fixtures(this.season.id);
      this.results = [];
      deals = [...settled.filter((d) => d.player.isViewer && d.deal.kind === 'renewal'), ...this.window(22, true, now)];
      // Simpan rincian dua musim terakhir saja; ringkasan karier tidak pernah dihapus.
      this.repo.prune(this.season.id - 2, now - 6 * 3600_000);
    });
    return { view, deals, retired };
  }

  private seasonAwards(table: readonly StandingRow[], now: number): AwardView[] {
    const s = this.season;
    const out: AwardView[] = [];
    const minApps = Math.max(1, Math.floor(s.totalMatchdays * 0.4));
    const give = (type: AwardType, playerId: string, clubId: string, value: number, text: string, detail = ''): void => {
      const p = this.players.get(playerId);
      if (!p) return;
      if (!this.repo.addAward({ seasonId: s.id, type, playerId, playerName: p.displayName, clubId, value, detail, createdAt: now })) return;
      if (type !== 'champion') out.push({ type, label: AWARD_LABELS[type], name: p.displayName, clubId, club: this.clubs.get(clubId)?.name ?? '', value: text, isViewer: p.isViewer });
    };
    const clubOf = (id: string, fallback: string): string => this.players.get(id)?.clubId ?? fallback;

    const all = this.repo.seasonStats(s.id, 'goals', 100_000);
    const boot = all[0];
    if (boot && boot.goals > 0) give('golden_boot', boot.playerId, clubOf(boot.playerId, boot.clubId), boot.goals, `${boot.goals} gol`);
    const ast = [...all].sort((a, b) => b.assists - a.assists || b.goals - a.goals)[0];
    if (ast && ast.assists > 0) give('top_assist', ast.playerId, clubOf(ast.playerId, ast.clubId), ast.assists, `${ast.assists} assist`);
    const gk = all.filter((r) => this.players.get(r.playerId)?.position === 'GK').sort((a, b) => b.cleanSheets - a.cleanSheets || b.saves - a.saves)[0];
    if (gk) give('golden_glove', gk.playerId, clubOf(gk.playerId, gk.clubId), gk.cleanSheets, `${gk.cleanSheets} clean sheet`);
    const reg = all.filter((r) => r.apps >= minApps);
    const best = [...reg].sort((a, b) => b.avgRating + b.motm * 0.01 - (a.avgRating + a.motm * 0.01))[0];
    if (best) give('pots', best.playerId, clubOf(best.playerId, best.clubId), best.avgRating, `Rating ${best.avgRating.toFixed(2)}`);
    const young = reg.filter((r) => (this.players.get(r.playerId)?.age ?? 99) < 21).sort((a, b) => b.avgRating - a.avgRating)[0];
    if (young) give('young_pots', young.playerId, clubOf(young.playerId, young.clubId), young.avgRating, `Rating ${young.avgRating.toFixed(2)}`);
    const rank = new Map(table.map((r) => [r.clubId, r.rank]));
    const impact = (r: (typeof all)[number]): number => r.goals * 3 + r.assists * 2 + r.motm * 4 + r.cleanSheets * 1.5 + (r.avgRating - 6.5) * r.apps * 0.8 - (rank.get(r.clubId) ?? 20) * 0.6;
    const mvp = [...reg].sort((a, b) => impact(b) - impact(a))[0];
    if (mvp) give('mvp', mvp.playerId, clubOf(mvp.playerId, mvp.clubId), Math.round(impact(mvp)), `${mvp.goals} gol, ${mvp.assists} assist, ${mvp.motm} kali terbaik`);
    const tr = this.repo.recordTransfer(s.id);
    if (tr) give('record_transfer', tr.playerId, tr.toClubId!, tr.fee, formatMoney(tr.fee));
    // Pemain terbaik dunia dipilih tiap satu tahun virtual.
    const span = Math.max(1, Math.round(1 / Math.max(0.05, this.career.yearsPerSeason)));
    if (s.id % span === 0) {
      const w = this.repo.db.get(
        'SELECT player_id, MAX(club_id) AS club_id, SUM(goals) AS g, SUM(assists) AS a, SUM(rating_sum) / SUM(apps) AS r, SUM(apps) AS n, SUM(motm) AS m FROM career_history WHERE season_id > ? GROUP BY player_id HAVING SUM(apps) >= ? ORDER BY (SUM(rating_sum) / SUM(apps)) * 10 + SUM(goals) * 0.12 + SUM(assists) * 0.08 + SUM(motm) * 0.3 DESC, player_id LIMIT 1',
        s.id - span, minApps * span * 0.7,
      );
      if (w) give('world_player', w.player_id as string, clubOf(w.player_id as string, w.club_id as string), w.r as number, `${w.g as number} gol, ${w.a as number} assist`);
    }
    for (const p of this.squad(table[0]!.clubId)) if ((all.find((r) => r.playerId === p.id)?.apps ?? 0) >= 3) give('champion', p.id, table[0]!.clubId, 1, '', p.id);
    this.repo.addNews('award', `${this.club(table[0]!.clubId).name} juara ${s.name} dengan ${table[0]!.points} poin`, s.id, now);
    return out;
  }

  private hallOfFame(now: number): string[] {
    const names: string[] = [];
    for (const p of this.players.values()) {
      if (p.appearances < 60) continue;
      const t = this.repo.careerTotals(p.id);
      const aw = this.repo.awards({ playerId: p.id, limit: 500 });
      if (aw.some((a) => a.type === 'hall_of_fame')) continue;
      const titles = aw.filter((a) => a.type === 'champion').length;
      const honours = aw.filter((a) => a.type !== 'champion' && a.type !== 'totw').length;
      const score = legacyScore({ appearances: t.apps, goals: t.goals, assists: t.assists, motm: t.motm, awards: honours, titles, cleanSheets: t.cleanSheets });
      if (score >= HALL_OF_FAME_SCORE && this.repo.addAward({ seasonId: this.season.id, type: 'hall_of_fame', playerId: p.id, playerName: p.displayName, clubId: p.clubId, value: score, detail: p.id, createdAt: now })) names.push(p.displayName);
    }
    return names;
  }

  /** Akademi mengisi kembali skuad dan memastikan setiap posisi punya cukup pemain. */
  private academyIntake(season: number, now: number): void {
    for (const id of this.season.clubIds) {
      const club = this.club(id);
      const squad = this.squad(id);
      const taken = new Set(squad.map((p) => p.displayName));
      const used = new Set(squad.map((p) => p.number));
      const min: Partial<Record<Position, number>> = { GK: 2, CB: 3, LB: 2, RB: 2, CDM: 1, CM: 2, CAM: 1, LW: 1, RW: 1, ST: 2 };
      const add: Position[] = [];
      for (const pos of POSITIONS) {
        const have = squad.filter((p) => p.position === pos).length;
        for (let i = have; i < (min[pos] ?? 1); i++) add.push(pos);
      }
      while (squad.length + add.length < SQUAD_MIN + 2) add.push(this.rng.pick(['CB', 'CM', 'ST', 'LW', 'RW', 'CDM'] as const));
      if (squad.length + add.length < SQUAD_MAX - 2) add.push(this.rng.pick(['CB', 'CM', 'ST', 'CAM', 'LW', 'RW'] as const));
      for (const pos of add) {
        const p = this.makeNpc(this.rng, club, pos, 50 + club.academy * 0.55 + this.rng.gauss(0, 3), this.rng.int(17, 19), taken, used, season, now);
        p.potential = clamp(p.potential + Math.round(club.academy * 0.5), p.overall, 94);
        p.squadRole = 'youth';
        this.players.set(p.id, p);
        this.repo.savePlayer(p);
        this.repo.addTransfer({ seasonId: season, matchday: 0, playerId: p.id, playerName: p.displayName, isViewer: false, kind: 'academy', fromClubId: null, toClubId: id, fee: 0, wage: p.wage, reason: 'Promosi dari akademi', createdAt: now });
      }
    }
  }

  viewerWaitOrder(clubId: string): PlayerRecord[] {
    return this.squad(clubId).filter((p) => p.isViewer && isAvailable(p)).sort((a, b) => viewerPriority(b) - viewerPriority(a) || a.createdAt - b.createdAt);
  }
}

const ATTR_ALIAS: Record<string, AttributeKey> = {
  tembakan: 'finishing', nembak: 'finishing', shooting: 'finishing', umpan: 'passing', operan: 'passing', dribel: 'dribbling', gocek: 'dribbling', kontrol: 'firstTouch', 'first touch': 'firstTouch',
  silang: 'crossing', 'umpan silang': 'crossing', tekel: 'tackling', sundulan: 'heading', heading: 'heading', 'tembakan jauh': 'longShots', 'long shot': 'longShots', 'long shots': 'longShots',
  'tendangan bebas': 'freeKick', 'free kick': 'freeKick', freekick: 'freeKick', penalti: 'penalty', visi: 'vision', keputusan: 'decisions', tenang: 'composure', ketenangan: 'composure',
  posisi: 'positioning', penempatan: 'positioning', antisipasi: 'anticipation', speed: 'pace', kecepatan: 'pace', lari: 'pace', akselerasi: 'acceleration', kekuatan: 'strength', fisik: 'strength',
  power: 'strength', kelincahan: 'agility', keseimbangan: 'balance', lompat: 'jumping', lompatan: 'jumping', refleks: 'reflexes', reflex: 'reflexes', tangkapan: 'handling', terjangan: 'diving',
  distribusi: 'distribution',
};

export function attributeFrom(text: string): AttributeKey | null {
  const q = text.trim().toLowerCase();
  const direct = (Object.keys(ATTRIBUTE_LABELS) as AttributeKey[]).find((k) => k.toLowerCase() === q || ATTRIBUTE_LABELS[k].toLowerCase() === q);
  return direct ?? ATTR_ALIAS[q] ?? null;
}

function bestFocus(p: PlayerRecord): AttributeKey {
  const by: Record<Position, AttributeKey> = { GK: 'reflexes', CB: 'tackling', LB: 'crossing', RB: 'crossing', CDM: 'anticipation', CM: 'passing', CAM: 'vision', LW: 'dribbling', RW: 'dribbling', ST: 'finishing' };
  return by[p.position];
}
