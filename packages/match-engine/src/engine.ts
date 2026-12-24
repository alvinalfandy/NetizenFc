import { type BallState, createBall, speedOf, stepBall, Trajectory } from '@nfc/ball-physics';
import {
  type BallAction, decideOnBall, moveForLooseBall, moveGoalkeeper, moveInAttack, moveInDefence, type PassKind,
  setJob, setTarget, type SimPlayer, type SimTeam, STYLE_PARAMS, updateTeam, type World,
} from '@nfc/player-ai';
import {
  Anim, type AnimCode, angleDiff, BALL_R, clamp, createFrame, cyrb128, dist, DT, encodeFrame, FORMATIONS, FRAME_BYTES, type FrameData,
  FrameFlag, type GoalRecord, KEY_EVENTS, lerp, type LoggedCommand, type MatchCommand, type MatchConfig, type MatchEvent, type MatchEventType,
  type MatchResult, PhaseCode, type PhaseCodeValue, PITCH, type PlayerMatchStats, REFEREE_SLOT, Rng, type SheetPlayer, type Side,
  type TeamMatchStats, TICK_RATE,
} from '@nfc/shared';
import { blockCross, stepBlocks, stepDuels, stepKeeper, touchFreeBall, keeperSubstep } from './contacts.ts';
import { executeKick } from './kicks.ts';
import { createSimPlayer } from './player-factory.ts';
import { ReplayBuffer } from './replay.ts';
import { type ActiveRestart, beginRestart, onBallOut, stepRestart } from './restarts.ts';
import { computeRating, emptyPlayerStats, emptyTeamStats } from './stats.ts';
import { CELEBRATION_TIME } from './timing.ts';
import { type PendingSub, planSubs, queueSub, stepSubs, type SubRequest } from './substitutions.ts';

export interface PassInfo {
  by: SimPlayer;
  target: SimPlayer | null;
  kind: PassKind;
  at: number;
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  /** Rekan yang berada di posisi offside saat bola ditendang. */
  offside: SimPlayer[];
}

export interface ShotInfo {
  by: SimPlayer;
  side: Side;
  at: number;
  xg: number;
  x0: number;
  y0: number;
  distance: number;
  speed: number;
  header: boolean;
  penalty: boolean;
  freeKick: boolean;
  /** Arah tembakan awal akan masuk bila tidak disentuh siapa pun. */
  onTarget: boolean;
  gkReactAt: number;
  gkMode: 'wait' | 'stand' | 'dive' | 'beaten';
  gkSign: number;
  gkZ: number;
  touchedByKeeper: boolean;
  deflected: boolean;
  from: SimPlayer | null;
}

export interface PendingKick {
  p: SimPlayer;
  action: BallAction;
  at: number;
  firstTime: boolean;
}

export interface EngineOptions {
  /** Perintah eksternal yang diputar ulang pada tick yang sama (untuk recovery). */
  script?: LoggedCommand[];
  /** Rekam frame untuk siaran dan replay. Matikan untuk simulasi latar. */
  record?: boolean;
  onEvent?: (e: MatchEvent) => void;
}

const HALF_CLOCK = 2700;

export class MatchEngine {
  readonly w: World;
  readonly rng: Rng;
  readonly clockRate: number;
  readonly replay: ReplayBuffer | null;
  readonly frame: FrameData = createFrame();
  readonly frameBytes = new Uint8Array(FRAME_BYTES);
  readonly events: MatchEvent[] = [];
  readonly goals: GoalRecord[] = [];
  readonly log: LoggedCommand[] = [];
  readonly stats = new Map<string, PlayerMatchStats>();
  readonly teamStats: [TeamMatchStats, TeamMatchStats] = [emptyTeamStats(), emptyTeamStats()];

  phase: PhaseCodeValue = PhaseCode.PreKickoff;
  half: 1 | 2 = 1;
  clock = 0;
  added: [number, number] = [0, 0];
  private addedAnnounced: [boolean, boolean] = [false, false];
  /** Detik pertandingan yang terbuang pada babak ini, dasar injury time. */
  stoppage = 0;
  halfScore: [number, number] = [0, 0];

  restart: ActiveRestart | null = null;
  pass: PassInfo | null = null;
  shot: ShotInfo | null = null;
  pending: PendingKick | null = null;
  /** Kiper memegang bola dengan tangan. */
  held = false;
  /** Rantai umpan terakhir untuk assist. */
  lastPass: { from: SimPlayer; to: SimPlayer; at: number } | null = null;
  takeOn: SimPlayer | null = null;
  carryPace = 5;
  touchPhase = 0;
  goalAt = 0;
  goalBy: SimPlayer | null = null;
  goalSide: Side = 0;
  subQueue: SubRequest[] = [];
  subs: PendingSub[] = [];
  /** Pemain yang diusir dan sedang berjalan keluar. */
  walkers: SimPlayer[] = [];
  possessionTicks: [number, number] = [0, 0];
  lastPlayTouch = 0;
  /** Diagnostik untuk laporan simulasi. */
  readonly diag = { stillTicks: 0, maxStill: 0, stillRun: 0, turnovers: 0, deadTicks: 0, playTicks: 0, stuck: 0, maxUnowned: 0 };

  readonly ref = { x: 0, y: -12, vx: 0, vy: 0, facing: 0, speed: 0, anim: 0 as number, animTick: 0 };
  private hash = 0x811c9dc5;
  private eventId = 0;
  private readonly script: LoggedCommand[];
  private readonly onEvent: ((e: MatchEvent) => void) | undefined;
  private readonly drainK: number;

  constructor(readonly config: MatchConfig, opts: EngineOptions = {}) {
    this.rng = new Rng(config.seed);
    this.script = [...(opts.script ?? [])];
    this.onEvent = opts.onEvent;
    this.clockRate = HALF_CLOCK / config.halfSeconds;
    this.replay = opts.record === false ? null : new ReplayBuffer(TICK_RATE * 15);
    // Stamina habis dengan laju yang sama per menit pertandingan, berapa pun durasi fisiknya.
    this.drainK = 210 / config.halfSeconds;

    const mk = (side: Side): SimTeam => {
      const sheet = side === 0 ? config.home : config.away;
      const slots = FORMATIONS[sheet.formation];
      const players = slots.map((slot, i) => createSimPlayer(sheet.starters[i]!, side, side * 11 + i, slot, config.homeAdvantage));
      return {
        side, dir: side === 0 ? 1 : -1, sheet, style: sheet.style, params: { ...STYLE_PARAMS[sheet.style] }, slots, players,
        mentality: 0, lineX: -28, frontX: 8, offsideX: 0, presser: null, second: null, chaser: null, wonAt: -9, lostAt: -9,
        subsUsed: 0, nextBrain: 0,
      };
    };
    const teams: [SimTeam, SimTeam] = [mk(0), mk(1)];
    this.w = {
      tick: 0, time: 0, rng: this.rng, ball: createBall(), traj: new Trajectory(),
      players: [...teams[0].players, ...teams[1].players], teams,
      owner: null, possSide: 0, lastTouch: null, receiver: null, kickAt: -9, kicker: null, minute: 0, score: [0, 0],
      tempo: clamp(1 - (config.halfSeconds - 240) / (2700 - 240), 0, 1),
    };
    for (const t of teams) {
      for (const p of t.players) this.stats.set(p.id, emptyPlayerStats(p.sheet, t.side, p.slot.pos, p.slot.label, true));
    }
    const first: Side = this.rng.chance(0.5) ? 0 : 1;
    this.firstKick = first;
    this.setupKickoff(first, true);
  }

  private readonly firstKick: Side;

  // -------------------------------------------------------------------------
  // API publik
  // -------------------------------------------------------------------------

  get finished(): boolean {
    return this.phase === PhaseCode.FullTime;
  }

  get atHalfTime(): boolean {
    return this.phase === PhaseCode.HalfTime;
  }

  /** Terima input eksternal. Berlaku pada tick berikutnya dan dicatat untuk pemutaran ulang. */
  command(c: MatchCommand): void {
    if (this.finished) return;
    this.script.push({ tick: this.w.tick + 1, command: c });
  }

  /** Maju satu tick (1/30 detik). Memanggil saat turun minum memulai babak kedua. */
  step(): void {
    if (this.finished) return;
    const w = this.w;
    w.tick++;
    w.time = w.tick * DT;
    this.applyScript();
    if (this.phase === PhaseCode.HalfTime) this.startSecondHalf();

    const running = this.phase === PhaseCode.Play || this.phase === PhaseCode.DeadBall;
    if (running) {
      this.clock += DT * this.clockRate;
      w.minute = this.clock / 60;
      if (this.checkHalfEnd()) {
        this.capture();
        return;
      }
    }

    stepSubs(this);
    if (this.phase === PhaseCode.Goal) this.stepGoalPhase();
    else if (this.phase === PhaseCode.Play) this.stepPlay();
    else stepRestart(this);

    this.movePlayers();
    this.moveReferee();
    if (this.phase === PhaseCode.Play) this.diag.playTicks++;
    else this.diag.deadTicks++;
    this.capture();
  }

  /** Jalankan sampai selesai tanpa rendering. */
  runToEnd(maxTicks = 40000): MatchResult {
    let n = 0;
    while (!this.finished && n++ < maxTicks * Math.max(1, this.config.halfSeconds / 180)) this.step();
    return this.result();
  }

  /** Maju tepat ke tick tertentu (recovery setelah restart server). */
  fastForward(tick: number): void {
    while (!this.finished && this.w.tick < tick) this.step();
  }

  result(): MatchResult {
    this.refreshRatings(this.finished);
    const players = [...this.stats.values()].map((s) => ({ ...s }));
    let motm: PlayerMatchStats | null = null;
    for (const s of players) {
      if (s.minutes < 20) continue;
      if (!motm || s.rating > motm.rating || (s.rating === motm.rating && s.goals + s.assists > motm.goals + motm.assists)) motm = s;
    }
    return {
      matchId: this.config.matchId,
      seed: this.config.seed,
      score: [...this.w.score],
      halfTimeScore: [...this.halfScore],
      goals: this.goals.map((g) => ({ ...g })),
      teams: [this.teamSummary(0), this.teamSummary(1)],
      players,
      events: this.events.filter((e) => KEY_EVENTS.has(e.type)),
      motmId: motm ? motm.playerId : null,
      ticks: this.w.tick,
      checksum: this.checksum(),
    };
  }

  checksum(): string {
    const w = this.w;
    const tail = `${w.score[0]}-${w.score[1]}|${w.tick}|${w.ball.x.toFixed(4)},${w.ball.y.toFixed(4)}|${this.rng.getState().join(',')}`;
    return `${(this.hash >>> 0).toString(16)}-${(cyrb128(tail)[0] >>> 0).toString(16)}`;
  }

  teamSummary(side: Side): TeamMatchStats {
    const t = { ...this.teamStats[side] };
    t.goals = this.w.score[side];
    // Melenceng = semua yang tidak tepat sasaran dan tidak diblok, termasuk tembakan yang kehabisan tenaga.
    t.shotsOffTarget = Math.max(0, t.shots - t.shotsOnTarget - t.shotsBlocked);
    const total = this.possessionTicks[0] + this.possessionTicks[1];
    t.possession = total > 0 ? Math.round((this.possessionTicks[side] / total) * 100) : 50;
    if (side === 1 && total > 0) t.possession = 100 - Math.round((this.possessionTicks[0] / total) * 100);
    t.passes = t.passesCompleted = t.tackles = t.interceptions = t.dribblesWon = t.crosses = t.saves = 0;
    let d = 0;
    for (const s of this.stats.values()) {
      if (s.side !== side) continue;
      t.passes += s.passes;
      t.passesCompleted += s.passesCompleted;
      t.tackles += s.tacklesWon;
      t.interceptions += s.interceptions;
      t.dribblesWon += s.dribblesWon;
      t.crosses += s.crosses;
      t.saves += s.saves;
      d += s.distance;
    }
    t.passAccuracy = t.passes > 0 ? Math.round((t.passesCompleted / t.passes) * 100) : 0;
    t.distance = Math.round(d / 100) / 10;
    t.xg = Math.round(t.xg * 100) / 100;
    return t;
  }

  /** Pemain aktif di slot frame 0..21. */
  playerAt(idx: number): SimPlayer {
    return this.w.players[idx]!;
  }

  displayMinute(): { minute: number; added: number } {
    const base = this.half * 45;
    const m = Math.floor(this.clock / 60) + 1;
    return m > base ? { minute: base, added: m - base } : { minute: m, added: 0 };
  }

  // -------------------------------------------------------------------------
  // Event dan statistik
  // -------------------------------------------------------------------------

  st(p: SimPlayer): PlayerMatchStats {
    return this.stats.get(p.id)!;
  }

  emit(type: MatchEventType, side: Side | null, p: SimPlayer | null, p2: SimPlayer | null = null, extra: { value?: number; detail?: string; x?: number; y?: number } = {}): MatchEvent {
    const m = this.displayMinute();
    const e: MatchEvent = {
      id: ++this.eventId,
      type,
      tick: this.w.tick,
      minute: m.minute,
      added: m.added,
      side,
      x: extra.x ?? this.w.ball.x,
      y: extra.y ?? this.w.ball.y,
    };
    if (p) e.playerId = p.id;
    if (p2) e.player2Id = p2.id;
    if (extra.value !== undefined) e.value = extra.value;
    if (extra.detail !== undefined) e.detail = extra.detail;
    this.events.push(e);
    // Event kecil hanya berguna sesaat; batasi agar memori tidak tumbuh.
    if (this.events.length > 1600) {
      const keep = this.events.filter((v, i) => KEY_EVENTS.has(v.type) || i > this.events.length - 400);
      this.events.length = 0;
      this.events.push(...keep);
    }
    this.mix(e.id * 31 + e.tick);
    this.onEvent?.(e);
    return e;
  }

  private mix(v: number): void {
    this.hash = Math.imul(this.hash ^ (v | 0), 0x01000193);
  }

  refreshRatings(finished: boolean): void {
    for (const s of this.stats.values()) {
      const ga = this.w.score[(1 - s.side) as Side];
      const gf = this.w.score[s.side];
      s.rating = computeRating(s, ga, gf, finished);
    }
  }

  playAnim(p: SimPlayer, code: AnimCode): void {
    p.anim = code;
    p.animTick = this.w.tick;
  }

  // -------------------------------------------------------------------------
  // Fase pertandingan
  // -------------------------------------------------------------------------

  setupKickoff(side: Side, instant: boolean): void {
    this.phase = PhaseCode.PreKickoff;
    beginRestart(this, 'kickoff', side, 0, 0);
    if (instant) {
      for (const s of this.restart!.spots ?? []) {
        s.p.x = s.x;
        s.p.y = s.y;
        s.p.vx = s.p.vy = 0;
        const d = this.w.teams[s.p.side].dir;
        s.p.facing = d > 0 ? 0 : Math.PI;
      }
      const b = this.w.ball;
      b.x = b.y = b.vx = b.vy = b.vz = 0;
      b.z = BALL_R;
      b.curl = b.top = 0;
      b.inNet = false;
    }
  }

  private checkHalfEnd(): boolean {
    const base = this.half * HALF_CLOCK;
    const hi = this.half - 1;
    if (this.clock >= base - 30 && !this.addedAnnounced[hi]) {
      this.addedAnnounced[hi] = true;
      const min = this.half === 1 ? 1 : 2;
      this.added[hi] = Math.min(this.half === 1 ? 4 : 7, Math.max(min, Math.round(this.stoppage / 60)));
      this.emit('added_time', null, null, null, { value: this.added[hi]! });
    }
    const end = base + this.added[hi]! * 60;
    if (this.clock < end) return false;
    if (this.phase === PhaseCode.DeadBall) {
      if (this.restart?.type === 'penalty') return false;
      return this.finishHalf();
    }
    // Wasit menunggu serangan berbahaya selesai, paling lama satu menit pertandingan.
    if (this.clock < end + 60) {
      if (this.shot) return false;
      const t = this.w.teams[this.w.possSide];
      if (this.w.ball.x * t.dir > 24) return false;
    }
    return this.finishHalf();
  }

  private finishHalf(): boolean {
    this.pending = null;
    this.shot = null;
    this.pass = null;
    this.restart = null;
    this.w.owner = null;
    this.held = false;
    this.updateMinutes();
    this.ref.anim = Anim.Whistle;
    this.ref.animTick = this.w.tick;
    if (this.half === 1) {
      this.halfScore = [...this.w.score];
      this.refreshRatings(false);
      this.phase = PhaseCode.HalfTime;
      this.emit('half_time', null, null);
    } else {
      this.phase = PhaseCode.FullTime;
      this.refreshRatings(true);
      for (const p of this.w.players) this.st(p).fitnessEnd = Math.round(p.stamina * 100);
      this.emit('full_time', null, null);
    }
    return true;
  }

  private startSecondHalf(): void {
    this.half = 2;
    this.clock = HALF_CLOCK;
    this.w.minute = 45;
    this.stoppage = 0;
    for (const t of this.w.teams) {
      t.dir = (t.dir * -1) as 1 | -1;
      t.lineX = -28;
      t.frontX = 8;
      planSubs(this, t.side, true);
    }
    // Pemulihan singkat di ruang ganti.
    for (const p of this.w.players) p.stamina = Math.min(1, p.stamina + 0.06 + 0.05 * p.a.stamina);
    stepSubs(this, true);
    this.setupKickoff((1 - this.firstKick) as Side, true);
    this.emit('second_half', null, null);
  }

  private updateMinutes(): void {
    for (const p of this.w.players) {
      if (!p.active) continue;
      this.closeMinutes(p);
    }
  }

  private readonly entered = new Map<string, number>();

  markEntered(p: SimPlayer): void {
    this.entered.set(p.id, Math.min(90, this.clock / 60));
  }

  /** Tambahkan menit bermain sampai saat ini. */
  closeMinutes(p: SimPlayer): void {
    const from = this.entered.get(p.id) ?? (this.half === 1 ? 0 : 0);
    const now = Math.min(this.half * 45, this.clock / 60);
    this.st(p).minutes = Math.max(this.st(p).minutes, Math.round(Math.max(1, now - from)));
  }

  // -------------------------------------------------------------------------
  // Permainan terbuka
  // -------------------------------------------------------------------------

  private stepPlay(): void {
    const w = this.w;
    this.updateTeams();
    this.thinkAll();
    if (this.pending && w.time >= this.pending.at) executeKick(this);
    if (w.owner) {
      stepDuels(this);
      if (w.owner) this.guideBall(w.owner);
      if (this.phase === PhaseCode.Play && w.owner) this.checkOwnedBallOut();
    } else {
      this.stepFreeBall();
    }
    if (this.phase !== PhaseCode.Play) return;
    this.possessionTicks[w.possSide]++;
    this.trackDiag();
  }

  private trackDiag(): void {
    const v = speedOf(this.w.ball);
    const d = this.diag;
    if (v < 0.35 && !this.held) {
      d.stillTicks++;
      d.stillRun++;
      if (d.stillRun > d.maxStill) d.maxStill = d.stillRun;
      if (d.stillRun === 150) d.stuck++;
    } else d.stillRun = 0;
    const un = this.w.time - this.lastPlayTouch;
    if (!this.w.owner && un > d.maxUnowned) d.maxUnowned = un;
  }

  updateTeams(): void {
    const w = this.w;
    for (const t of w.teams) {
      if (w.time >= t.nextBrain) {
        updateTeam(w, t);
        t.nextBrain = w.time + 0.17 + (t.side === 0 ? 0 : 0.013);
        // Peran yang bergantung pada pembaruan ini langsung bereaksi.
        if (t.chaser) t.chaser.nextThink = 0;
        if (t.presser) t.presser.nextThink = 0;
        if (w.receiver && w.receiver.side === t.side) w.receiver.nextThink = 0;
      }
    }
  }

  private thinkAll(): void {
    const w = this.w;
    for (const p of w.players) {
      if (!p.active) continue;
      if (p === w.owner) {
        this.carry(p);
        continue;
      }
      if (w.time < p.busyUntil || w.time < p.nextThink) continue;
      if (p.job === 'walk') continue;
      const t = w.teams[p.side];
      if (p.isGK) {
        if (this.shot && this.shot.side !== p.side && this.shot.gkMode !== 'wait') continue;
        moveGoalkeeper(w, t, p);
        p.nextThink = w.time + 0.1;
      } else if (!w.owner) {
        moveForLooseBall(w, t, p);
        p.nextThink = w.time + (p === t.chaser ? 0.08 : 0.2 + this.rng.next() * 0.12);
      } else if (w.owner.side === p.side) {
        moveInAttack(w, t, p);
        p.nextThink = w.time + (p.runUntil > w.time ? 0.12 : 0.24 + this.rng.next() * 0.2);
      } else {
        moveInDefence(w, t, p);
        const near = p === t.presser || p === t.second;
        p.nextThink = w.time + (near ? 0.1 : 0.2 + this.rng.next() * 0.18 + p.react * 0.6);
      }
    }
    if (this.shot) stepKeeper(this);
  }

  /** Perilaku pembawa bola tiap tick. */
  private carry(p: SimPlayer): void {
    const w = this.w;
    setJob(w, p, 'carry');
    p.watchBall = false;
    if (this.pending && this.pending.p === p) {
      setTarget(p, p.x + p.vx * 0.4, p.y + p.vy * 0.4, Math.min(p.speed, p.vmax * 0.6));
      return;
    }
    if (this.held) {
      p.watchBall = false;
      const t = w.teams[p.side];
      setTarget(p, clamp(p.x * t.dir + 1.5, -50, -38.5) * t.dir, p.y * 0.8, 1.6);
      if (w.time >= p.nextThink) {
        const a = decideOnBall(w, p, { setPiece: true, noShot: true });
        this.commitKick(p, a, 0.3);
      }
      return;
    }
    if (w.time >= p.nextThink) this.think(p);
    if (w.owner !== p || (this.pending && this.pending.p === p)) return;
    let dx = p.dribX;
    let dy = p.dribY;
    // Jangan menggiring bola keluar lapangan.
    if (Math.abs(p.y) > PITCH.HALF_W - 1.6 && dy * p.y > 0) {
      dy *= 0.1;
      dx += Math.sign(dx || w.teams[p.side].dir) * 0.3;
    }
    if (Math.abs(p.x) > PITCH.HALF_L - 1.8 && dx * p.x > 0) {
      dx *= 0.05;
      dy += (p.y > 0 ? -1 : 1) * 0.6;
    }
    const l = Math.sqrt(dx * dx + dy * dy) || 1;
    setTarget(p, p.x + (dx / l) * 7, p.y + (dy / l) * 7, this.carryPace);
  }

  think(p: SimPlayer): void {
    const w = this.w;
    const a = decideOnBall(w, p, p.isGK ? { noShot: true } : {});
    const slow = (1 - w.tempo) * 0.7;
    switch (a.type) {
      case 'pass':
      case 'shoot':
      case 'clear':
        this.takeOn = null;
        this.commitKick(p, a, a.type === 'shoot' ? 0.21 : 0.1 + 0.07 * (1 - p.a.firstTouch));
        return;
      case 'dribble':
        p.dribX = a.dx;
        p.dribY = a.dy;
        this.carryPace = Math.min(a.pace, p.vmax * (0.84 + 0.1 * p.a.dribbling));
        this.takeOn = a.takeOn;
        p.nextThink = w.time + 0.2 + this.rng.next() * 0.16 + slow;
        return;
      case 'hold': {
        // Lindungi bola: menjauh dari lawan terdekat sambil mencari opsi.
        let ox = 0;
        let oy = 0;
        let bd = 99;
        for (const o of w.players) {
          if (o.side === p.side || !o.active) continue;
          const d = dist(o.x, o.y, p.x, p.y);
          if (d < bd) {
            bd = d;
            ox = o.x;
            oy = o.y;
          }
        }
        const l = bd || 1;
        const t = w.teams[p.side];
        p.dribX = bd < 5 ? (p.x - ox) / l + t.dir * 0.25 : t.dir;
        p.dribY = bd < 5 ? (p.y - oy) / l : 0;
        this.carryPace = 2.1;
        this.takeOn = null;
        p.nextThink = w.time + 0.24 + this.rng.next() * 0.2 + slow * 1.6;
      }
    }
  }

  commitKick(p: SimPlayer, a: BallAction, windup: number, firstTime = false): void {
    let act = a;
    if (act.type === 'hold' || act.type === 'dribble') {
      // Situasi bola mati harus selalu berujung tendangan.
      act = this.fallbackPass(p);
    }
    this.pending = { p, action: act, at: this.w.time + windup, firstTime };
    p.nextThink = this.w.time + windup + 0.3;
    this.playAnim(p, act.type === 'pass' && act.kind === 'throw' ? Anim.ThrowIn : Anim.Kick);
  }

  /** Umpan aman ke rekan terdekat yang tidak terjaga. */
  fallbackPass(p: SimPlayer): BallAction {
    const w = this.w;
    let best: SimPlayer | null = null;
    let bs = -99;
    for (const q of w.teams[p.side].players) {
      if (q === p || !q.active || q.isGK) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      let gap = 12;
      for (const o of w.players) if (o.side !== p.side && o.active) gap = Math.min(gap, dist(o.x, o.y, q.x, q.y));
      const s = gap - Math.abs(d - 14) * 0.35;
      if (s > bs) {
        bs = s;
        best = q;
      }
    }
    const d = best ? dist(p.x, p.y, best.x, best.y) : 20;
    const x = best ? best.x : p.x + w.teams[p.side].dir * 20;
    const y = best ? best.y : p.y * 0.5;
    if (d > 27) return { type: 'pass', kind: 'loft', target: best, x, y, ev: 0, pSuccess: 0.6, loftIdx: 3, height: 0, arrive: 0 };
    return { type: 'pass', kind: 'ground', target: best, x, y, ev: 0, pSuccess: 0.7, loftIdx: 0, height: 0, arrive: 7.5 };
  }

  /** Bola di kaki: dituntun ke titik di depan pemain dengan kecepatan terbatas, tanpa teleport. */
  private guideBall(p: SimPlayer): void {
    const w = this.w;
    const b = w.ball;
    const fx = Math.cos(p.facing);
    const fy = Math.sin(p.facing);
    if (this.held) {
      this.pullBall(p.x + fx * 0.34, p.y + fy * 0.34, 1.12, 9, p);
      return;
    }
    const sp = p.speed;
    // Satu sentuhan tiap ~2 meter: bola bergulir sedikit ke depan lalu dikejar.
    const before = this.touchPhase;
    this.touchPhase = (this.touchPhase + (sp * DT) / 2.1) % 1;
    const osc = Math.sin(this.touchPhase * Math.PI);
    const lead = 0.4 + sp * 0.045 + osc * sp * 0.055 * (1.25 - 0.4 * p.a.dribbling);
    const side = p.sheet.foot === 'L' ? 0.12 : -0.12;
    this.pullBall(p.x + fx * lead - fy * side, p.y + fy * lead + fx * side, BALL_R, 7.5 + sp * 0.5, p);
    if (this.touchPhase < before && !this.pending && sp > 3.2) {
      // Sentuhan baru: kontrol buruk membuat bola terdorong terlalu jauh.
      const skill = (p.a.dribbling + p.a.firstTouch) / 2;
      const effort = (sp / p.vmax) ** 2;
      const pBad = lerp(0.05, 0.006, skill) * effort * (1.35 - 0.35 * p.stamina);
      if (this.rng.chance(pBad)) {
        const push = sp + this.rng.range(2.2, 4.2);
        const err = this.rng.gauss(0, 0.16);
        const c = Math.cos(err);
        const s = Math.sin(err);
        b.vx = (fx * c - fy * s) * push;
        b.vy = (fx * s + fy * c) * push;
        b.vz = 0;
        this.release(p, 0.22);
        this.emit('bad_touch', p.side, p);
      }
    }
  }

  private pullBall(tx: number, ty: number, tz: number, maxRel: number, p: SimPlayer): void {
    const b = this.w.ball;
    let rx = (tx - b.x) * 11;
    let ry = (ty - b.y) * 11;
    const l = Math.sqrt(rx * rx + ry * ry);
    if (l > maxRel) {
      rx = (rx / l) * maxRel;
      ry = (ry / l) * maxRel;
    }
    b.vx = p.vx + rx;
    b.vy = p.vy + ry;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
    const vz = clamp((tz - b.z) * 9, -6, 6);
    b.vz = 0;
    b.z = Math.max(BALL_R, b.z + vz * DT);
    b.curl = 0;
    b.top = 0;
  }

  private checkOwnedBallOut(): void {
    const b = this.w.ball;
    if (Math.abs(b.y) > PITCH.HALF_W + BALL_R || Math.abs(b.x) > PITCH.HALF_L + BALL_R) {
      this.w.owner = null;
      this.held = false;
      this.pending = null;
      onBallOut(this);
    }
  }

  private stepFreeBall(): void {
    const w = this.w;
    const b = w.ball;
    // Prediksi hanya mencakup beberapa detik; segarkan agar pengejar menuju titik henti yang benar.
    if (w.time - w.traj.t0 > 1.5) w.traj.compute(b, w.time);
    const px = b.x;
    const py = b.y;
    const pz = b.z;
    const sub = DT / 4;
    for (let i = 0; i < 4; i++) {
      const hit = stepBall(b, sub);
      if (hit.post) this.onPost(hit.post);
      if (hit.goal !== 0) {
        this.onGoal(hit.goal, hit.crossY, hit.crossZ);
        return;
      }
      if (this.shot) {
        if (keeperSubstep(this)) return;
        if (this.shot && stepBlocks(this)) break;
      } else if (this.pass?.kind === 'cross' && blockCross(this)) break;
      if (Math.abs(b.y) > PITCH.HALF_W + BALL_R || Math.abs(b.x) > PITCH.HALF_L + BALL_R) {
        onBallOut(this);
        return;
      }
    }
    if (this.shot && w.time - this.shot.at > 0.25) {
      const t = w.teams[this.shot.side];
      // Tembakan habis: bola melambat atau bergerak menjauhi gawang.
      if (b.vx * t.dir < 2.2 || speedOf(b) < 6) this.endShot();
    }
    touchFreeBall(this, px, py, pz);
  }

  private onPost(kind: 'post' | 'bar'): void {
    const s = this.shot;
    if (s) {
      this.emit('shot_post', s.side, s.by, null, { detail: kind, value: s.xg });
      this.shot = null;
    }
    this.retrack();
  }

  /** Tembakan berakhir tanpa gol. Penyelamatan dan blok sudah dicatat di tempat kejadian. */
  endShot(): void {
    this.shot = null;
  }

  /** Lintasan bola berubah: semua prediksi AI dihitung ulang (dengan jeda reaksi). */
  retrack(by: SimPlayer | null = null): void {
    const w = this.w;
    w.traj.compute(w.ball, w.time);
    w.kickAt = w.time;
    w.kicker = by;
    w.teams[0].nextBrain = 0;
    w.teams[1].nextBrain = 0;
  }

  /** Bola lepas dari pemain. */
  release(p: SimPlayer, noTouch: number): void {
    const w = this.w;
    w.owner = null;
    this.held = false;
    this.takeOn = null;
    w.lastTouch = p;
    p.noTouchUntil = w.time + noTouch;
    this.lastPlayTouch = w.time;
    this.retrack(p);
  }

  /** Pemain menguasai bola. Menyelesaikan umpan yang sedang berjalan dan memicu offside. */
  gainControl(p: SimPlayer, how: 'control' | 'tackle' | 'catch' = 'control'): void {
    const w = this.w;
    const ps = this.pass;
    if (ps && ps.by !== p && ps.offside.includes(p)) {
      this.callOffside(p, ps);
      return;
    }
    const prevSide = w.possSide;
    if (ps) {
      if (p !== ps.by) {
        if (p.side === ps.by.side) {
          const s = this.st(ps.by);
          s.passesCompleted++;
          if (ps.kind === 'cross') s.crossesCompleted++;
          this.lastPass = { from: ps.by, to: p, at: w.time };
        } else {
          this.st(ps.by).possessionLost++;
          if (how === 'control') {
            this.st(p).interceptions++;
            this.emit('interception', p.side, p, ps.by);
          }
        }
      }
      this.pass = null;
    } else if (this.lastPass && this.lastPass.to !== p && p.side === prevSide) {
      // Bola pantul ke rekan lain memutus rantai assist langsung.
      this.lastPass = null;
    }
    if (p.side !== prevSide) {
      this.diag.turnovers++;
      this.lastPass = null;
      this.st(p).recoveries++;
      w.teams[p.side].wonAt = w.time;
      w.teams[prevSide].lostAt = w.time;
      for (const q of w.teams[prevSide].players) q.runUntil = 0;
      const t = w.teams[p.side];
      if (how !== 'catch' && w.ball.x * t.dir > 18) this.emit('press_win', p.side, p);
    }
    this.shot = null;
    w.owner = p;
    w.possSide = p.side;
    w.lastTouch = p;
    w.receiver = null;
    this.pending = null;
    this.takeOn = null;
    this.held = how === 'catch';
    this.lastPlayTouch = w.time;
    this.touchPhase = 0.1;
    p.ctrlSince = w.time;
    p.runUntil = 0;
    p.dribX = Math.cos(p.facing);
    p.dribY = Math.sin(p.facing);
    this.carryPace = Math.max(2.2, Math.min(p.speed, p.vmax * 0.7));
    this.st(p).touches++;
    w.teams[0].nextBrain = 0;
    w.teams[1].nextBrain = 0;
    const slow = 1 - w.tempo;
    if (this.held) {
      p.nextThink = w.time + 1.0 + this.rng.next() * 0.7 + slow * 4;
      p.busyUntil = w.time + 0.5;
    } else {
      // Pemain dengan visi bagus sudah memutuskan sebelum bola tiba.
      const ready = 0.5 * p.a.vision + 0.5 * p.a.decisions;
      p.nextThink = w.time + (how === 'tackle' ? 0.22 : 0.05) + (1 - ready) * 0.34 * (0.5 + this.rng.next()) + slow * 0.6;
    }
  }

  private callOffside(p: SimPlayer, ps: PassInfo): void {
    this.st(p).offsides++;
    this.teamStats[p.side].offsides++;
    this.st(ps.by).possessionLost++;
    this.emit('offside', p.side, p, ps.by);
    this.pass = null;
    this.shot = null;
    beginRestart(this, 'freekick', (1 - p.side) as Side, clamp(p.x, -50, 50), clamp(p.y, -32, 32));
  }

  // -------------------------------------------------------------------------
  // Gol
  // -------------------------------------------------------------------------

  private onGoal(goalSign: 1 | -1, crossY: number, crossZ: number): void {
    const w = this.w;
    const side: Side = w.teams[0].dir === goalSign ? 0 : 1;
    const s = this.shot && this.shot.side === side ? this.shot : null;
    const last = w.lastTouch;
    let scorer: SimPlayer | null = s ? s.by : last && last.side === side ? last : null;
    let own = false;
    if (!scorer) {
      own = true;
      scorer = last ?? w.teams[(1 - side) as Side].players[1]!;
    }
    w.score[side]++;
    const m = this.displayMinute();
    let assist: SimPlayer | null = null;
    if (!own) {
      const st = this.st(scorer);
      st.goals++;
      if (!s) {
        // Gol tanpa tembakan tercatat (sundulan liar atau umpan yang masuk) tetap dihitung sebagai tembakan.
        st.shots++;
        st.shotsOnTarget++;
        this.teamStats[side].shots++;
        this.teamStats[side].shotsOnTarget++;
      } else if (!s.onTarget) {
        // Dibelokkan masuk.
        st.shotsOnTarget++;
        this.teamStats[side].shotsOnTarget++;
      }
      const from = s ? s.from : this.lastPass?.to === scorer ? this.lastPass.from : this.pass?.by !== scorer ? (this.pass?.by ?? null) : null;
      if (from && from !== scorer && from.side === side && !(s?.penalty) && !(s?.freeKick)) {
        assist = from;
        this.st(from).assists++;
      }
    }
    for (const q of w.teams[(1 - side) as Side].players) {
      if (q.active && q.isGK) this.st(q).goalsConceded++;
    }
    const rec: GoalRecord = {
      side,
      scorerId: scorer.id,
      scorerName: scorer.sheet.name,
      assistId: assist ? assist.id : null,
      assistName: assist ? assist.sheet.name : null,
      minute: m.minute,
      added: m.added,
      tick: w.tick,
      ownGoal: own,
      penalty: s?.penalty ?? false,
      header: s?.header ?? false,
      xg: s?.xg ?? 0.1,
      distance: Math.round((s?.distance ?? 6) * 10) / 10,
      speedKmh: Math.round((s?.speed ?? 12) * 3.6),
    };
    this.goals.push(rec);
    const detail = own ? 'own' : rec.penalty ? 'penalty' : s?.freeKick ? 'freekick' : rec.header ? 'header' : rec.distance > 21 ? 'long' : 'open';
    this.emit('goal', side, scorer, assist, { value: rec.xg, detail, x: goalSign * PITCH.HALF_L, y: crossY });
    this.mix(Math.round(crossY * 1000) + Math.round(crossZ * 1000) * 7);
    this.phase = PhaseCode.Goal;
    this.goalAt = w.time;
    this.goalBy = own ? null : scorer;
    this.goalSide = side;
    this.shot = null;
    this.pass = null;
    this.pending = null;
    this.lastPass = null;
    w.owner = null;
    w.receiver = null;
    this.stoppage += 35;
    this.ref.anim = Anim.Point;
    this.ref.animTick = w.tick;
    const face = w.teams[side].dir;
    const corner = scorer.y >= 0 ? 1 : -1;
    for (const p of w.players) {
      if (!p.active) continue;
      p.busyUntil = 0;
      p.runUntil = 0;
      if (p.side === side && !own) {
        if (p === scorer) {
          setTarget(p, face * 47, corner * 30.5, p.vmax * 0.82);
          setJob(w, p, 'walk');
        } else if (!p.isGK) setJob(w, p, 'walk');
      }
    }
    if (planSubs(this, side, false)) planSubs(this, (1 - side) as Side, false);
  }

  private stepGoalPhase(): void {
    const w = this.w;
    const el = w.time - this.goalAt;
    const b = w.ball;
    // Bola tetap bergerak secara fisik di dalam jaring.
    if (el < 3.5) for (let i = 0; i < 4; i++) stepBall(b, DT / 4);
    if (el < CELEBRATION_TIME) {
      const sc = this.goalBy;
      for (const p of w.players) {
        if (!p.active || p.job !== 'walk') {
          if (p.active) {
            setTarget(p, p.x, p.y, 0.8);
            if (p.side !== this.goalSide && el > 0.5 && p.anim !== Anim.Dejected && w.time > p.busyUntil) this.playAnim(p, Anim.Dejected);
          }
          continue;
        }
        if (p === sc) {
          const reached = dist(p.x, p.y, p.tx, p.ty) < 2.5 || el > 3.1;
          if (reached && p.anim !== Anim.Celebrate) {
            this.playAnim(p, Anim.Celebrate);
            setTarget(p, p.x + p.vx * 0.3, p.y + p.vy * 0.3, 1);
          }
        } else if (sc && el > 0.35 + (p.idx % 5) * 0.12) {
          const a = (p.idx * 2.399) % 6.283;
          const near = dist(p.x, p.y, sc.x, sc.y);
          setTarget(p, sc.x + Math.cos(a) * 2.1, sc.y + Math.sin(a) * 2.1, near > 28 ? p.vmax * 0.55 : p.vmax * 0.85);
          if (near < 3.6 && p.anim !== Anim.Celebrate) this.playAnim(p, Anim.Celebrate);
        }
      }
      return;
    }
    if (!this.restart) {
      for (const p of w.players) {
        if (p.job === 'walk' && p.active && !this.subs.some((s) => s.out === p)) setJob(w, p, 'setpiece');
        p.anim = Anim.Move;
      }
      beginRestart(this, 'kickoff', (1 - this.goalSide) as Side, 0, 0);
      this.phase = PhaseCode.Goal;
    }
    stepRestart(this);
  }

  // -------------------------------------------------------------------------
  // Gerak pemain
  // -------------------------------------------------------------------------

  private movePlayers(): void {
    const w = this.w;
    const b = w.ball;
    for (const p of w.players) {
      if (!p.active) continue;
      const st = this.st(p);
      const busy = w.time < p.busyUntil;
      let ax = 0;
      let ay = 0;
      if (busy && (p.anim === Anim.Slide || p.anim === Anim.DiveLeft || p.anim === Anim.DiveRight)) {
        const drag = p.anim === Anim.Slide ? 5.5 : 3.2;
        const sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        const f = sp > 0 ? Math.max(0, 1 - (drag * DT) / sp) : 0;
        p.vx *= f;
        p.vy *= f;
      } else if (busy && p.anim === Anim.Fallen) {
        p.vx *= 0.82;
        p.vy *= 0.82;
      } else {
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        const fatigue = 0.86 + 0.14 * p.stamina;
        let cap = p.vmax * fatigue;
        if (busy) cap *= 0.45;
        // Mundur sambil menghadap bola lebih lambat daripada berlari.
        const mv = Math.atan2(p.vy, p.vx);
        if (p.speed > 2 && Math.abs(angleDiff(mv, p.facing)) > 1.9) cap = Math.min(cap, 4.6);
        const want = Math.min(p.pace, cap, d * 2.6);
        const gx = d > 0.05 ? (dx / d) * want : 0;
        const gy = d > 0.05 ? (dy / d) * want : 0;
        ax = (gx - p.vx) * 6.5;
        ay = (gy - p.vy) * 6.5;
        const al = Math.sqrt(ax * ax + ay * ay);
        const slowing = p.vx * ax + p.vy * ay < 0;
        const amax = (slowing ? p.decel : p.accel * (1.25 - 0.55 * (p.speed / p.vmax))) * (0.82 + 0.18 * p.stamina);
        if (al > amax) {
          ax = (ax / al) * amax;
          ay = (ay / al) * amax;
        }
        p.vx += ax * DT;
        p.vy += ay * DT;
      }
      p.x += p.vx * DT;
      p.y += p.vy * DT;
      p.speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      // Lompatan
      if (p.z > 0 || p.vz > 0) {
        p.vz -= 9.81 * DT;
        p.z = Math.max(0, p.z + p.vz * DT);
        if (p.z === 0) p.vz = 0;
      }
      // Arah badan
      if (!(busy && (p.anim === Anim.Fallen || p.anim === Anim.DiveLeft || p.anim === Anim.DiveRight || p.anim === Anim.Slide))) {
        let want = p.facing;
        const toBall = Math.atan2(b.y - p.y, b.x - p.x);
        if (this.pending && this.pending.p === p) want = this.kickHeading(p);
        else if (p.speed > 1.2 && !(p.watchBall && p.speed < 4.4)) want = Math.atan2(p.vy, p.vx);
        else if (p !== w.owner) want = toBall;
        const df = angleDiff(want, p.facing);
        const mt = p.turn * DT;
        p.facing += clamp(df, -mt, mt);
      }
      // Stamina: sprint mahal, jogging murah, diam memulihkan sedikit.
      const rel = p.speed / p.vmax;
      const cost = (0.0004 + 0.0021 * rel * rel * rel) * (1.45 - 0.8 * p.a.stamina) * (0.9 + 0.2 * p.a.workRate);
      const rest = rel < 0.25 ? 0.00022 : 0;
      p.stamina = clamp(p.stamina - (cost - rest) * DT * this.drainK * 1.35, 0.18, 1);
      if (this.phase === PhaseCode.Play || this.phase === PhaseCode.DeadBall) {
        st.distance += p.speed * DT;
        if (rel > 0.8) st.sprintDistance += p.speed * DT;
        if (p.speed > st.topSpeed) st.topSpeed = p.speed;
      }
    }
    this.separate();
    this.stepWalkers();
  }

  private kickHeading(p: SimPlayer): number {
    const a = this.pending!.action;
    if (a.type === 'shoot') return Math.atan2(a.y - p.y, PITCH.HALF_L * this.w.teams[p.side].dir - p.x);
    if (a.type === 'pass' || a.type === 'clear') return Math.atan2(a.y - p.y, a.x - p.x);
    return p.facing;
  }

  /** Cegah pemain bertumpuk dan menembus gawang atau pembatas tribun. */
  private separate(): void {
    const ps = this.w.players;
    const own = this.w.owner;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]!;
      if (!a.active) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const c = ps[j]!;
        if (!c.active) continue;
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const min = a.side === c.side ? 1.05 : 0.86;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        const push = (min - d) * 0.5;
        const nx = d2 > 1e-6 ? dx / d : 1;
        const ny = d2 > 1e-6 ? dy / d : 0;
        // Pemain kuat lebih sulit digeser; pembawa bola terlindungi sedikit.
        const sa = 0.5 + 0.35 * (c.a.strength - a.a.strength) - (a === own ? 0.12 : 0) + (c === own ? 0.12 : 0);
        const wa = clamp(sa, 0.15, 0.85);
        a.x -= nx * push * 2 * wa * 0.6;
        a.y -= ny * push * 2 * wa * 0.6;
        c.x += nx * push * 2 * (1 - wa) * 0.6;
        c.y += ny * push * 2 * (1 - wa) * 0.6;
      }
    }
    const mx = PITCH.HALF_L + PITCH.RUNOFF_X - 0.6;
    const my = PITCH.HALF_W + PITCH.RUNOFF_Y - 0.4;
    for (const p of ps) {
      if (!p.active) continue;
      p.x = clamp(p.x, -mx, mx);
      p.y = clamp(p.y, -my, my);
      // Gawang adalah benda padat: hanya kiper boleh sedikit melewati garis.
      const ax = Math.abs(p.x);
      const inX = ax - PITCH.HALF_L;
      if (inX > 0.35 && inX < PITCH.GOAL_DEPTH + 0.4 && Math.abs(p.y) < PITCH.GOAL_HALF_W + 0.4) {
        const outFront = inX - 0.35;
        const outSide = PITCH.GOAL_HALF_W + 0.4 - Math.abs(p.y);
        const outBack = PITCH.GOAL_DEPTH + 0.4 - inX;
        if (outFront <= outSide && outFront <= outBack) {
          p.x = Math.sign(p.x) * (PITCH.HALF_L + 0.35);
          if (p.vx * p.x > 0) p.vx = 0;
        } else if (outSide <= outBack) {
          p.y = Math.sign(p.y || 1) * (PITCH.GOAL_HALF_W + 0.4);
          if (p.vy * p.y < 0) p.vy = 0;
        } else {
          p.x = Math.sign(p.x) * (PITCH.HALF_L + PITCH.GOAL_DEPTH + 0.4);
          if (p.vx * p.x < 0) p.vx = 0;
        }
      }
    }
  }

  private stepWalkers(): void {
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const p = this.walkers[i]!;
      const ty = Math.sign(p.y || 1) * (PITCH.HALF_W + 3.2);
      const d = Math.abs(ty - p.y);
      const v = this.w.time < p.busyUntil ? 0 : 2.6;
      p.y += Math.sign(ty - p.y) * Math.min(d, v * DT);
      p.vx = 0;
      p.vy = Math.sign(ty - p.y) * v;
      p.speed = v;
      p.facing += clamp(angleDiff(Math.atan2(ty - p.y, 0.001), p.facing), -0.2, 0.2);
      if (d < 0.1) {
        p.speed = 0;
        this.walkers.splice(i, 1);
      }
    }
  }

  private moveReferee(): void {
    const b = this.w.ball;
    const r = this.ref;
    // Wasit mengikuti diagonal, menjaga jarak agar tidak mengganggu permainan.
    let tx = clamp(b.x * 0.86 - Math.sign(b.x || 1) * 5, -40, 40);
    let ty = b.y > 0 ? b.y - 11 : b.y + 11;
    if (this.phase === PhaseCode.DeadBall && this.restart?.type === 'penalty') {
      tx = Math.sign(this.restart.x) * 39;
      ty = -11;
    }
    if (this.phase === PhaseCode.PreKickoff) {
      tx = 0;
      ty = -10.5;
    }
    const dx = tx - r.x;
    const dy = ty - r.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const want = Math.min(6.6, d * 0.9);
    const ax = clamp((d > 0.1 ? (dx / d) * want : 0) - r.vx, -5 * DT, 5 * DT);
    const ay = clamp((d > 0.1 ? (dy / d) * want : 0) - r.vy, -5 * DT, 5 * DT);
    r.vx += ax;
    r.vy += ay;
    r.x += r.vx * DT;
    r.y += r.vy * DT;
    r.speed = Math.sqrt(r.vx * r.vx + r.vy * r.vy);
    const want2 = r.speed > 2.2 ? Math.atan2(r.vy, r.vx) : Math.atan2(b.y - r.y, b.x - r.x);
    r.facing += clamp(angleDiff(want2, r.facing), -0.25, 0.25);
    if (r.anim !== Anim.Move && this.w.tick - r.animTick > 50) r.anim = Anim.Move;
  }

  // -------------------------------------------------------------------------
  // Input eksternal
  // -------------------------------------------------------------------------

  private applyScript(): void {
    for (let i = 0; i < this.script.length; i++) {
      const s = this.script[i]!;
      if (s.tick > this.w.tick) continue;
      this.script.splice(i--, 1);
      this.log.push({ tick: this.w.tick, command: s.command });
      const c = s.command;
      if (c.type === 'sub') queueSub(this, { side: c.side, in: c.in, outId: c.outId ?? null, reason: 'viewer' });
      else {
        const t = this.w.teams[c.side];
        if (c.style) {
          t.style = c.style;
          t.params = { ...STYLE_PARAMS[c.style] };
        }
        if (c.formation) this.reform(t, c.formation);
      }
    }
  }

  private reform(t: SimTeam, f: keyof typeof FORMATIONS): void {
    const slots = FORMATIONS[f];
    const pool = t.players.slice(1);
    const next: SimPlayer[] = [t.players[0]!];
    for (let i = 1; i < 11; i++) {
      const slot = slots[i]!;
      let bi = 0;
      let bs = -99;
      pool.forEach((p, k) => {
        const same = p.sheet.position === slot.pos ? 3 : p.slot.pos === slot.pos ? 2 : 0;
        const s = same - Math.abs(p.slot.y - slot.y) * 0.05 - Math.abs(p.slot.depthAtt - slot.depthAtt) * 2.5;
        if (s > bs) {
          bs = s;
          bi = k;
        }
      });
      const p = pool.splice(bi, 1)[0]!;
      p.slot = slot;
      next.push(p);
    }
    t.slots = slots;
    t.players = next;
  }

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------

  private capture(): void {
    // Sidik jari posisi bola tiap setengah detik, murah dan cukup untuk mendeteksi penyimpangan.
    if (this.w.tick % 15 === 0) this.mix(Math.round(this.w.ball.x * 500) ^ (Math.round(this.w.ball.y * 500) << 8));
    // Gerakan yang selesai dikembalikan di sini, sebelum pemeriksaan rekaman: keputusan pemain membaca `anim`,
    // jadi laga yang direkam dan yang tidak harus memperlakukannya sama persis.
    for (const p of this.w.players) {
      if (p.anim !== Anim.Move && this.w.tick - p.animTick > animLength(p.anim)) {
        p.anim = Anim.Move;
        p.animTick = this.w.tick;
      }
    }
    if (!this.replay) return;
    const f = this.frame;
    const w = this.w;
    const b: BallState = w.ball;
    f.tick = w.tick;
    f.clock = this.clock;
    f.half = this.half;
    f.phase = this.phase;
    f.ball.x = b.x;
    f.ball.y = b.y;
    f.ball.z = b.z;
    f.ball.spin = b.curl;
    f.owner = w.owner ? w.owner.idx : -1;
    for (let i = 0; i < 22; i++) {
      const p = w.players[i]!;
      const e = f.entities[i]!;
      e.x = p.x;
      e.y = p.y;
      e.z = p.z;
      e.facing = p.facing;
      e.speed = p.speed;
      e.anim = p === w.owner && this.held && p.anim === Anim.Move ? Anim.HoldBall : p.anim;
      e.animT = Math.min(255, w.tick - p.animTick);
      e.flags =
        (p === w.owner ? FrameFlag.HasBall : 0) |
        (p === w.receiver ? FrameFlag.Receiver : 0) |
        (p.yellow > 0 ? FrameFlag.Yellow : 0) |
        (p.active || this.walkers.includes(p) ? 0 : FrameFlag.Off) |
        (p.speed > p.vmax * 0.8 ? FrameFlag.Sprint : 0) |
        (p.sentOff ? FrameFlag.RedCard : 0);
    }
    const r = f.entities[REFEREE_SLOT]!;
    r.x = this.ref.x;
    r.y = this.ref.y;
    r.z = 0;
    r.facing = this.ref.facing;
    r.speed = this.ref.speed;
    r.anim = this.ref.anim;
    r.animT = Math.min(255, w.tick - this.ref.animTick);
    r.flags = 0;
    encodeFrame(f, this.frameBytes);
    this.replay.push(w.tick, this.frameBytes);
  }

  /** Daftar pemain yang saat ini ada di lapangan, urut indeks frame. */
  lineup(): SheetPlayer[] {
    return this.w.players.map((p) => p.sheet);
  }
}

function animLength(code: number): number {
  switch (code) {
    case Anim.Kick: return 16;
    case Anim.Slide: return 30;
    case Anim.Header: return 20;
    case Anim.DiveLeft:
    case Anim.DiveRight: return 38;
    case Anim.Catch: return 18;
    case Anim.ThrowIn: return 60;
    case Anim.Celebrate: return 240;
    case Anim.Fallen: return 200;
    case Anim.Control: return 9;
    case Anim.Dejected: return 150;
    case Anim.Poke: return 13;
    case Anim.Feint: return 16;
    default: return 50;
  }
}
