import { randomUUID } from 'node:crypto';
import { CommentaryEngine, type CommentaryContext, type CommentaryLine } from '@nfc/commentary';
import type { FixtureRow, MatchKind, MatchRow } from '@nfc/database';
import { isDerby, pickFeatured, titleContext, type StandingRow } from '@nfc/league-system';
import { MatchEngine, subsLeft } from '@nfc/match-engine';
import { toSheetPlayer } from '@nfc/career-system';
import {
  type Atmosphere, BIN_FRAME, BIN_REPLAY, type BroadcastSettings, type BroadcastState, type CardItem, clamp, type CosmeticEvent, DEFAULT_SETTINGS, FORMATIONS, FRAME_BYTES, formatMoney, type FormationName,
  type FullTimeView, giftEffects, type GoalRecord, type GoalView, hash32, type LiveInfo, type LoggedCommand, type MatchConfig, type MatchEvent, type MatchInfo, type MatchResult, type OtherMatchView, PhaseCode,
  type PlayerRecord, type PlayStyle, type Position, type ReplayInfo, type SceneType, type ServerMessage, type SheetPlayer, type Side, type StageItem, type TickerItem, TICK_RATE, TRANSFER_LABELS,
} from '@nfc/shared';
import type { AppConfig } from '../config.ts';
import type { Logger } from '../logger.ts';
import type { MatchPool } from '../match/pool.ts';
import { leaders, pitchPlayer, playerCard, seasonLine, sheetIndex, tableView, teamInfo } from '../world/views.ts';
import { type AppliedDeal, BROADCAST_HALF, BROADCAST_RATE, type CommitMeta, type Headline, type PlayerGrowth, type World } from '../world/world.ts';

/** Label kartu berita untuk kejadian yang hanya relevan selama laga berjalan. */
const ON_PITCH = 'Dari lapangan';

export type SpeedMode = 'broadcast' | 'realtime' | 'fast2' | 'fast4' | 'fast8' | 'max';

export interface Hub {
  send(msg: ServerMessage): void;
  binary(buf: Uint8Array): void;
  readonly clients: number;
}

interface LiveMatch {
  cfg: MatchConfig;
  meta: CommitMeta;
  engine: MatchEngine;
  info: MatchInfo;
  commentary: CommentaryEngine;
  derby: boolean;
  names: Map<string, { p: SheetPlayer; side: Side }>;
  momentum: number[];
  mom: number;
  momAt: number;
  /** Hasil laga lain pada matchday yang sama, dibuka mengikuti jam laga siaran. */
  others: { fixture: FixtureRow; row: MatchRow | null }[];
  shown: Set<string>;
  tableBefore: Map<string, number>;
  subsAnnounced: number;
  /** Berita pemain penonton dari laga lain, ditahan sampai laga siaran selesai. */
  headlines: Headline[];
}

interface SavedLive {
  cfg: MatchConfig;
  meta: CommitMeta;
  atmosphere: Atmosphere;
  attendance: number;
  tags: string[];
}

export interface ExhibitionRequest {
  home: string;
  away: string;
  hf?: FormationName;
  af?: FormationName;
  hs?: PlayStyle;
  as?: PlayStyle;
}

export interface SimProgress {
  active: boolean;
  label: string;
  done: number;
  total: number;
  startedAt: number;
}

/** Durasi adegan siaran, milidetik. */
const SCENE_MS = { preview: 15_000, lineup: 15_000, halftime: 15_000, fulltime: 45_000, season: 45_000 } as const;
const REPLAY_BEFORE = 5.4;
const REPLAY_AFTER = 1.2;

/**
 * Sutradara siaran: menjalankan laga unggulan pada waktu nyata, mengatur adegan, grafis,
 * replay, komentar, dan memicu laga latar. Satu-satunya penulis BroadcastState.
 */
export class Director {
  readonly instanceId = randomUUID();
  readonly state: BroadcastState;
  live: LiveMatch | null = null;
  speed: SpeedMode = 'broadcast';
  paused = false;
  sim: SimProgress = { active: false, label: '', done: 0, total: 0, startedAt: 0 };
  readonly tickTimes: number[] = [];

  private hub: Hub;
  private timer: NodeJS.Timeout | null = null;
  private last = 0;
  private acc = 0;
  private sceneEnd = Infinity;
  private busy = false;
  private stopped = false;
  private nextId = 1;
  private exhibitionQueue: ExhibitionRequest[] = [];
  private lastExhibition: ExhibitionRequest | null = null;
  private lastKind: MatchKind = 'league';
  private halfForNext = BROADCAST_HALF;
  private cards: CardItem[] = [];
  private cardUntil = 0;
  private stage: StageItem[] = [];
  private stageUntil = 0;
  private toastAt = 0;
  private replayAt: { at: number; goal: GoalRecord; tick: number } | null = null;
  private replayUntil = 0;
  private replayId = 0;
  private timed: { at: number; fn: () => void }[] = [];
  private sentAt = 0;
  private statsAt = 0;
  private saveAt = 0;
  private slowAt = 0;
  private frameOut = new Uint8Array(FRAME_BYTES + 1);

  constructor(private readonly world: World, private readonly pool: MatchPool, private readonly log: Logger, private readonly cfg: AppConfig, hub: Hub) {
    this.hub = hub;
    this.frameOut[0] = BIN_FRAME;
    const settings = { ...DEFAULT_SETTINGS, ...(world.repo.getSetting<Partial<BroadcastSettings>>('broadcast') ?? {}) };
    this.state = {
      instanceId: this.instanceId, serverTime: Date.now(), scene: { type: 'idle', startedAt: Date.now(), duration: 0 },
      season: this.seasonInfo(), match: null, live: null, table: [], scorers: [], assists: [], others: [], next: [], ticker: [],
      queue: { viewers: 0, waitingDebut: 0, nextEstimateMin: null, pendingCards: 0 }, featured: null, fulltime: null, halftime: null, seasonEnd: null, spotlight: [], settings,
    };
  }

  setHub(h: Hub): void {
    this.hub = h;
  }

  // -------------------------------------------------------------------------
  // Siklus hidup
  // -------------------------------------------------------------------------

  start(): void {
    this.refreshLeague();
    if (!this.recoverLive()) this.guard('mulai laga', this.beginNext());
    this.last = performance.now();
    this.timer = setInterval(() => this.loop(), 14);
  }

  /** Hentikan ketukan dan simpan posisi laga agar bisa dilanjutkan persis dari sini. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.saveLive();
  }

  private guard(what: string, p: Promise<unknown>): void {
    p.catch((err) => {
      this.log.error('director', `Gagal: ${what}`, err);
      this.busy = false;
      // Jangan biarkan siaran mati: coba lagi setelah jeda singkat.
      this.after(3000, () => {
        if (!this.live && !this.sim.active) this.guard('coba lagi', this.beginNext());
      });
    });
  }

  private after(ms: number, fn: () => void): void {
    this.timed.push({ at: performance.now() + ms, fn });
  }

  private id(): number {
    return this.nextId++;
  }

  patch(p: Partial<BroadcastState>): void {
    Object.assign(this.state, p);
    this.hub.send({ t: 'patch', p });
  }

  snapshot(): BroadcastState {
    this.state.serverTime = Date.now();
    return this.state;
  }

  private setScene(type: SceneType, ms: number, note?: string): void {
    const d = type === 'live' ? 0 : ms * this.cfg.sceneScale;
    this.sceneEnd = d > 0 ? performance.now() + d : Infinity;
    this.patch({ scene: { type, startedAt: Date.now(), duration: d, ...(note ? { note } : {}) } });
  }

  // -------------------------------------------------------------------------
  // Ketukan utama
  // -------------------------------------------------------------------------

  private loop(): void {
    if (this.stopped) return;
    const now = performance.now();
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (this.timed.length > 0) {
      const due = this.timed.filter((t) => t.at <= now);
      if (due.length) {
        this.timed = this.timed.filter((t) => t.at > now);
        for (const t of due) t.fn();
      }
    }
    try {
      this.pumpOverlays(now);
      if (!this.busy) this.advance(now, dt);
      this.slowRefresh(now);
    } catch (err) {
      this.log.error('director', 'Galat di loop siaran', err);
    }
  }

  private advance(now: number, dt: number): void {
    const m = this.live;
    if (!m) return;
    const scene = this.state.scene.type;
    if (scene === 'live') {
      this.stepEngine(m, now, dt);
      return;
    }
    if (this.paused || now < this.sceneEnd) return;
    if (scene === 'preview') this.setScene('lineup', SCENE_MS.lineup);
    else if (scene === 'lineup' || scene === 'halftime') {
      this.patch({ halftime: null });
      this.setScene('live', 0);
    } else if (scene === 'fulltime') {
      this.busy = true;
      this.guard('tutup laga', this.closeMatch().then(() => { this.busy = false; }));
    } else if (scene === 'season') {
      this.busy = true;
      this.guard('musim baru', this.beginNext().then(() => { this.busy = false; }));
    }
  }

  rate(): number {
    const base = this.live?.info.baseRate ?? BROADCAST_RATE;
    switch (this.speed) {
      case 'fast2': return base * 2;
      case 'fast4': return base * 4;
      case 'fast8': return base * 8;
      case 'max': return 200;
      default: return base;
    }
  }

  private stepEngine(m: LiveMatch, now: number, dt: number): void {
    if (this.paused) return;
    const rate = this.rate();
    this.acc += dt * TICK_RATE * rate;
    const maxSteps = rate > 20 ? 600 : 90;
    let n = Math.min(maxSteps, Math.floor(this.acc));
    this.acc -= n;
    if (this.acc > maxSteps) this.acc = 0;
    if (n === 0) return;
    const e = m.engine;
    const t0 = performance.now();
    const steps = n;
    while (n-- > 0 && !e.finished) {
      const wasHalf = e.half === 1;
      e.step();
      if (rate <= BROADCAST_RATE * 2.1) this.sendFrame(e);
      this.trackMomentum(m);
      if (e.atHalfTime && wasHalf) break;
    }
    if (rate > BROADCAST_RATE * 2.1 && now - this.sentAt > 25) {
      this.sentAt = now;
      this.sendFrame(e);
    }
    this.tickTimes.push((performance.now() - t0) / steps);
    if (this.tickTimes.length > 300) this.tickTimes.shift();

    const idle = m.commentary.onIdle(this.context(m));
    if (idle) this.say(idle);

    if (this.replayAt && e.w.tick >= this.replayAt.tick && rate <= BROADCAST_RATE * 1.05) this.sendReplay(m, this.replayAt.goal);
    else if (this.replayAt && rate > BROADCAST_RATE * 1.05) this.replayAt = null;

    if (now - this.statsAt > 900) {
      this.statsAt = now;
      this.patch({ live: this.liveInfo(m) });
      this.revealOthers(m);
      this.updateFeatured(m);
    }
    if (now - this.saveAt > 2000) {
      this.saveAt = now;
      this.saveLive();
    }
    if (e.finished) this.onFullTime(m);
    else if (e.atHalfTime) this.onHalfTime(m);
  }

  private sendFrame(e: MatchEngine): void {
    if (this.hub.clients === 0) return;
    this.frameOut.set(e.frameBytes, 1);
    this.hub.binary(this.frameOut);
  }

  /** Posisi terakhir untuk layar yang baru tersambung, supaya laga yang sedang dijeda pun langsung tampil benar. */
  lastFrame(): Uint8Array | null {
    const e = this.live?.engine;
    const scene = this.state.scene.type;
    if (!e || e.w.tick === 0 || (scene !== 'live' && scene !== 'halftime' && scene !== 'fulltime')) return null;
    this.frameOut.set(e.frameBytes, 1);
    return this.frameOut.slice();
  }

  private saveLive(): void {
    const m = this.live;
    if (m && !m.engine.finished) this.world.repo.updateLive(m.cfg.matchId, m.engine.w.tick, m.engine.log);
  }

  // -------------------------------------------------------------------------
  // Memilih dan memulai laga
  // -------------------------------------------------------------------------

  /** Urutan: permintaan admin, laga rookie bila antrean debut panjang, lalu laga liga unggulan. */
  private async beginNext(): Promise<void> {
    const ex = this.exhibitionQueue.shift();
    if (ex) {
      this.startExhibition(ex);
      return;
    }
    const debut = this.world.debutQueue();
    const oldest = debut[0] ? Date.now() - debut[0].createdAt : 0;
    if (this.lastKind !== 'rookie' && (debut.length >= 10 || (debut.length >= 4 && oldest > 9 * 60_000))) {
      const cfg = this.world.rookieConfig(`${this.world.season.id}-${this.world.season.matchday}-${Date.now().toString(36)}`, this.halfForNext);
      this.lastKind = 'rookie';
      this.startMatch(cfg, { kind: 'rookie', fixture: null, featured: true, homeClub: cfg.home.clubId, awayClub: cfg.away.clubId }, ['Debut netizen'], []);
      return;
    }
    await this.beginLeague();
  }

  private async beginLeague(): Promise<void> {
    const w = this.world;
    const today = w.todays();
    const open = today.filter((f) => f.status !== 'finished');
    if (open.length === 0) {
      // Server berhenti tepat setelah semua laga selesai tetapi sebelum matchday ditutup.
      this.closeMatchday();
      if (this.state.scene.type !== 'season') await this.beginLeague();
      return;
    }
    const table = w.standings();
    const cands = open.map((f) => ({
      fixtureId: f.id, home: f.homeId, away: f.awayId,
      viewers: [...w.squad(f.homeId), ...w.squad(f.awayId)].filter((p) => p.isViewer && !p.injury).map((p) => ({ active: Date.now() - p.lastActiveAt < 45 * 60_000, matchesWaited: p.waited, debut: p.appearances === 0 })),
    }));
    const pick = pickFeatured(cands, table, w.season.matchday, w.season.totalMatchdays)!;
    const fx = open.find((f) => f.id === pick.fixtureId)!;
    const cfg = w.fixtureConfig(fx, this.halfForNext);
    this.lastKind = 'league';
    const others = today.filter((f) => f.id !== fx.id);
    this.startMatch(cfg, { kind: 'league', fixture: fx, featured: true, homeClub: fx.homeId, awayClub: fx.awayId }, pick.reasons.filter((r) => ['Derby', 'Papan atas', 'Penentu gelar'].includes(r)), others);
    this.guard('laga latar', this.runBackground(others));
    await Promise.resolve();
  }

  private startExhibition(ex: ExhibitionRequest): void {
    this.lastExhibition = ex;
    this.lastKind = 'exhibition';
    const cfg = this.world.exhibitionConfig(ex.home, ex.away, Date.now().toString(36), ex, this.halfForNext);
    this.startMatch(cfg, { kind: 'exhibition', fixture: null, featured: true, homeClub: ex.home, awayClub: ex.away }, ['Persahabatan'], []);
  }

  private startMatch(cfg: MatchConfig, meta: CommitMeta, tags: string[], others: FixtureRow[]): void {
    const h = hash32(cfg.seed);
    const atmosphere: Atmosphere = (['night', 'night', 'night', 'dusk', 'night', 'rain', 'day', 'night'] as const)[h % 8]!;
    const cap = this.world.clubs.get(meta.homeClub)?.capacity ?? 15000;
    const attendance = Math.round(cap * (0.62 + ((h >>> 8) % 1000) / 2700));
    const saved: SavedLive = { cfg, meta, atmosphere, attendance, tags };
    this.world.repo.saveLive(cfg.matchId, saved);
    this.mount(saved, others, []);
    this.patch({ fulltime: null, halftime: null, seasonEnd: null, spotlight: [] });
    this.setScene('preview', SCENE_MS.preview);
    this.log.info('match', `${cfg.home.name} vs ${cfg.away.name} (${meta.kind}, ${cfg.matchId})`);
  }

  /** Bangun engine dan info laga. Dipakai untuk laga baru maupun pemulihan. */
  private mount(s: SavedLive, others: FixtureRow[], script: LoggedCommand[]): LiveMatch {
    const { cfg, meta } = s;
    const w = this.world;
    const table = meta.kind === 'league' ? w.standings() : [];
    const row = (id: string): StandingRow | null => table.find((r) => r.clubId === id && r.played > 0) ?? null;
    const club = w.clubs.get(meta.homeClub);
    const league = meta.kind === 'league';
    const info: MatchInfo = {
      id: cfg.matchId, kind: meta.kind, competition: league ? 'NETIZEN PREMIER LEAGUE' : meta.kind === 'rookie' ? 'ROOKIE MATCH' : 'LAGA PERSAHABATAN',
      round: league ? `Matchday ${meta.fixture?.matchday ?? w.season.matchday}` : meta.kind === 'rookie' ? 'Panggung pemain baru' : 'Eksibisi',
      stadium: club?.stadium ?? 'NETIZEN Arena', capacity: club?.capacity ?? 15000, attendance: s.attendance, atmosphere: s.atmosphere, tags: s.tags,
      home: teamInfo(w, cfg.home, 0, FORMATIONS[cfg.home.formation], row(meta.homeClub)), away: teamInfo(w, cfg.away, 1, FORMATIONS[cfg.away.formation], row(meta.awayClub)),
      clockRate: 2700 / cfg.halfSeconds, baseRate: cfg.halfSeconds > 1000 ? 1 : BROADCAST_RATE,
    };
    const engine = new MatchEngine(cfg, { script, onEvent: (e) => this.onEvent(e) });
    const m: LiveMatch = {
      cfg, meta, engine, info, commentary: new CommentaryEngine(cfg.seed), derby: isDerby(meta.homeClub, meta.awayClub), names: sheetIndex(cfg), momentum: [], mom: 0, momAt: 0,
      others: others.map((fixture) => ({ fixture, row: w.results.find((r) => r.fixtureId === fixture.id) ?? null })), shown: new Set(), tableBefore: new Map(table.map((r) => [r.clubId, r.rank])), subsAnnounced: 0, headlines: [],
    };
    this.live = m;
    this.acc = 0;
    this.replayAt = null;
    this.patch({ match: info, live: this.liveInfo(m), others: this.othersView(m, 0), featured: null });
    this.refreshLeague();
    this.updateFeatured(m);
    return m;
  }

  /** Lanjutkan laga yang terputus: seed dan log input memutar ulang state yang sama persis. */
  private recoverLive(): boolean {
    const s = this.world.repo.liveSession<SavedLive>();
    if (!s) return false;
    if (this.world.repo.matchExists(s.matchId)) {
      this.world.repo.clearLive(s.matchId);
      return false;
    }
    try {
      const t0 = performance.now();
      const meta = s.payload.meta;
      // Pakai objek jadwal di cache agar statusnya ikut diperbarui.
      if (meta.fixture) meta.fixture = this.world.fixtures.find((f) => f.id === meta.fixture!.id) ?? null;
      if (meta.kind === 'league' && !meta.fixture) {
        this.world.repo.clearLive(s.matchId);
        return false;
      }
      this.silent = true;
      const others = meta.kind === 'league' ? this.world.todays().filter((f) => f.id !== meta.fixture!.id) : [];
      const m = this.mount(s.payload, others, s.commands as LoggedCommand[]);
      for (let i = 0; i < s.tick && !m.engine.finished; i++) {
        m.engine.step();
        this.trackMomentum(m);
      }
      this.silent = false;
      this.lastKind = meta.kind;
      if (s.tick < 5) this.setScene('preview', SCENE_MS.preview);
      else if (m.engine.finished) this.onFullTime(m);
      else this.setScene('live', 0);
      this.patch({ live: this.liveInfo(m) });
      this.revealOthers(m, true);
      this.log.info('recovery', `Melanjutkan ${s.matchId} dari tick ${s.tick} (menit ${m.engine.displayMinute().minute}) dalam ${Math.round(performance.now() - t0)} ms`);
      const missing = m.others.filter((o) => !o.row).map((o) => o.fixture);
      if (missing.length) this.guard('laga latar', this.runBackground(missing));
      return true;
    } catch (err) {
      this.silent = false;
      this.live = null;
      this.log.error('recovery', 'Laga terputus tidak bisa dipulihkan, memulai laga baru', err);
      this.world.repo.clearLive(s.matchId);
      return false;
    }
  }

  private silent = false;

  /** Laga lain dalam matchday ini, disimulasikan dengan engine yang sama di worker. */
  private async runBackground(list: readonly FixtureRow[]): Promise<void> {
    const w = this.world;
    await Promise.all(list.filter((f) => f.status !== 'finished').map(async (f) => {
      const cfg = w.fixtureConfig(f);
      const r = await this.pool.run(cfg);
      if (this.stopped) return;
      const { headlines } = w.commitMatch(cfg, r, { kind: 'league', fixture: f, featured: false, homeClub: f.homeId, awayClub: f.awayId });
      // Laga lain dibuka hasilnya mengikuti laga siaran, jadi beritanya menunggu juga.
      this.live?.headlines.push(...headlines);
      const o = this.live?.others.find((x) => x.fixture.id === f.id);
      if (o) o.row = w.results.find((x) => x.fixtureId === f.id) ?? null;
    }));
  }

  // -------------------------------------------------------------------------
  // Event pertandingan
  // -------------------------------------------------------------------------

  private who(id: string | undefined): { name: string; side: Side; isViewer: boolean; number: number } | null {
    if (!id || !this.live) return null;
    const n = this.live.names.get(id);
    return n ? { name: n.p.name, side: n.side, isViewer: n.p.isViewer, number: n.p.number } : null;
  }

  private context(m: LiveMatch): CommentaryContext {
    const e = m.engine;
    const d = e.displayMinute();
    const total = e.possessionTicks[0] + e.possessionTicks[1];
    const h = total ? Math.round((e.possessionTicks[0] / total) * 100) : 50;
    const vp = e.w.players.find((p) => p.active && p.sheet.isViewer);
    return {
      teams: [m.cfg.home.name, m.cfg.away.name], score: e.w.score, minute: d.minute, added: d.added, tick: e.w.tick, possession: [h, 100 - h],
      onPitch: [e.w.teams[0].players.filter((p) => p.active).length, e.w.teams[1].players.filter((p) => p.active).length],
      dir: [e.w.teams[0].dir, e.w.teams[1].dir],
      player: (id) => {
        const p = this.who(id);
        return p ? { name: p.name, side: p.side, isViewer: p.isViewer, goals: e.stats.get(id!)?.goals ?? 0 } : null;
      },
      derby: m.derby, points: m.meta.kind === 'league', titleSide: this.titleSide(m),
      viewerOnPitch: vp ? { name: vp.sheet.name, side: vp.side, isViewer: true, goals: 0 } : null,
    };
  }

  private titleSide(m: LiveMatch): Side | null {
    if (m.meta.kind !== 'league') return null;
    const c = titleContext(this.world.standings(), this.world.season.matchday, this.world.season.totalMatchdays).clinchers;
    const [h, a] = m.engine.w.score;
    if (h > a && c.includes(m.meta.homeClub)) return 0;
    if (a > h && c.includes(m.meta.awayClub)) return 1;
    return null;
  }

  private say(l: CommentaryLine): void {
    this.hub.send({ t: 'say', line: { id: l.id, text: l.text, tone: l.tone, side: l.side, priority: l.priority } });
  }

  private fx(kind: Extract<ServerMessage, { t: 'fx' }>['kind'], side: Side | null = null, power = 1): void {
    this.hub.send({ t: 'fx', kind, side, power });
  }

  private onEvent(e: MatchEvent): void {
    const m = this.live;
    if (!m || this.silent) return;
    for (const l of m.commentary.onEvent(e, this.context(m))) this.say(l);
    const minute = e.added > 0 ? `${e.minute}+${e.added}` : `${e.minute}`;
    switch (e.type) {
      case 'goal':
        this.onGoal(m, e, minute);
        break;
      case 'red': {
        const p = this.who(e.playerId);
        if (p) this.pushStage({ id: this.id(), kind: 'red', ms: 4200, side: p.side, name: p.name, clubId: p.side === 0 ? m.meta.homeClub : m.meta.awayClub, minute });
        this.fx('whistle');
        break;
      }
      case 'substitution':
        this.onSub(m, e, minute);
        break;
      case 'injury': {
        const p = this.who(e.playerId);
        if (p) {
          const club = p.side === 0 ? m.cfg.home.name : m.cfg.away.name;
          this.tick({ kind: 'injury', text: `Cedera: ${p.name} (${club}) menit ${minute}` });
          if (p.isViewer) this.pushStage({ id: this.id(), kind: 'news', ms: 4200, tag: ON_PITCH, title: 'Cedera', text: `${p.name} harus keluar, ${club} kehilangan pemainnya` });
        }
        this.fx('whistle');
        break;
      }
      case 'shot':
        this.fx('kick', e.side, 1);
        break;
      case 'shot_post':
        this.fx('post', e.side);
        this.fx('groan', e.side, 1);
        break;
      case 'shot_saved':
      case 'penalty_saved':
        this.fx('save', e.side, (e.value ?? 0.1) > 0.25 ? 1 : 0.5);
        break;
      case 'shot_wide':
        this.fx('groan', e.side, (e.value ?? 0.1) > 0.3 ? 1 : 0.45);
        break;
      case 'kickoff':
      case 'foul':
      case 'offside':
      case 'penalty':
        this.fx('whistle');
        break;
      case 'half_time':
      case 'full_time':
        this.fx('whistle', null, 2);
        break;
      case 'pass':
      case 'cross':
      case 'long_ball':
      case 'through_ball':
      case 'switch_play':
      case 'clearance':
        this.fx('kick', e.side, 0.35);
        break;
      default:
        break;
    }
  }

  private onGoal(m: LiveMatch, e: MatchEvent, minute: string): void {
    const g = m.engine.goals.at(-1)!;
    const side = g.side;
    const own = this.who(g.scorerId);
    const club = side === 0 ? m.info.home : m.info.away;
    const st = m.engine.stats.get(g.scorerId);
    const agg = m.meta.kind === 'league' && !g.ownGoal ? this.world.repo.playerSeason(g.scorerId, this.world.season.id) : null;
    const persisted = this.world.players.has(g.scorerId);
    const tag = g.ownGoal ? 'GOL BUNUH DIRI' : g.penalty ? 'PENALTI' : e.detail === 'freekick' ? 'TENDANGAN BEBAS' : g.header ? 'SUNDULAN' : g.distance > 21 ? 'TEMBAKAN JAUH' : st && st.goals === 3 ? 'HATTRICK' : 'GOL';
    this.patch({ live: this.liveInfo(m) });
    const matchId = m.cfg.matchId;
    this.after(450, () => {
      if (this.live?.cfg.matchId !== matchId) return;
      this.pushStage({
        id: this.id(), kind: 'goal', ms: 4300, side, scorer: g.scorerName, number: own?.number ?? 0, assist: g.assistName, minute, clubId: club.clubId, clubName: club.name, colors: club.colors,
        seasonGoals: m.meta.kind === 'league' && persisted && !g.ownGoal ? (agg?.goals ?? 0) + (st?.goals ?? 1) : null, matchGoals: st?.goals ?? 1, score: [...m.engine.w.score], isViewer: own?.isViewer ?? false,
        tag, speedKmh: g.speedKmh, distance: g.distance,
      }, true);
    });
    this.fx('net', side);
    this.fx('roar', side, 1);
    if (this.state.settings.confetti) this.fx('confetti', side, own?.isViewer ? 1.6 : 1);
    this.refreshTable(m);
    // Replay diputar saat selebrasi selesai dan pemain berjalan ke posisi kick-off.
    this.replayAt = { at: performance.now(), goal: g, tick: g.tick + Math.round(5.2 * TICK_RATE) };
  }

  private sendReplay(m: LiveMatch, g: GoalRecord): void {
    this.replayAt = null;
    const buf = m.engine.replay;
    if (!buf) return;
    const clip = buf.slice(g.tick - Math.round(REPLAY_BEFORE * TICK_RATE), g.tick + Math.round(REPLAY_AFTER * TICK_RATE));
    const frames = clip.length / FRAME_BYTES;
    if (frames < 40) return;
    const ms = 6300;
    const info: ReplayInfo = {
      id: ++this.replayId, label: g.ownGoal ? 'Gol bunuh diri' : 'Gol', minute: g.added > 0 ? `${g.minute}+${g.added}` : `${g.minute}`, scorer: g.scorerName, side: g.side, goalTick: g.tick, frames, rate: 1, ms,
    };
    const out = new Uint8Array(clip.length + 5);
    out[0] = BIN_REPLAY;
    new DataView(out.buffer).setUint32(1, info.id, true);
    out.set(clip, 5);
    this.hub.send({ t: 'replay', info });
    this.hub.binary(out);
    this.replayUntil = performance.now() + ms;
    const id = info.id;
    this.after(ms, () => this.hub.send({ t: 'replay_end', id }));
  }

  private onSub(m: LiveMatch, e: MatchEvent, minute: string): void {
    const side = e.side!;
    const p = m.engine.playerAt(e.value!);
    m.names.set(p.id, { p: p.sheet, side });
    const out = this.who(e.player2Id);
    const team = side === 0 ? m.info.home : m.info.away;
    const cap = side === 0 ? m.cfg.home.captainId : m.cfg.away.captainId;
    const pp = pitchPlayer(p.sheet, p.idx, p.slot.label, p.isGK, cap);
    const i = team.starters.findIndex((s) => s.idx === p.idx);
    if (i >= 0) team.starters[i] = pp;
    team.bench = team.bench.filter((b) => b.id !== p.id);
    this.hub.send({ t: 'sub', player: pp, side, tick: e.tick, view: { side, clubId: team.clubId, inName: p.sheet.name, inNumber: p.sheet.number, outName: out?.name ?? '', outNumber: out?.number ?? 0, inViewer: p.sheet.isViewer, minute } });
  }

  private trackMomentum(m: LiveMatch): void {
    const e = m.engine;
    if (e.phase !== PhaseCode.Play) return;
    const w = e.w;
    // Dominasi: posisi bola menurut arah serang tuan rumah, lebih berat di dekat gawang.
    const x = (w.ball.x * w.teams[0].dir) / 52.5;
    m.mom += (x * Math.abs(x) * 1.6 + (w.possSide === 0 ? 0.12 : -0.12) - m.mom) * 0.006;
    const slot = Math.floor(e.clock / 120);
    if (slot > m.momAt) {
      m.momAt = slot;
      m.momentum.push(Math.round(clamp(m.mom * 2.2, -1, 1) * 100) / 100);
    }
  }

  private onHalfTime(m: LiveMatch): void {
    this.patch({ live: this.liveInfo(m), halftime: { goalsFirst: this.goalViews(m) } });
    this.saveLive();
    this.setScene('halftime', SCENE_MS.halftime);
  }

  private onFullTime(m: LiveMatch): void {
    const r = m.engine.result();
    const { growth, headlines } = this.world.commitMatch(m.cfg, r, m.meta);
    this.world.repo.clearLive(m.cfg.matchId);
    this.patch({ live: this.liveInfo(m) });
    this.revealOthers(m, true);
    this.refreshLeague();
    this.patch({ fulltime: this.fullTimeView(m, r, growth) });
    this.setScene('fulltime', SCENE_MS.fulltime);
    this.log.info('match', `Selesai: ${m.cfg.home.name} ${r.score[0]}-${r.score[1]} ${m.cfg.away.name}, ${r.checksum}`);
    if (m.meta.kind === 'league') this.tick({ kind: 'result', text: `${m.cfg.home.name} ${r.score[0]}-${r.score[1]} ${m.cfg.away.name}` });
    this.breakingNews([...headlines, ...m.headlines]);
  }

  /** Berita pemain penonton: semuanya lewat teks berjalan, yang terbesar mendapat kartu sendiri. */
  private breakingNews(all: Headline[]): void {
    for (const h of all.slice(0, 5).reverse()) this.tick({ kind: h.kind, text: h.brief });
    const top = all.find((h) => h.kind !== 'injury') ?? all[0];
    if (top) this.pushStage({ id: this.id(), kind: 'news', ms: 5200, title: top.title, text: top.text });
  }

  private async closeMatch(): Promise<void> {
    const m = this.live;
    this.live = null;
    if (m?.meta.kind === 'league') {
      // Laga latar hampir selalu sudah selesai jauh sebelum titik ini.
      for (let i = 0; i < 600 && this.world.todays().some((f) => f.status !== 'finished'); i++) await new Promise((r) => setTimeout(r, 50));
      if (this.world.todays().some((f) => f.status !== 'finished')) await this.runBackground(this.world.todays());
      this.closeMatchday();
      if (this.state.scene.type === 'season') return;
    }
    await this.beginNext();
  }

  /** Tutup matchday: pemulihan, transfer, dan pergantian musim. */
  private closeMatchday(): void {
    const r = this.world.advanceMatchday();
    this.announceDeals(r.deals);
    for (const p of r.healed.filter((x) => x.isViewer)) this.tick({ kind: 'info', text: `${p.displayName} pulih dari cedera` });
    if (r.seasonOver) {
      const s = this.world.endSeason();
      this.log.info('season', `${s.view.season} berakhir, juara ${s.view.championName}`);
      this.patch({ seasonEnd: s.view, season: this.seasonInfo() });
      this.tick({ kind: 'award', text: `${s.view.championName} juara ${s.view.season}!` });
      this.announceDeals(s.deals);
      if (this.state.settings.confetti) this.fx('confetti', null, 2);
      this.refreshLeague();
      // Adegan musim memerlukan laga kosong; loop menunggu lewat sceneEnd.
      this.setScene('season', SCENE_MS.season);
      this.live = null;
      this.after(SCENE_MS.season * this.cfg.sceneScale + 200, () => {
        if (!this.live && this.state.scene.type === 'season') this.guard('musim baru', this.beginNext());
      });
      return;
    }
    this.refreshLeague();
  }

  private announceDeals(deals: readonly AppliedDeal[]): void {
    const w = this.world;
    const big = [...deals].filter((d) => d.deal.kind !== 'release' && d.deal.kind !== 'loan_return').sort((a, b) => Number(b.player.isViewer) - Number(a.player.isViewer) || b.deal.fee - a.deal.fee);
    big.forEach((d, i) => {
      const from = d.deal.fromClubId ? w.club(d.deal.fromClubId).name : 'Bebas transfer';
      const to = d.deal.toClubId ? w.club(d.deal.toClubId).name : '-';
      if (i < 4) {
        this.pushStage({
          id: this.id(), kind: 'transfer', ms: 5200, player: d.player.displayName, isViewer: d.player.isViewer, move: d.deal.kind, label: TRANSFER_LABELS[d.deal.kind], fromId: d.deal.fromClubId, fromName: from,
          toId: d.deal.toClubId, toName: to, fee: d.deal.fee > 0 ? formatMoney(d.deal.fee) : d.deal.kind === 'loan' ? 'Pinjaman' : d.deal.kind === 'renewal' ? `Hingga Musim ${d.deal.contractUntilSeason}` : 'Gratis', overall: d.player.overall, position: d.player.position,
        });
      }
      if (d.deal.kind !== 'renewal') this.tick({ kind: 'transfer', text: `${TRANSFER_LABELS[d.deal.kind]}: ${d.player.displayName}, ${from} ke ${to}${d.deal.fee > 0 ? ` (${formatMoney(d.deal.fee)})` : ''}` });
    });
  }

  // -------------------------------------------------------------------------
  // Tampilan turunan
  // -------------------------------------------------------------------------

  private seasonInfo(): BroadcastState['season'] {
    const s = this.world.season;
    return { id: s.id, name: s.name, matchday: s.matchday, totalMatchdays: s.totalMatchdays };
  }

  private goalViews(m: LiveMatch): GoalView[] {
    return m.engine.goals.map((g) => ({ side: g.side, scorer: g.scorerName, assist: g.assistName, minute: g.added > 0 ? `${g.minute}+${g.added}` : `${g.minute}`, penalty: g.penalty, own: g.ownGoal, isViewer: m.names.get(g.scorerId)?.p.isViewer ?? false }));
  }

  private liveInfo(m: LiveMatch): LiveInfo {
    const e = m.engine;
    const d = e.displayMinute();
    return {
      score: [...e.w.score], half: e.half, phase: e.phase, minute: d.minute, added: d.added, addedShown: e.added[e.half - 1]!, goals: this.goalViews(m), reds: [e.teamStats[0].red, e.teamStats[1].red],
      stats: [e.teamSummary(0), e.teamSummary(1)], momentum: m.momentum, paused: this.paused, rate: this.rate(),
    };
  }

  private othersView(m: LiveMatch, minute: number): OtherMatchView[] {
    const out: OtherMatchView[] = [];
    for (const o of m.others) {
      const h = this.world.club(o.fixture.homeId);
      const a = this.world.club(o.fixture.awayId);
      const goals = o.row ? o.row.goals.filter((g) => g.minute <= minute) : [];
      out.push({ home: h.short, away: a.short, homeId: h.id, awayId: a.id, score: [goals.filter((g) => g.side === 0).length, goals.filter((g) => g.side === 1).length], status: minute >= 91 ? 'ft' : 'live' });
    }
    return out;
  }

  /** Buka gol di laga lain sesuai menit laga siaran, sebagai kabar dari stadion lain. */
  private revealOthers(m: LiveMatch, all = false): void {
    if (m.others.length === 0) return;
    const minute = all && m.engine.finished ? 99 : m.engine.displayMinute().minute;
    let fresh = false;
    for (const o of m.others) {
      if (!o.row) continue;
      let h = 0;
      let a = 0;
      for (const [i, g] of o.row.goals.entries()) {
        if (g.minute > minute) break;
        if (g.side === 0) h++;
        else a++;
        const key = `${o.fixture.id}#${i}`;
        if (m.shown.has(key)) continue;
        m.shown.add(key);
        fresh = true;
        if (this.silent || all) continue;
        const text = `${o.row.homeName} ${h}-${a} ${o.row.awayName} (${g.scorerName} ${g.minute}')`;
        this.tick({ kind: 'goal', text });
        const l = m.commentary.elsewhere(text, this.context(m));
        if (l && (this.world.players.get(g.scorerId)?.isViewer ?? false)) this.say(l);
      }
    }
    if (fresh || all) {
      this.patch({ others: this.othersView(m, minute) });
      this.refreshTable(m);
    }
  }

  /** Klasemen sementara: hasil final ditambah skor berjalan matchday ini. */
  private refreshTable(m: LiveMatch | null): void {
    const w = this.world;
    if (!m || m.meta.kind !== 'league' || m.engine.finished) {
      const prev = m?.tableBefore ?? new Map<string, number>();
      this.patch({ table: tableView(w, w.standings(), prev) });
      return;
    }
    const minute = m.engine.displayMinute().minute;
    const hidden = new Set(m.others.filter((o) => o.row).map((o) => o.row!.id));
    const started = m.engine.w.tick > 0;
    const md = w.season.matchday;
    const extra = started
      ? [
        { home: m.meta.homeClub, away: m.meta.awayClub, homeGoals: m.engine.w.score[0], awayGoals: m.engine.w.score[1], matchday: md },
        ...m.others.filter((o) => o.row).map((o) => {
          const g = o.row!.goals.filter((x) => x.minute <= minute);
          return { home: o.fixture.homeId, away: o.fixture.awayId, homeGoals: g.filter((x) => x.side === 0).length, awayGoals: g.filter((x) => x.side === 1).length, matchday: md };
        }),
      ]
      : [];
    this.patch({ table: tableView(w, w.standings(hidden, extra), m.tableBefore) });
  }

  refreshLeague(): void {
    const w = this.world;
    this.refreshTable(this.live);
    const upcoming = w.fixtures.filter((f) => f.matchday === w.season.matchday + (this.live?.meta.kind === 'league' ? 1 : 0)).slice(0, 5);
    this.patch({
      season: this.seasonInfo(), scorers: leaders(w, 'goals'), assists: leaders(w, 'assists'),
      next: upcoming.map((f) => ({ label: `Matchday ${f.matchday}`, home: w.club(f.homeId).name, away: w.club(f.awayId).name, homeId: f.homeId, awayId: f.awayId })),
    });
    this.refreshQueue();
  }

  refreshQueue(): void {
    const d = this.world.debutQueue();
    this.patch({ queue: { viewers: this.world.viewers().length, waitingDebut: d.length, nextEstimateMin: d.length ? this.estimate(d[d.length - 1]!) : null, pendingCards: this.cards.length } });
  }

  /** Perkiraan menit sampai pemain terlihat di laga siaran. */
  estimate(p: PlayerRecord): number {
    const m = this.live;
    const left = m ? Math.max(0, (90 - m.engine.w.minute) / 15) + 1 : 0;
    if (m) {
      const n = m.names.get(p.id);
      if (n) return m.engine.w.players.some((q) => q.id === p.id) ? 0 : 1;
    }
    const q = this.world.debutQueue();
    const i = q.findIndex((x) => x.id === p.id);
    // Laga rookie menampung sekitar 30 pemain sekaligus; laga liga sekitar 4 debut per laga.
    const perMatch = q.length >= 10 ? 30 : 4;
    const matches = 1 + Math.floor(Math.max(0, i) / perMatch);
    return Math.round(left + 0.5 + (matches - 1) * 8.5);
  }

  private updateFeatured(m: LiveMatch): void {
    const e = m.engine;
    e.refreshRatings(false);
    const on = e.w.players.filter((p) => p.active);
    const viewers = on.filter((p) => p.sheet.isViewer);
    const pool = viewers.length > 0 ? viewers : on;
    // Bergilir di antara pemain penonton; tanpa penonton, tampilkan rating tertinggi.
    const slot = Math.floor(e.w.tick / (TICK_RATE * 24));
    const pick = viewers.length > 0 ? pool[slot % pool.length]! : [...pool].sort((a, b) => e.stats.get(b.id)!.rating - e.stats.get(a.id)!.rating || a.idx - b.idx)[0]!;
    const s = e.stats.get(pick.id)!;
    const team = pick.side === 0 ? m.info.home : m.info.away;
    const rec = this.world.players.get(pick.id);
    const stats = pick.isGK
      ? [{ label: 'Penyelamatan', value: String(s.saves) }, { label: 'Kebobolan', value: String(s.goalsConceded) }, { label: 'Umpan', value: `${s.passesCompleted}/${s.passes}` }, { label: 'Rating', value: s.rating.toFixed(1) }]
      : [{ label: 'Gol', value: String(s.goals) }, { label: 'Tembakan', value: String(s.shots) }, { label: 'Umpan', value: `${s.passesCompleted}/${s.passes}` }, { label: 'Rating', value: s.rating.toFixed(1) }];
    this.patch({
      featured: { playerId: pick.id, name: pick.sheet.name, clubId: team.clubId, clubName: team.name, position: pick.slot.pos, overall: pick.sheet.overall, potential: rec?.potential ?? pick.sheet.overall, isViewer: pick.sheet.isViewer, onPitch: true, line: viewers.length > 0 ? 'Pemain netizen di lapangan' : 'Pemain terbaik sementara', stats },
    });
  }

  private fullTimeView(m: LiveMatch, r: MatchResult, growth: PlayerGrowth[]): FullTimeView {
    const mv = r.players.find((p) => p.playerId === r.motmId);
    const team = mv ? (mv.side === 0 ? m.info.home : m.info.away) : null;
    const isV = (id: string): boolean => m.names.get(id)?.p.isViewer ?? false;
    return {
      motm: mv && team
        ? {
          playerId: mv.playerId, name: mv.name, clubId: team.clubId, clubName: team.name, colors: team.colors, rating: mv.rating, position: mv.position, isViewer: isV(mv.playerId),
          stats: mv.position === 'GK'
            ? [{ label: 'Penyelamatan', value: String(mv.saves) }, { label: 'Kebobolan', value: String(mv.goalsConceded) }, { label: 'Umpan sukses', value: String(mv.passesCompleted) }]
            : ['CB', 'LB', 'RB', 'CDM'].includes(mv.position) && mv.goals + mv.assists === 0
              ? [{ label: 'Tekel', value: String(mv.tacklesWon) }, { label: 'Intersep', value: String(mv.interceptions) }, { label: 'Sapuan', value: String(mv.clearances + mv.blocks) }]
              : [{ label: 'Gol', value: String(mv.goals) }, { label: 'Assist', value: String(mv.assists) }, { label: 'Tembakan', value: String(mv.shots) }],
        }
        : null,
      ratings: [...r.players].filter((p) => p.minutes >= 15).sort((a, b) => b.rating - a.rating).slice(0, 12).map((p) => ({ side: p.side, name: p.name, position: p.position, rating: p.rating, isViewer: isV(p.playerId), goals: p.goals })),
      results: this.othersView(m, 99),
      growth: growth.filter((g) => g.player.isViewer).sort((a, b) => b.overallAfter - b.overallBefore - (a.overallAfter - a.overallBefore) || b.rating - a.rating).slice(0, 6).map((g) => ({ name: g.player.displayName, from: g.overallBefore, to: g.overallAfter, rating: g.rating, clubId: g.player.clubId ?? '' })),
      nextLabel: this.world.debutQueue().length >= 10 && m.meta.kind !== 'rookie' ? 'Berikutnya: Rookie Match' : `Berikutnya: Matchday ${this.world.season.matchday + (m.meta.kind === 'league' ? 1 : 0)}`,
    };
  }

  // -------------------------------------------------------------------------
  // Antrean grafis
  // -------------------------------------------------------------------------

  tick(t: Omit<TickerItem, 'id'>): void {
    if (this.silent) return;
    this.patch({ ticker: [{ ...t, id: `${Date.now().toString(36)}-${this.id()}` }, ...this.state.ticker].slice(0, 14) });
  }

  private pushStage(s: StageItem, front = false): void {
    if (this.silent) return;
    if (front) {
      this.stage.unshift(s);
      this.stageUntil = 0;
    } else {
      this.stage.push(s);
      if (this.stage.length > 10) this.stage.splice(5, this.stage.length - 10);
    }
  }

  pushCard(c: CardItem, urgent = false): void {
    if (urgent) this.cards.unshift(c);
    else this.cards.push(c);
    if (this.cards.length > 400) this.cards.length = 400;
  }

  toast(who: string, text: string, tone: 'ok' | 'info' | 'warn' = 'info'): void {
    const now = performance.now();
    // Banjir perintah tidak boleh membanjiri layar.
    if (now - this.toastAt < 550) return;
    this.toastAt = now;
    this.hub.send({ t: 'toast', toast: { id: this.id(), tone, who, text } });
  }

  panel(kind: Extract<ServerMessage, { t: 'panel' }>['kind'], ms = 9000): void {
    this.hub.send({ t: 'panel', kind, ms });
  }

  private pumpOverlays(now: number): void {
    const scene = this.state.scene.type;
    // Kejadian di lapangan yang belum sempat tampil sudah basi begitu laga berhenti.
    const fromPitch = (s: StageItem): boolean => s.kind === 'goal' || s.kind === 'red' || (s.kind === 'news' && s.tag === ON_PITCH);
    if (scene !== 'live' && this.stage.some(fromPitch)) this.stage = this.stage.filter((s) => !fromPitch(s));
    // Di luar laga, kartu pemain dan berita memakai tempat yang sama: bergantian, kartu pendaftar lebih dulu.
    const shared = scene !== 'live';
    const stageFree = !shared || (this.cards.length === 0 && now >= this.cardUntil);
    if (this.stage.length > 0 && stageFree && now >= this.stageUntil && now >= this.replayUntil) {
      const urgent = this.stage[0]!.kind === 'goal' || this.stage[0]!.kind === 'red';
      // Berita transfer menunggu jeda agar tidak menutupi permainan yang sedang panas.
      const calm = scene !== 'live' || !this.live || this.live.engine.phase !== PhaseCode.Play || Math.abs(this.live.engine.w.ball.x) < 24;
      // Upacara juara tidak disela; berita penutupan bursa tampil di laga berikutnya.
      if (scene !== 'idle' && scene !== 'season' && (urgent || calm)) {
        const item = this.stage.shift()!;
        this.stageUntil = now + item.ms + 350;
        this.hub.send({ t: 'stage', item });
      }
    }
    if (this.cards.length > 0 && now >= this.cardUntil && (!shared || now >= this.stageUntil) && scene !== 'idle') {
      const joins = this.cards.filter((c) => c.kind === 'join');
      let c: CardItem;
      if (joins.length >= 7) {
        // Pendaftar membludak: gabungkan menjadi satu kartu daftar.
        const batch = joins.slice(0, 8) as Extract<CardItem, { kind: 'join' }>[];
        this.cards = this.cards.filter((x) => !batch.includes(x as never));
        c = { id: this.id(), kind: 'joins', ms: 4200, total: joins.length, names: batch.map((b) => ({ name: b.player.name, position: b.player.position, club: b.player.clubName })) };
      } else {
        c = this.cards.shift()!;
        // Antrean panjang dipercepat agar kartu tetap muncul dalam hitungan detik.
        if (this.cards.length > 3) c.ms = Math.max(2400, c.ms * 0.6);
      }
      this.cardUntil = now + c.ms + 250;
      this.hub.send({ t: 'card', card: c });
    }
  }

  private slowRefresh(now: number): void {
    if (now - this.slowAt < 4000) return;
    this.slowAt = now;
    this.refreshQueue();
  }

  // -------------------------------------------------------------------------
  // Pemain penonton
  // -------------------------------------------------------------------------

  onAirClubs(): string[] {
    const m = this.live;
    if (!m || m.meta.kind !== 'league' || m.engine.finished || m.engine.w.minute > 84) return [];
    const out: string[] = [];
    if (subsLeft(m.engine, 0) > m.engine.subQueue.filter((q) => q.side === 0).length) out.push(m.meta.homeClub);
    if (subsLeft(m.engine, 1) > m.engine.subQueue.filter((q) => q.side === 1).length) out.push(m.meta.awayClub);
    return out;
  }

  /** Pemain baru di klub yang sedang tayang langsung disiapkan sebagai pengganti. */
  tryInstantDebut(p: PlayerRecord): boolean {
    const m = this.live;
    if (!m || !this.onAirClubs().includes(p.clubId ?? '')) return false;
    const side: Side = p.clubId === m.meta.homeClub ? 0 : 1;
    if (m.names.has(p.id)) return false;
    const sheet = toSheetPlayer(p);
    m.names.set(p.id, { p: sheet, side });
    m.engine.command({ type: 'sub', side, in: sheet });
    return true;
  }

  onJoin(p: PlayerRecord): string {
    const instant = this.tryInstantDebut(p);
    const est = this.estimate(p);
    const note = instant ? 'Bersiap masuk sebagai pengganti!' : est <= 1 ? 'Segera tampil' : `Tampil sekitar ${est} menit lagi`;
    this.pushCard({ id: this.id(), kind: 'join', ms: 5000, player: playerCard(this.world, p), note });
    this.refreshQueue();
    return note;
  }

  profile(p: PlayerRecord, title = 'Profil pemain'): void {
    const est = this.estimate(p);
    const note = p.injury ? `Cedera: ${p.injury.name}, ${p.injury.matches} laga lagi` : p.suspendedMatches > 0 ? 'Skorsing 1 laga' : p.appearances === 0 ? `Debut sekitar ${est} menit lagi` : `Level ${p.level}, moral ${Math.round(p.morale)}`;
    this.pushCard({ id: this.id(), kind: 'profile', ms: 6000, player: playerCard(this.world, p), title, stats: seasonLine(this.world, p), note });
  }

  supporter(name: string, kind: 'follow' | 'gift', what: string, count = 1): void {
    if (kind === 'follow') {
      this.toast(name, 'mulai mengikuti. Terima kasih!', 'ok');
      return;
    }
    // Gift hanya memicu efek visual, dan hanya bila diaktifkan. Tidak ada pengaruh ke pertandingan.
    this.toast(name, `mengirim ${what}. Terima kasih!`, 'ok');
    if (this.state.settings.supporterFx) for (const e of giftEffects(name, what, count)) this.cosmetic(e);
  }

  /** Satu pintu untuk semua efek hiasan. Tidak menerima apa pun yang bisa menyentuh engine. */
  cosmetic(e: CosmeticEvent): void {
    switch (e.kind) {
      case 'stadium':
        this.fx('roar', null, e.power);
        this.fx('flash', null, e.power);
        break;
      case 'confetti':
        this.fx('confetti', null, e.power);
        break;
      case 'thanks':
        this.pushStage({ id: this.id(), kind: 'thanks', ms: 3200, name: e.name, text: e.text });
        break;
      case 'spotlight':
        this.patch({ spotlight: [e.name, ...this.state.spotlight.filter((n) => n !== e.name)].slice(0, 3) });
        break;
      case 'announcement':
        this.pushStage({ id: this.id(), kind: 'news', ms: 6500, tag: 'Pengumuman', title: e.title, text: e.text });
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Kendali admin
  // -------------------------------------------------------------------------

  setPaused(v: boolean): void {
    this.paused = v;
    if (this.live) this.patch({ live: this.liveInfo(this.live) });
    this.log.info('admin', v ? 'Laga dijeda' : 'Laga dilanjutkan');
  }

  setSpeed(s: SpeedMode): void {
    if (s === 'realtime') {
      this.halfForNext = 2700;
      this.speed = 'broadcast';
    } else {
      if (s === 'broadcast') this.halfForNext = BROADCAST_HALF;
      this.speed = s;
    }
    this.acc = 0;
    if (this.live) this.patch({ live: this.liveInfo(this.live) });
    this.log.info('admin', `Kecepatan: ${s}`);
  }

  get realtimeNext(): boolean {
    return this.halfForNext > 1000;
  }

  /** Lewati adegan non-laga yang sedang tampil. */
  skipScene(): void {
    if (this.state.scene.type !== 'live') this.sceneEnd = 0;
  }

  updateSettings(p: Partial<BroadcastSettings>): BroadcastSettings {
    const settings = { ...this.state.settings, ...p };
    this.world.repo.setSetting('broadcast', settings);
    this.patch({ settings });
    return settings;
  }

  /** Mulai laga persahabatan sekarang. Laga liga yang sedang berjalan diselesaikan cepat, bukan dibuang. */
  async exhibition(req: ExhibitionRequest): Promise<void> {
    this.exhibitionQueue = [req];
    await this.cutToNext();
  }

  async restartExhibition(): Promise<void> {
    if (!this.lastExhibition) throw new Error('Belum ada laga persahabatan yang bisa diulang');
    await this.exhibition(this.lastExhibition);
  }

  async startNow(): Promise<void> {
    if (this.live) {
      if (this.paused) this.setPaused(false);
      this.skipScene();
      return;
    }
    await this.cutToNext();
  }

  setTactics(side: Side, formation?: FormationName, style?: PlayStyle): void {
    const m = this.live;
    if (!m) throw new Error('Tidak ada laga berjalan');
    m.engine.command({ type: 'tactics', side, ...(formation ? { formation } : {}), ...(style ? { style } : {}) });
    const t = side === 0 ? m.info.home : m.info.away;
    if (formation) t.formation = formation;
    if (style) t.style = style;
    this.patch({ match: m.info });
  }

  /** Selesaikan laga saat ini tanpa siaran, simpan hasilnya, lalu lanjut. */
  private finishHeadless(): void {
    const m = this.live;
    if (!m) return;
    this.silent = true;
    while (!m.engine.finished) m.engine.step();
    this.silent = false;
    if (m.meta.kind !== 'exhibition' || m.engine.w.tick > 0) this.world.commitMatch(m.cfg, m.engine.result(), m.meta);
    this.world.repo.clearLive(m.cfg.matchId);
  }

  private async cutToNext(): Promise<void> {
    while (this.busy) await new Promise((r) => setTimeout(r, 30));
    this.busy = true;
    try {
      const m = this.live;
      if (m && this.state.scene.type !== 'fulltime') this.finishHeadless();
      this.stage = [];
      this.replayAt = null;
      if (this.exhibitionQueue.length > 0 && m?.meta.kind === 'league') {
        this.live = null;
        await this.waitBackground();
        this.closeMatchday();
        this.live = null;
        await this.beginNext();
      } else await this.closeMatch();
    } finally {
      this.busy = false;
    }
  }

  private async waitBackground(): Promise<void> {
    await this.runBackground(this.world.todays());
  }

  /** Simulasikan sejumlah matchday penuh tanpa siaran. Progres terlihat di layar dan dashboard. */
  async simulate(matchdays: number, label: string): Promise<{ matches: number; ms: number }> {
    if (this.sim.active) throw new Error('Simulasi lain sedang berjalan');
    while (this.busy) await new Promise((r) => setTimeout(r, 30));
    this.busy = true;
    const t0 = performance.now();
    let matches = 0;
    this.sim = { active: true, label, done: 0, total: matchdays, startedAt: Date.now() };
    try {
      if (this.live) {
        if (this.state.scene.type !== 'fulltime') this.finishHeadless();
        this.live = null;
      }
      this.setScene('idle', 0, label);
      for (let i = 0; i < matchdays && !this.stopped; i++) {
        const open = this.world.todays().filter((f) => f.status !== 'finished');
        await this.runBackground(open);
        matches += this.world.todays().length;
        const r = this.world.advanceMatchday();
        if (r.seasonOver) {
          const s = this.world.endSeason();
          this.log.info('season', `${s.view.season} berakhir, juara ${s.view.championName}`);
          this.patch({ seasonEnd: s.view });
          this.tick({ kind: 'award', text: `${s.view.championName} juara ${s.view.season}!` });
        }
        this.sim.done = i + 1;
        this.refreshLeague();
        this.patch({ scene: { ...this.state.scene, note: `${label}: ${i + 1}/${matchdays}` } });
        await new Promise((r2) => setImmediate(r2));
      }
      await this.beginNext();
    } finally {
      this.sim = { ...this.sim, active: false };
      this.busy = false;
    }
    const ms = Math.round(performance.now() - t0);
    this.log.info('sim', `${label}: ${matches} laga dalam ${(ms / 1000).toFixed(1)} detik`);
    return { matches, ms };
  }

  status(): Record<string, unknown> {
    const m = this.live;
    const e = m?.engine;
    return {
      scene: this.state.scene, paused: this.paused, speed: this.speed, realtimeNext: this.realtimeNext, rate: this.rate(), sim: this.sim,
      match: m && e
        ? {
          id: m.cfg.matchId, kind: m.meta.kind, home: m.cfg.home.name, away: m.cfg.away.name, homeId: m.meta.homeClub, awayId: m.meta.awayClub, score: e.w.score, minute: e.displayMinute(), phase: e.phase, tick: e.w.tick, half: e.half,
          viewers: [...m.names.values()].filter((n) => n.p.isViewer).length, formations: [m.info.home.formation, m.info.away.formation], styles: [m.info.home.style, m.info.away.style],
        }
        : null,
      queue: { cards: this.cards.length, stage: this.stage.length },
    };
  }

  positionOf(id: string): Position | null {
    return this.world.players.get(id)?.position ?? null;
  }
}
