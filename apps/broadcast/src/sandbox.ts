/**
 * Sandbox renderer: menjalankan match engine langsung di browser tanpa server.
 * Dipakai untuk uji visual dan benchmark yang bisa diulang persis (seed tetap).
 * Contoh: sandbox.html?seed=a&t=40&q=high&w=1080&h=1920
 */
import '@fontsource-variable/big-shoulders/index.css';
import '@fontsource-variable/sofia-sans-semi-condensed/index.css';
import { generateName, generateNpc } from '@nfc/career-system';
import { CLUBS, resolveKits } from '@nfc/league-system';
import { MatchEngine } from '@nfc/match-engine';
import { type Atmosphere, createFrame, decodeFrame, FORMATIONS, type FrameData, type MatchConfig, type Position, Rng, type SheetPlayer, type TeamSheet } from '@nfc/shared';
import { blend, createView } from './net/frames.ts';
import { CanvasRenderer } from './render/canvas-renderer.ts';
import { detectGpu, PRESETS, type QualityLevel } from './render/quality.ts';
import { ThreeRenderer } from './render/three-renderer.ts';
import { type ActorInfo, type CameraMode, type MatchRenderer, REFEREE_KIT } from './render/view.ts';

const q = new URLSearchParams(location.search);
const seed = q.get('seed') ?? 'sandbox';
const quality = (q.get('q') ?? 'high') as QualityLevel;
const W = Number(q.get('w') ?? innerWidth);
const H = Number(q.get('h') ?? innerHeight);

function team(rng: Rng, i: number, kit: TeamSheet['kit'], gkKit: TeamSheet['kit'], viewers: string[]): TeamSheet {
  const c = CLUBS[i]!;
  const taken = new Set<string>();
  const mk = (id: string, pos: Position, n: number, name?: string): SheetPlayer => {
    const s = generateNpc(rng, pos, c.level, 24);
    return { id, name: name ?? generateName(rng, taken).display, number: n, position: pos, altPositions: [], foot: s.foot, weakFoot: s.weakFoot, heightCm: s.heightCm, attributes: s.attributes, overall: s.overall, fitness: 98, morale: 60, isViewer: name !== undefined, look: s.look };
  };
  const nums = [1, 3, 4, 5, 2, 6, 8, 10, 11, 9, 7];
  const slots = FORMATIONS[c.formation];
  const starters = slots.map((s, k) => mk(`${c.id}-${k}`, s.pos, nums[k]!, k === 9 ? viewers[0] : k === 7 ? viewers[1] : undefined));
  return { clubId: c.id, name: c.name, shortName: c.short, kit, gkKit, formation: c.formation, style: c.style, starters, bench: (['GK', 'CB', 'CM', 'ST', 'LW'] as Position[]).map((p, k) => mk(`${c.id}-b${k}`, p, 20 + k)), captainId: starters[5]!.id };
}

const rng = new Rng(`sandbox-${seed}`);
const hi = Number(q.get('home') ?? 0);
const ai = Number(q.get('away') ?? 1);
const kits = resolveKits(CLUBS[hi]!, CLUBS[ai]!);
const cfg: MatchConfig = {
  matchId: seed, seed, home: team(rng, hi, kits.home, kits.homeGk, ['Alvin', 'Citra']), away: team(rng, ai, kits.away, kits.awayGk, ['Sultan Bekasi', 'Budi']), halfSeconds: 210, homeAdvantage: 1, maxSubs: 5, friendly: true,
};

const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.style.width = `${W}px`;
canvas.style.height = `${H}px`;
await document.fonts.load('900 40px "Big Shoulders Variable"');
await document.fonts.load('800 40px "Sofia Sans Semi Condensed Variable"');
const r: MatchRenderer = quality === 'canvas' ? new CanvasRenderer(canvas, PRESETS.canvas) : new ThreeRenderer(canvas, PRESETS[quality]);
r.resize(W, H, Number(q.get('dpr') ?? 1));

const engine = new MatchEngine(cfg);
const actor = (p: SheetPlayer, side: 0 | 1, isGK: boolean): ActorInfo => ({ name: p.name, number: p.number, isViewer: p.isViewer, isGK, side, kit: side === 0 ? (isGK ? cfg.home.gkKit : cfg.home.kit) : isGK ? cfg.away.gkKit : cfg.away.kit, look: p.look, height: p.heightCm / 180 });
const actors = engine.w.players.map((p) => actor(p.sheet, p.side, p.isGK));
actors.push({ name: 'Wasit', number: 0, isViewer: false, isGK: false, side: 2, kit: REFEREE_KIT, look: { skin: 2, hair: 1, hairColor: 0 }, height: 1 });
r.setMatch({ id: seed, actors, colors: [CLUBS[hi]!.colors.primary, CLUBS[ai]!.colors.primary], kits: [cfg.home.kit, cfg.away.kit], atmosphere: (q.get('mood') ?? 'night') as Atmosphere });
r.setCamera((q.get('cam') ?? 'live') as CameraMode);

const a: FrameData = createFrame();
const b: FrameData = createFrame();
const view = createView();
const rate = Number(q.get('rate') ?? 1.1667);
let acc = 0;
let goals = 0;
const opts = { landscape: W > H, clearTop: Number(q.get('ct') ?? 0.15), clearBottom: Number(q.get('cb') ?? 0.36), allNames: q.get('names') === '1', focus: -1 };

let undrawn = 0;
function advance(dt: number, draw = true): void {
  acc += dt * 30 * rate;
  undrawn += dt;
  while (acc >= 1) {
    acc -= 1;
    decodeFrame(engine.frameBytes, a);
    engine.step();
    decodeFrame(engine.frameBytes, b);
    if (engine.goals.length > goals) {
      goals = engine.goals.length;
      const g = engine.goals.at(-1)!;
      r.burst('net', g.side, 1);
      r.burst('roar', g.side, 1);
      r.burst('confetti', g.side, 1);
    }
  }
  if (!draw) return;
  blend(a, b, acc, view);
  r.render(view, undrawn, opts);
  undrawn = 0;
}

const skip = Number(q.get('t') ?? 0);
for (let i = 0; i < skip * 30; i++) engine.step();
decodeFrame(engine.frameBytes, a);
decodeFrame(engine.frameBytes, b);
goals = engine.goals.length;
// Beberapa langkah awal agar kamera dan pose sudah tenang.
for (let i = 0; i < 20; i++) advance(1 / 60, i === 19);

declare global {
  interface Window {
    nfc: Record<string, unknown>;
  }
}
window.nfc = {
  engine, renderer: r, gpu: detectGpu(), step: (dt: number, n = 1) => { for (let i = 0; i < n; i++) advance(dt, i === n - 1); return { t: engine.w.time, score: engine.w.score, phase: engine.phase, ball: [engine.w.ball.x, engine.w.ball.y, engine.w.ball.z] }; },
  stats: () => r.stats(), camera: (m: CameraMode) => r.setCamera(m),
  /** Ukur kinerja gambar nyata selama beberapa detik. */
  bench: (sec: number) => new Promise((res) => {
    const ft: number[] = [];
    const js: number[] = [];
    const t0 = performance.now();
    let last = t0;
    const loop = (): void => {
      const n = performance.now();
      const dt = n - last;
      last = n;
      ft.push(dt);
      const s = performance.now();
      advance(Math.min(0.1, dt / 1000));
      js.push(performance.now() - s);
      if (n - t0 < sec * 1000) requestAnimationFrame(loop);
      else {
        ft.shift();
        const sorted = [...ft].sort((x, y) => x - y);
        const jsS = [...js].sort((x, y) => x - y);
        // Biaya murni per gambar, tanpa dibatasi laju penyegaran monitor.
        const t1 = performance.now();
        let k = 0;
        while (performance.now() - t1 < 1500 && k < 240) {
          advance(1 / 60);
          r.sync();
          k++;
        }
        const costMs = (performance.now() - t1) / k;
        const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        res({ fps: +((ft.length / (n - t0)) * 1000).toFixed(1), frameP50: +sorted[sorted.length >> 1]!.toFixed(1), frameP95: +sorted[Math.floor(sorted.length * 0.95)]!.toFixed(1), jsP50: +jsS[jsS.length >> 1]!.toFixed(2), costMs: +costMs.toFixed(2), heapMb: mem ? +(mem.usedJSHeapSize / 1048576).toFixed(1) : null, ...r.stats(), quality, size: [canvas.width, canvas.height] });
      }
    };
    requestAnimationFrame(loop);
  }),
};
if (q.get('run') === '1') {
  let last = performance.now();
  const loop = (): void => {
    const n = performance.now();
    advance(Math.min(0.1, (n - last) / 1000));
    last = n;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
document.title = 'siap';
