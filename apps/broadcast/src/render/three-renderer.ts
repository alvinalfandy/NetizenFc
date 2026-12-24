import * as THREE from 'three';
import { Actors3D } from './actors3d.ts';
import { CameraRig } from './camera.ts';
import { Ball3D, Confetti3D, Labels3D, Marks3D, Rain3D } from './extras3d.ts';
import type { QualityPreset } from './quality.ts';
import { MOODS, Stadium3D } from './stadium3d.ts';
import { type ActorInfo, type CameraMode, type FrameView, type MatchRenderer, type MatchSetup, type RendererStats, type ViewOptions } from './view.ts';

// Warna diperlakukan apa adanya (sRGB) dari CSS sampai layar; pencahayaan sudah disesuaikan untuk itu.
THREE.ColorManagement.enabled = false;

/** Renderer utama: Three.js/WebGL2, sekitar 40 panggilan gambar per frame berkat instancing. */
export class ThreeRenderer implements MatchRenderer {
  readonly kind = 'webgl' as const;
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly rig = new CameraRig();
  private readonly stadium: Stadium3D;
  private readonly actors: Actors3D;
  private readonly ball = new Ball3D();
  private readonly marks: Marks3D;
  private readonly labels = new Labels3D();
  private readonly confetti = new Confetti3D();
  private readonly rain: Rain3D | null;
  private readonly info: (ActorInfo | null)[] = new Array<ActorInfo | null>(23).fill(null);
  private readonly colors = [new THREE.Color('#1DF27A'), new THREE.Color('#38BDF8')];
  private setup: MatchSetup | null = null;
  private time = 0;
  private name = '';
  private readonly tmp = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, private readonly q: QualityPreset) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, stencil: q.shadowPasses > 0, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.shadowMap.enabled = false;
    this.gl.info.autoReset = true;
    const ctx = this.gl.getContext();
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    this.name = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
    this.stadium = new Stadium3D(q.detail);
    this.actors = new Actors3D(q.detail, q.shadowPasses);
    this.marks = new Marks3D(q.shadowPasses === 0);
    this.rain = q.rain > 0 ? new Rain3D(q.rain) : null;
    this.scene.add(this.stadium.group, this.marks.mesh, this.actors.group, this.ball.group, this.labels.mesh, this.confetti.mesh);
    if (this.rain) this.scene.add(this.rain.mesh);
  }

  setMatch(m: MatchSetup): void {
    this.setup = m;
    m.actors.forEach((a, i) => this.setActor(i, a));
    this.colors[0]!.set(m.colors[0]);
    this.colors[1]!.set(m.colors[1]);
    const mood = MOODS[m.atmosphere];
    this.stadium.setMood(mood, m.colors[0], m.colors[1]);
    if (this.q.level === 'low') this.stadium.bake(this.gl);
    this.actors.setLight(mood.light);
    if (this.rain) this.rain.mesh.visible = m.atmosphere === 'rain';
  }

  setBoards(custom: readonly string[]): void {
    this.stadium.setBoards(custom);
  }

  setActor(i: number, a: ActorInfo): void {
    this.info[i] = a;
    this.actors.setActor(i, a);
    if (i < 22) this.labels.set(i, a);
  }

  resize(w: number, h: number, dpr: number): void {
    // Batasi jumlah piksel sebenarnya sesuai mode; CSS memperbesar hasilnya ke ukuran layar.
    const short = Math.min(w, h) * dpr;
    const k = Math.min(1, this.q.maxWidth / short);
    const pw = Math.max(2, Math.round(w * dpr * k));
    const ph = Math.max(2, Math.round(h * dpr * k));
    this.gl.setPixelRatio(1);
    this.gl.setSize(pw, ph, false);
    this.rig.resize(pw, ph);
    this.labels.resize(pw, ph, Math.min(pw, ph) / 1080);
  }

  setCamera(mode: CameraMode, side: 0 | 1 = 0): void {
    this.rig.set(mode, side);
  }

  render(f: FrameView, dt: number, o: ViewOptions): void {
    this.time += dt;
    this.stadium.setNearSide(o.landscape);
    this.actors.update(f.entities, dt);
    this.rig.update(f, dt, o);
    this.ball.update(f, dt, this.rig.cam);
    const live = this.rig.mode === 'live' || this.rig.mode === 'replay' || this.rig.mode === 'tactical';
    this.marks.update(f.entities, this.info, f.owner, this.colors, live);
    this.labels.update(f.entities, this.actors.heads, this.info, f.owner, o.allNames, dt, live, f.ball);
    this.stadium.update(this.time, dt);
    this.confetti.update(this.time, dt);
    this.rain?.update(dt, this.tmp.set(-f.ball.y, 0, -f.ball.x));
    this.gl.render(this.scene, this.rig.cam);
  }

  burst(kind: 'confetti' | 'flash' | 'net' | 'roar', side: 0 | 1 | null, power: number): void {
    const b = this.ball.position;
    if (kind === 'net') {
      this.stadium.hitNet(b.x, b.y, b.z, this.time);
      this.rig.bump(0.35 * power);
    } else if (kind === 'roar') {
      this.stadium.excite = Math.min(1, 0.95 * power);
      this.stadium.flash = Math.min(1, 0.8 * power);
    } else if (kind === 'flash') this.stadium.flash = Math.min(1, power);
    else {
      const m = this.setup;
      const c = side === null || !m ? ['#1DF27A', '#F5C542'] : [m.colors[side], m.kits[side].shirt2];
      this.confetti.fire(this.tmp.set(side === null ? 0 : b.x * 0.4, 0, side === null ? 6 : b.z * 0.72), c[0]!, c[1]!, power, this.time, this.q.confetti);
    }
  }

  stats(): RendererStats {
    return { drawCalls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, renderer: this.name };
  }

  sync(): void {
    const g = this.gl.getContext();
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Tinggi bola di layar 0..1, dipakai antarmuka untuk menghindari menutupi permainan. */
  ballScreenY(): number {
    this.tmp.copy(this.ball.position).project(this.rig.cam);
    return (1 - this.tmp.y) / 2;
  }

  dispose(): void {
    this.actors.dispose();
    this.stadium.dispose();
    this.gl.dispose();
  }
}
