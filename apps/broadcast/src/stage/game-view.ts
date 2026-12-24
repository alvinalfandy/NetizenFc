import { type BroadcastSettings, type BroadcastState, clamp, type GraphicsQuality, type MatchInfo, PhaseCode, type PitchPlayer, type ReplayInfo, type ServerMessage, type Side, type TeamInfo } from '@nfc/shared';
import { URL_CONFIG } from '../config.ts';
import { createView, FrameBuffer, ReplayClip } from '../net/frames.ts';
import { CanvasRenderer } from '../render/canvas-renderer.ts';
import { autoQuality, detectGpu, type GpuInfo, lowerQuality, PRESETS, type QualityLevel } from '../render/quality.ts';
import { ThreeRenderer } from '../render/three-renderer.ts';
import { type ActorInfo, type CameraMode, type FrameView, type MatchRenderer, REFEREE_KIT } from '../render/view.ts';
import { paradeView } from './parade.ts';

export interface PerfSample {
  fps: number;
  frameMs: number;
  p95Ms: number;
  quality: string;
  renderer: string;
  heapMb: number | null;
  width: number;
  height: number;
}

const actorOf = (p: PitchPlayer, t: TeamInfo, side: Side): ActorInfo => ({ name: p.name, number: p.number, isViewer: p.isViewer, isGK: p.isGK, side, kit: p.isGK ? t.gkKit : t.kit, look: p.look, height: p.heightCm / 180 });

/** Durasi sapuan grafis saat berpindah ke replay; gambar diganti tepat saat layar tertutup. */
export const WIPE_MS = 620;

/**
 * Penghubung data siaran dan renderer: menyangga frame, memutar replay, memilih kamera,
 * dan menjaga frame rate. Tidak ada logika pertandingan di sini.
 */
export class GameView {
  readonly gpu: GpuInfo = detectGpu();
  quality: QualityLevel = 'medium';
  onPerf: ((p: PerfSample) => void) | null = null;
  /** Dipanggil saat detik jam pertandingan berubah. */
  onClock: ((v: FrameView) => void) | null = null;
  onQuality: ((q: QualityLevel) => void) | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private r: MatchRenderer | null = null;
  private readonly buffer = new FrameBuffer();
  private readonly view = createView();
  private readonly shown = createView();
  private clip: { c: ReplayClip; info: ReplayInfo; from: number } | null = null;
  private pendingReplay = new Map<number, ReplayInfo>();
  private pendingSubs: { tick: number; idx: number; actor: ActorInfo }[] = [];
  private s: BroadcastState | null = null;
  private matchId = '';
  private raf = 0;
  private last = 0;
  private lastSec = -1;
  private ft: number[] = [];
  private perfAt = 0;
  private bornAt = 0;
  private slow = 0;
  private wanted: GraphicsQuality = 'auto';
  private time = 0;
  private w = 0;
  private h = 0;
  private hadFrames = false;
  private scorer = -1;
  /** Tulisan papan LED yang sedang terpasang. */
  private boards = '';
  landscape = false;
  layout = { top: 0.16, bottom: 0.38 };
  lineupSide: Side = 0;

  constructor(private readonly host: HTMLElement) {}

  start(): void {
    this.pick('auto');
    const loop = (t: number): void => {
      this.raf = requestAnimationFrame(loop);
      this.frame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.r?.dispose();
    this.canvas?.remove();
  }

  private pick(q: GraphicsQuality): void {
    this.wanted = q;
    const level = URL_CONFIG.quality ?? (q === 'auto' ? autoQuality(this.gpu) : q);
    if (!this.r || level !== this.quality) this.mount(level);
  }

  private mount(q: QualityLevel): void {
    this.r?.dispose();
    this.canvas?.remove();
    const c = document.createElement('canvas');
    c.className = 'game';
    c.setAttribute('aria-hidden', 'true');
    this.host.prepend(c);
    this.canvas = c;
    this.quality = q;
    try {
      this.r = q === 'canvas' || !this.gpu.webgl ? new CanvasRenderer(c, PRESETS.canvas) : new ThreeRenderer(c, PRESETS[q]);
      c.addEventListener('webglcontextlost', (e) => {
        // Driver bisa mencabut konteks kapan saja; siaran tetap jalan dengan mode lebih ringan.
        e.preventDefault();
        if (this.canvas === c) setTimeout(() => this.mount(lowerQuality(this.quality) ?? 'canvas'), 200);
      });
    } catch (err) {
      console.warn('WebGL gagal, memakai Canvas 2D', err);
      if (q !== 'canvas') {
        this.mount('canvas');
        return;
      }
      throw err;
    }
    if (this.w) this.r.resize(this.w, this.h, devicePixelRatio);
    this.matchId = '';
    this.boards = '';
    if (this.s) this.setState(this.s);
    this.bornAt = performance.now();
    this.ft = [];
    this.slow = 0;
    this.onQuality?.(q);
  }

  resize(w: number, h: number, landscape: boolean): void {
    this.w = w;
    this.h = h;
    this.landscape = landscape;
    this.r?.resize(w, h, devicePixelRatio);
  }

  setState(s: BroadcastState): void {
    const prev = this.s;
    this.s = s;
    if (s.settings.quality !== this.wanted && !URL_CONFIG.quality) this.pick(s.settings.quality);
    if (s.match && s.match.id !== this.matchId) this.mountMatch(s.match);
    if (prev && prev.instanceId !== s.instanceId) this.buffer.clear();
    const boards = [...s.settings.boards, ...s.spotlight.map((n) => `TERIMA KASIH ${n}`)];
    if (boards.join('\n') !== this.boards) {
      this.boards = boards.join('\n');
      this.r?.setBoards(boards);
    }
  }

  private mountMatch(m: MatchInfo): void {
    if (this.matchId !== '' || this.s?.scene.type === 'preview') this.hadFrames = false;
    this.matchId = m.id;
    this.buffer.clear();
    this.clip = null;
    this.pendingSubs = [];
    const actors: ActorInfo[] = new Array<ActorInfo>(23);
    for (const p of m.home.starters) actors[p.idx] = actorOf(p, m.home, 0);
    for (const p of m.away.starters) actors[p.idx] = actorOf(p, m.away, 1);
    actors[22] = { name: 'Wasit', number: 0, isViewer: false, isGK: false, side: 2, kit: REFEREE_KIT, look: { skin: 2, hair: 1, hairColor: 0 }, height: 1 };
    this.r?.setMatch({ id: m.id, actors, colors: [ringColor(m.home), ringColor(m.away)], kits: [m.home.kit, m.away.kit], atmosphere: m.atmosphere });
  }

  message(m: ServerMessage): void {
    switch (m.t) {
      case 'sub': {
        const t = m.side === 0 ? this.s?.match?.home : this.s?.match?.away;
        if (t) this.pendingSubs.push({ tick: m.tick, idx: m.player.idx, actor: actorOf(m.player, t, m.side) });
        break;
      }
      case 'stage':
        if (m.item.kind === 'goal') {
          const g = m.item;
          const t = g.side === 0 ? this.s?.match?.home : this.s?.match?.away;
          this.scorer = t?.starters.find((p) => p.name === g.scorer)?.idx ?? -1;
        }
        break;
      case 'replay':
        this.pendingReplay.set(m.info.id, m.info);
        break;
      case 'fx':
        if (m.kind === 'confetti' || m.kind === 'flash' || m.kind === 'net' || m.kind === 'roar') this.r?.burst(m.kind, m.side, m.power);
        break;
      default:
        break;
    }
  }

  frameIn(buf: Uint8Array): void {
    this.buffer.push(buf, 1);
    this.hadFrames = true;
  }

  replayIn(id: number, buf: Uint8Array): void {
    const info = this.pendingReplay.get(id);
    this.pendingReplay.clear();
    if (info) this.clip = { c: new ReplayClip(buf, 5, info.goalTick, info.ms - WIPE_MS), info, from: performance.now() + WIPE_MS / 2 };
  }

  private camera(): CameraMode {
    const s = this.s;
    if (!s?.match) return 'orbit';
    const scene = s.scene.type;
    if (scene === 'preview' || scene === 'lineup') return 'parade';
    if (scene !== 'live') return 'orbit';
    if (s.settings.tacticalView) return 'tactical';
    if (!this.hadFrames) return 'orbit';
    return this.view.phase === PhaseCode.Goal ? 'goal' : 'live';
  }

  private frame(now: number): void {
    const r = this.r;
    if (!r || this.w === 0) return;
    const set: Partial<BroadcastSettings> = this.s?.settings ?? {};
    const cap = URL_CONFIG.fps || set.maxFps || PRESETS[this.quality].maxFps;
    const el = now - this.last;
    if (cap > 0 && el < 1000 / cap - 3) return;
    const dt = clamp(el / 1000, 0.001, 0.12);
    this.last = now;
    this.time += dt;

    const s = this.s;
    const live = s?.live;
    const paused = live?.paused ?? false;
    this.buffer.sample(paused ? 0 : dt, live?.rate ?? 1.1667, this.view);
    if (s?.scene.type === 'live' && !paused) this.applySubs(this.view.tick);
    if (this.hadFrames && Math.floor(this.view.clock) !== this.lastSec) {
      this.lastSec = Math.floor(this.view.clock);
      this.onClock?.(this.view);
    }

    let v = this.view;
    let cam = this.camera();
    const clip = this.clip;
    if (clip && now >= clip.from) {
      const t = now - clip.from;
      if (t >= clip.info.ms - WIPE_MS || s?.scene.type !== 'live') this.clip = null;
      else {
        clip.c.sample(t, this.shown);
        v = this.shown;
        cam = 'replay';
      }
    }
    if (cam === 'parade' || (cam === 'orbit' && !this.hadFrames)) v = paradeView(this.shown, this.landscape, this.time);
    else if (set.swapDirection === false && v.half === 2) v = turned(v, this.shown);

    r.setCamera(cam, cam === 'parade' ? (s?.scene.type === 'lineup' ? this.lineupSide : Math.floor((Date.now() - (s?.scene.startedAt ?? 0)) / 7500) % 2 === 0 ? 0 : 1) : 0);
    r.render(v, paused ? 0.0001 : dt, { landscape: this.landscape, clearTop: this.layout.top, clearBottom: this.layout.bottom, allNames: set.allNames ?? false, focus: this.view.phase === PhaseCode.Goal ? this.scorer : -1 });
    if (this.view.phase === PhaseCode.Play) this.scorer = -1;
    this.measure(now, el);
  }

  private applySubs(tick: number): void {
    if (this.pendingSubs.length === 0) return;
    this.pendingSubs = this.pendingSubs.filter((p) => {
      if (tick < p.tick) return true;
      this.r?.setActor(p.idx, p.actor);
      return false;
    });
  }

  /** Rata-rata tiap 3 detik; mode otomatis turun satu tingkat bila perangkat tidak kuat. */
  private measure(now: number, el: number): void {
    if (document.hidden) {
      this.ft = [];
      this.perfAt = now;
      return;
    }
    this.ft.push(el);
    if (now - this.perfAt < 3000) return;
    const span = now - this.perfAt;
    const n = this.ft.length;
    this.perfAt = now;
    if (n < 5 || span > 6000) {
      this.ft = [];
      return;
    }
    const sorted = this.ft.sort((a, b) => a - b);
    const fps = (n / span) * 1000;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    const p: PerfSample = {
      fps: Math.round(fps * 10) / 10, frameMs: Math.round(sorted[n >> 1]! * 10) / 10, p95Ms: Math.round(sorted[Math.floor(n * 0.95)]! * 10) / 10,
      quality: this.quality, renderer: this.quality === 'canvas' ? `Canvas 2D (${this.gpu.name})` : this.r!.stats().renderer, heapMb: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null, width: this.canvas!.width, height: this.canvas!.height,
    };
    this.ft = [];
    this.onPerf?.(p);
    if (this.wanted !== 'auto' || URL_CONFIG.quality || now - this.bornAt < 6000) return;
    const cap = URL_CONFIG.fps || this.s?.settings.maxFps || PRESETS[this.quality].maxFps || 60;
    this.slow = fps < Math.min(cap * 0.72, this.quality === 'low' ? 18 : 24) ? this.slow + 1 : 0;
    const next = this.slow >= 3 ? lowerQuality(this.quality) : null;
    if (next) this.mount(next);
  }

  info(): { quality: QualityLevel; gpu: GpuInfo; drawCalls: number } {
    return { quality: this.quality, gpu: this.gpu, drawCalls: this.r?.stats().drawCalls ?? 0 };
  }
}

/** Warna penanda pemain mengikuti jersey yang terlihat, kecuali jersey terlalu gelap untuk dibaca di rumput. */
function ringColor(t: TeamInfo): string {
  const lum = (hex: string): number => {
    const n = parseInt(hex.slice(1), 16);
    return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
  };
  return [t.kit.shirt, t.kit.shirt2, t.colors.primary, t.colors.accent].find((c) => lum(c) > 0.24) ?? '#FFFFFF';
}

/** Putar lapangan 180 derajat agar tuan rumah selalu menyerang ke atas. */
function turned(v: FrameView, out: FrameView): FrameView {
  Object.assign(out, { tick: v.tick, phase: v.phase, half: v.half, clock: v.clock, owner: v.owner });
  Object.assign(out.ball, { x: -v.ball.x, y: -v.ball.y, z: v.ball.z, vx: -v.ball.vx, vy: -v.ball.vy, vz: v.ball.vz });
  v.entities.forEach((e, i) => Object.assign(out.entities[i]!, e, { x: -e.x, y: -e.y, facing: e.facing + Math.PI }));
  return out;
}
