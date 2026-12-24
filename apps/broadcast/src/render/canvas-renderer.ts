import * as THREE from 'three';
import { FrameFlag, type KitColors, PITCH } from '@nfc/shared';
import { Actors3D, Z_SCALE } from './actors3d.ts';
import { drawAds } from './ads.ts';
import { CameraRig } from './camera.ts';
import { CELL_H, CELL_W, Labels3D } from './extras3d.ts';
import type { QualityPreset } from './quality.ts';
import { MOODS, type Mood } from './stadium3d.ts';
import { type ActorInfo, type CameraMode, type FrameView, type MatchRenderer, type MatchSetup, type RendererStats, toWorldX, toWorldZ, type ViewOptions } from './view.ts';

const COUNT = 23;
const LIMBS = 8;
const BALLS = 9;
const NEAR = 1.5;

interface Item {
  depth: number;
  draw: () => void;
}

/**
 * Cadangan tanpa WebGL. Kamera, kerangka, dan pose memakai kode yang sama dengan renderer 3D;
 * yang berbeda hanya cara menggambar: garis tebal, poligon, dan lingkaran lewat Canvas 2D.
 */
export class CanvasRenderer implements MatchRenderer {
  readonly kind = 'canvas' as const;
  private readonly g: CanvasRenderingContext2D;
  private readonly rig = new CameraRig();
  private readonly actors = new Actors3D('low', 0);
  private readonly labels = new Labels3D();
  private readonly info: (ActorInfo | null)[] = new Array<ActorInfo | null>(COUNT).fill(null);
  private readonly css: { limbA: string[]; limbB: string[]; ball: string[]; shirt: string; shirt2: string; num: string; split: number[]; pattern: KitColors['pattern'] }[] = [];
  private setup: MatchSetup | null = null;
  private mood: Mood = MOODS.night;
  private crowd: HTMLCanvasElement[] = [];
  private adStrip: HTMLCanvasElement | null = null;
  private boards: readonly string[] = [];
  private readonly vp = new THREE.Matrix4();
  private W = 720;
  private H = 1280;
  private px = 0;
  private py = 0;
  private pw = 0;
  private time = 0;
  private excite = 0;
  private spin = 0;
  private confetti: { x: number; y: number; vx: number; vy: number; r: number; c: string }[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly q: QualityPreset) {
    this.g = canvas.getContext('2d', { alpha: false })!;
  }

  setMatch(m: MatchSetup): void {
    this.setup = m;
    this.mood = MOODS[m.atmosphere];
    m.actors.forEach((a, i) => this.setActor(i, a));
    this.crowd = [0, 1].map((v) => crowdTile(m.colors[0], v));
    this.adStrip = adTile(this.boards);
  }

  setBoards(custom: readonly string[]): void {
    this.boards = custom;
    if (this.adStrip) this.adStrip = adTile(custom);
  }

  setActor(i: number, a: ActorInfo): void {
    this.info[i] = a;
    this.actors.setActor(i, a);
    if (i < 22) this.labels.set(i, a);
    const at = this.actors;
    const read = (arr: ArrayLike<number>, o: number, k: number): string => `rgb(${Math.round(arr[o]! * 255 * k)},${Math.round(arr[o + 1]! * 255 * k)},${Math.round(arr[o + 2]! * 255 * k)})`;
    const limbA: string[] = [];
    const limbB: string[] = [];
    const split: number[] = [];
    const ball: string[] = [];
    for (let k = 0; k < LIMBS; k++) {
      // Sisi kanan tubuh sedikit lebih gelap supaya kedua kaki terbaca terpisah.
      const sh = k % 2 === 0 ? 0.98 : 0.8;
      limbA.push(read(at.aLimbA.array, (i * LIMBS + k) * 3, sh));
      limbB.push(read(at.aLimbB.array, (i * LIMBS + k) * 3, sh));
      split.push(Math.min(1, at.aLimbS.getX(i * LIMBS + k)));
    }
    for (let k = 0; k < BALLS; k++) ball.push(read(at.aBall.array, (i * BALLS + k) * 3, 0.96));
    this.css[i] = { limbA, limbB, ball, split, shirt: a.kit.shirt, shirt2: a.kit.shirt2, num: a.kit.number, pattern: a.kit.pattern };
  }

  resize(w: number, h: number, dpr: number): void {
    const k = Math.min(1, this.q.maxWidth / (Math.min(w, h) * dpr));
    this.W = this.canvas.width = Math.max(2, Math.round(w * dpr * k));
    this.H = this.canvas.height = Math.max(2, Math.round(h * dpr * k));
    this.rig.resize(this.W, this.H);
  }

  setCamera(mode: CameraMode, side: 0 | 1 = 0): void {
    this.rig.set(mode, side);
  }

  /** Proyeksi satu titik dunia; false bila di belakang kamera. */
  private p(x: number, y: number, z: number): boolean {
    const e = this.vp.elements;
    const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
    this.pw = w;
    if (w < NEAR) return false;
    this.px = (((e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) / w) * 0.5 + 0.5) * this.W;
    this.py = (0.5 - ((e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) / w) * 0.5) * this.H;
    return true;
  }

  /** Poligon dunia dengan pemotongan bidang dekat, ditambahkan ke path aktif. */
  private poly(pts: readonly number[]): void {
    const e = this.vp.elements;
    const n = pts.length / 3;
    let first = true;
    const put = (cx: number, cy: number, w: number): void => {
      const sx = ((cx / w) * 0.5 + 0.5) * this.W;
      const sy = (0.5 - (cy / w) * 0.5) * this.H;
      if (first) this.g.moveTo(sx, sy);
      else this.g.lineTo(sx, sy);
      first = false;
    };
    for (let i = 0; i < n; i++) {
      const a = i * 3;
      const b = ((i + 1) % n) * 3;
      const f = (o: number, r: number): number => e[r]! * pts[o]! + e[4 + r]! * pts[o + 1]! + e[8 + r]! * pts[o + 2]! + e[12 + r]!;
      const wa = f(a, 3);
      const wb = f(b, 3);
      if (wa >= NEAR) put(f(a, 0), f(a, 1), wa);
      if (wa >= NEAR !== wb >= NEAR) {
        const t = (NEAR - wa) / (wb - wa);
        put(f(a, 0) + (f(b, 0) - f(a, 0)) * t, f(a, 1) + (f(b, 1) - f(a, 1)) * t, NEAR);
      }
    }
    if (!first) this.g.closePath();
  }

  private fill(color: string, pts: readonly number[]): void {
    this.g.beginPath();
    this.poly(pts);
    this.g.fillStyle = color;
    this.g.fill();
  }

  render(f: FrameView, dt: number, o: ViewOptions): void {
    this.time += dt;
    this.excite += (0 - this.excite) * Math.min(1, dt * 0.35);
    this.actors.update(f.entities, dt);
    this.rig.update(f, dt, o);
    const cam = this.rig.cam;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = this.mood.sky;
    g.fillRect(0, 0, this.W, this.H);
    this.stands(o.landscape);
    this.pitch();
    const live = this.rig.mode !== 'orbit' && this.rig.mode !== 'goal';
    this.marks(f, live);
    const items: Item[] = [];
    for (const s of [1, -1]) {
      this.p(0, 0, -PITCH.HALF_L * s);
      items.push({ depth: this.pw, draw: () => this.goal(s) });
    }
    for (let i = 0; i < COUNT; i++) {
      const e = f.entities[i]!;
      if (!this.info[i] || e.flags & FrameFlag.Off) continue;
      if (!this.p(toWorldX(e.y), 0.8, toWorldZ(e.x)) || this.px < -80 || this.px > this.W + 80 || this.py < -80 || this.py > this.H + 120) continue;
      items.push({ depth: this.pw, draw: () => this.figure(i) });
    }
    const b = f.ball;
    if (this.p(toWorldX(b.y), 0.2 + b.z, toWorldZ(b.x))) items.push({ depth: this.pw, draw: () => this.drawBall(f, dt) });
    items.sort((x, y) => y.depth - x.depth);
    for (const it of items) it.draw();
    this.labels.update(f.entities, this.actors.heads, this.info, f.owner, o.allNames, dt, live, f.ball);
    this.drawLabels();
    this.drawConfetti(dt);
  }

  private stands(landscape: boolean): void {
    const X = PITCH.HALF_W + PITCH.RUNOFF_Y + 1.3;
    const Z = PITCH.HALF_L + PITCH.RUNOFF_X + 1.4;
    const variant = this.excite > 0.3 ? Math.floor(this.time * 5) % 2 : 0;
    const tile = this.crowd[variant];
    const side = (half: number, at: (u: number, d: number) => [number, number], near: boolean): void => {
      const wall = (y0: number, d0: number, y1: number, d1: number, c: string): void => {
        const [ax, az] = at(-half, d0);
        const [bx, bz] = at(half, d0);
        const [cx, cz] = at(half, d1);
        const [dx, dz] = at(-half, d1);
        this.fill(c, [ax, y0, az, bx, y0, bz, cx, y1, cz, dx, y1, dz]);
      };
      if (!near) {
        wall(16, 17.6, 31, 34, '#101B33');
        if (tile) this.textured(tile, half, at, 16, 17.6, 31, 34);
        wall(13.5, 17, 16, 17, '#0F2A4F');
      }
      wall(2.1, 2.4, 13.5, 17, '#131E36');
      if (tile) this.textured(tile, half, at, 2.1, 2.4, 13.5, 17);
      wall(0, 2.2, 2.1, 2.4, '#0C1730');
    };
    side(59, (u, d) => [u, -Z - d], false);
    side(67, (u, d) => [-X - d, u], false);
    side(67, (u, d) => [X + d, -u], landscape);
    side(59, (u, d) => [-u, Z + d], !landscape);
    // Tanah sampai papan iklan.
    this.fill(shade(this.mood.grassA, 0.62 * this.mood.gain), [-X, 0, -Z, X, 0, -Z, X, 0, Z, -X, 0, Z]);
    const ad = this.adStrip;
    if (!ad) return;
    this.textured(ad, 59, (u, d) => [u, -Z - d], 0, 0, 1.45, 0.12, 12);
    this.textured(ad, 67, (u, d) => [-X - d, -u], 0, 0, 1.45, 0.12, 12);
    if (!landscape) this.textured(ad, 67, (u, d) => [X + d, u], 0, 0, 1.45, 0.12, 12);
    else this.textured(ad, 59, (u, d) => [-u, Z + d], 0, 0, 1.45, 0.12, 12);
  }

  /** Bidang bertekstur: dipecah menjadi beberapa petak lalu digambar dengan transformasi afin. */
  private textured(img: HTMLCanvasElement, half: number, at: (u: number, d: number) => [number, number], y0: number, d0: number, y1: number, d1: number, nx = 14): void {
    const g = this.g;
    const iw = img.width / nx;
    for (let i = 0; i < nx; i++) {
      const u0 = -half + (i / nx) * half * 2;
      const u1 = -half + ((i + 1) / nx) * half * 2;
      const [ax, az] = at(u0, d1);
      if (!this.p(ax, y1, az)) continue;
      const x0 = this.px;
      const y00 = this.py;
      const [bx, bz] = at(u1, d1);
      if (!this.p(bx, y1, bz)) continue;
      const x1 = this.px;
      const y11 = this.py;
      const [cx, cz] = at(u0, d0);
      if (!this.p(cx, y0, cz)) continue;
      const x2 = this.px;
      const y22 = this.py;
      if (Math.max(x0, x1, x2) < -50 || Math.min(x0, x1, x2) > this.W + 50 || Math.max(y00, y11, y22) < -50 || Math.min(y00, y11, y22) > this.H + 50) continue;
      // Tepi bawah lebih lebar daripada atas; ambil rata-rata agar sambungan rapat.
      const [ex, ez] = at(u1, d0);
      if (!this.p(ex, y0, ez)) continue;
      const wx = Math.max(Math.abs(x1 - x0), Math.abs(this.px - x2));
      const k = wx / Math.max(1, Math.abs(x1 - x0));
      g.setTransform(((x1 - x0) * k) / iw, ((y11 - y00) * k) / iw, (x2 - x0) / img.height, (y22 - y00) / img.height, x0, y00);
      g.drawImage(img, i * iw, 0, iw, img.height, 0, 0, iw + 0.6, img.height + 0.6);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private pitch(): void {
    const m = this.mood;
    const W = PITCH.HALF_W;
    const L = PITCH.HALF_L;
    this.fill(shade(m.grassB, m.gain), [-W, 0, -L, W, 0, -L, W, 0, L, -W, 0, L]);
    const g = this.g;
    g.beginPath();
    for (let z = -L; z < L; z += 10.5) this.poly([-W, 0, z, W, 0, z, W, 0, Math.min(L, z + 5.25), -W, 0, Math.min(L, z + 5.25)]);
    g.fillStyle = shade(m.grassA, m.gain);
    g.fill();
    g.beginPath();
    const t = 0.085;
    const bar = (x0: number, z0: number, x1: number, z1: number): void => this.poly([x0 - t, 0, z0 - t, x1 + t, 0, z0 - t, x1 + t, 0, z1 + t, x0 - t, 0, z1 + t]);
    bar(-W, -L, W, -L);
    bar(-W, L, W, L);
    bar(-W, -L, -W, L);
    bar(W, -L, W, L);
    bar(-W, 0, W, 0);
    const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number): void => {
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        const b = a0 + ((a1 - a0) * (i + 1.04)) / n;
        this.poly([cx + Math.cos(a) * (r - t), 0, cz + Math.sin(a) * (r - t), cx + Math.cos(b) * (r - t), 0, cz + Math.sin(b) * (r - t), cx + Math.cos(b) * (r + t), 0, cz + Math.sin(b) * (r + t), cx + Math.cos(a) * (r + t), 0, cz + Math.sin(a) * (r + t)]);
      }
    };
    arc(0, 0, 9.15, 0, Math.PI * 2, 40);
    for (const s of [1, -1]) {
      const z = s * L;
      const box = (hw: number, d: number): void => {
        const z2 = z - s * d;
        bar(-hw, Math.min(z, z2), -hw, Math.max(z, z2));
        bar(hw, Math.min(z, z2), hw, Math.max(z, z2));
        bar(-hw, z2, hw, z2);
      };
      box(20.16, 16.5);
      box(9.16, 5.5);
      const spot = z - s * 11;
      bar(-0.08, spot - 0.08, 0.08, spot + 0.08);
      const half = Math.acos(5.5 / 9.15);
      const mid = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      arc(0, spot, 9.15, mid - half, mid + half, 14);
    }
    bar(-0.1, -0.1, 0.1, 0.1);
    g.fillStyle = 'rgba(244,250,246,0.92)';
    g.fill('nonzero');
  }

  private marks(f: FrameView, live: boolean): void {
    const g = this.g;
    g.fillStyle = 'rgba(2,8,14,0.36)';
    g.beginPath();
    const oval = (x: number, z: number, r: number): boolean => {
      if (!this.p(x, 0, z)) return false;
      const sx = this.px;
      const sy = this.py;
      const s = this.scale();
      if (sx < -60 || sx > this.W + 60 || sy < -60 || sy > this.H + 60) return false;
      this.p(x, 0, z + r);
      const ry = Math.max(1, Math.abs(this.py - sy), r * s * 0.3);
      g.moveTo(sx + r * s, sy);
      g.ellipse(sx, sy, r * s, ry, 0, 0, Math.PI * 2);
      return true;
    };
    for (let i = 0; i < COUNT; i++) {
      const e = f.entities[i]!;
      if (this.info[i] && !(e.flags & FrameFlag.Off)) oval(toWorldX(e.y) + 0.15, toWorldZ(e.x) - 0.15, 0.62);
    }
    oval(toWorldX(f.ball.y) + f.ball.z * 0.16, toWorldZ(f.ball.x) - f.ball.z * 0.2, 0.3);
    g.fill();
    if (!live) return;
    for (let i = 0; i < 22; i++) {
      const e = f.entities[i]!;
      const a = this.info[i];
      if (!a || (i !== f.owner && !(e.flags & FrameFlag.Receiver))) continue;
      g.beginPath();
      if (!oval(toWorldX(e.y), toWorldZ(e.x), 1.1)) continue;
      g.lineWidth = i === f.owner ? 5 : 2.5;
      g.strokeStyle = i === f.owner ? (a.isViewer ? '#F5C542' : this.setup!.colors[a.side === 1 ? 1 : 0]) : 'rgba(255,255,255,0.6)';
      g.setLineDash(i === f.owner ? [] : [7, 6]);
      g.stroke();
    }
    g.setLineDash([]);
  }

  /** Piksel per meter pada kedalaman titik terakhir. */
  private scale(): number {
    return (this.rig.cam.projectionMatrix.elements[5]! * this.H * 0.5) / this.pw;
  }

  private figure(i: number): void {
    const g = this.g;
    const c = this.css[i]!;
    const li = this.actors.limbs.instanceMatrix.array;
    const ba = this.actors.balls.instanceMatrix.array;
    const to = this.actors.torsos.instanceMatrix.array;
    const parts: { d: number; k: number; t: 0 | 1 | 2 }[] = [];
    for (let k = 0; k < LIMBS; k++) {
      const o = (i * LIMBS + k) * 16;
      this.p(li[o + 12]! + li[o + 4]! * 0.5, li[o + 13]! + li[o + 5]! * 0.5, li[o + 14]! + li[o + 6]! * 0.5);
      parts.push({ d: this.pw, k, t: 0 });
    }
    for (let k = 0; k < BALLS; k++) {
      const o = (i * BALLS + k) * 16;
      if (ba[o]! === 0 && ba[o + 1]! === 0 && ba[o + 2]! === 0) continue;
      this.p(ba[o + 12]!, ba[o + 13]!, ba[o + 14]!);
      parts.push({ d: this.pw, k, t: 1 });
    }
    const t = i * 16;
    this.p(to[t + 12]! + to[t + 4]! * 0.25, to[t + 13]! + to[t + 5]! * 0.25, to[t + 14]! + to[t + 6]! * 0.25);
    parts.push({ d: this.pw, k: 0, t: 2 });
    parts.sort((a, b) => b.d - a.d);
    g.lineCap = 'round';
    for (const q of parts) {
      if (q.t === 0) {
        const o = (i * LIMBS + q.k) * 16;
        const x = li[o + 12]!;
        const y = li[o + 13]!;
        const z = li[o + 14]!;
        const r = Math.hypot(li[o]!, li[o + 1]!, li[o + 2]!);
        this.p(x, y, z);
        const x0 = this.px;
        const y0 = this.py;
        const w = r * this.scale() * 1.9;
        this.p(x + li[o + 4]!, y + li[o + 5]!, z + li[o + 6]!);
        const x1 = this.px;
        const y1 = this.py;
        const s = c.split[q.k]!;
        const mx = x0 + (x1 - x0) * s;
        const my = y0 + (y1 - y0) * s;
        if (s < 1) {
          g.strokeStyle = c.limbB[q.k]!;
          g.lineWidth = w * 0.9;
          g.beginPath();
          g.moveTo(mx, my);
          g.lineTo(x1, y1);
          g.stroke();
        }
        g.strokeStyle = c.limbA[q.k]!;
        g.lineWidth = w * (s < 0.2 ? 1 : 1.12);
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(mx, my);
        g.stroke();
      } else if (q.t === 1) {
        const o = (i * BALLS + q.k) * 16;
        this.p(ba[o + 12]!, ba[o + 13]!, ba[o + 14]!);
        const s = this.scale();
        const r = Math.max(Math.hypot(ba[o]!, ba[o + 1]!, ba[o + 2]!), Math.hypot(ba[o + 4]!, ba[o + 5]!, ba[o + 6]!)) * s;
        g.fillStyle = c.ball[q.k]!;
        g.beginPath();
        if (q.k === 5 || q.k === 6) {
          // Sepatu memanjang searah kaki.
          const x = this.px;
          const y = this.py;
          this.p(ba[o + 12]! + ba[o + 8]!, ba[o + 13]! + ba[o + 9]!, ba[o + 14]! + ba[o + 10]!);
          const dx = this.px - x;
          const dy = this.py - y;
          g.ellipse(x, y, Math.max(r, Math.hypot(dx, dy)), r, Math.atan2(dy, dx), 0, Math.PI * 2);
        } else g.arc(this.px, this.py, Math.max(0.6, r), 0, Math.PI * 2);
        g.fill();
      } else this.torso(i, to, t, c);
    }
  }

  private torso(i: number, m: ArrayLike<number>, t: number, c: { shirt: string; shirt2: string; num: string; pattern: KitColors['pattern'] }): void {
    const g = this.g;
    const pt = (x: number, y: number, z: number): [number, number] => {
      this.p(m[t + 12]! + m[t]! * x + m[t + 4]! * y + m[t + 8]! * z, m[t + 13]! + m[t + 1]! * x + m[t + 5]! * y + m[t + 9]! * z, m[t + 14]! + m[t + 2]! * x + m[t + 6]! * y + m[t + 10]! * z);
      return [this.px, this.py];
    };
    const a = pt(-0.13, 0, 0);
    const b = pt(0.13, 0, 0);
    const d = pt(0.17, 0.42, 0);
    const e = pt(-0.17, 0.42, 0);
    const s = this.scale();
    // Lebar minimum dari ketebalan badan saat pemain menyamping.
    g.lineJoin = 'round';
    g.lineWidth = 0.17 * s;
    g.strokeStyle = g.fillStyle = c.shirt;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.lineTo(...d);
    g.lineTo(...e);
    g.closePath();
    g.fill();
    g.stroke();
    const line = (p: [number, number], q: [number, number], w: number): void => {
      g.strokeStyle = c.shirt2;
      g.lineWidth = w * s;
      g.beginPath();
      g.moveTo(...p);
      g.lineTo(...q);
      g.stroke();
    };
    g.lineCap = 'butt';
    if (c.pattern === 'stripes' || c.pattern === 'pinstripe') for (const x of [-0.13, 0, 0.13]) line(pt(x * 0.8, -0.05, 0), pt(x, 0.48, 0), c.pattern === 'stripes' ? 0.07 : 0.025);
    else if (c.pattern === 'hoops') for (const y of [0.06, 0.24, 0.42]) line(pt(-0.22, y, 0), pt(0.22, y, 0), 0.09);
    else if (c.pattern === 'sash') line(pt(-0.2, 0.44, 0), pt(0.18, 0, 0), 0.09);
    else if (c.pattern === 'center') line(pt(0, -0.04, 0), pt(0, 0.48, 0), 0.11);
    else if (c.pattern === 'chevron') line(pt(-0.2, 0.36, 0), pt(0.2, 0.36, 0), 0.08);
    g.lineCap = 'round';
    const info = this.info[i]!;
    // Nomor punggung hanya bila punggung menghadap kamera dan cukup besar untuk dibaca.
    const cam = this.rig.cam.position;
    const back = -(m[t + 8]! * (cam.x - m[t + 12]!) + m[t + 10]! * (cam.z - m[t + 14]!));
    if (info.side !== 2 && back > 0 && s > 14) {
      const n = pt(0, 0.25, 0);
      g.fillStyle = c.num;
      g.font = `900 ${Math.round(0.36 * s)}px "Big Shoulders Variable", "Arial Narrow", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(info.number), n[0], n[1]);
    }
  }

  private goal(s: number): void {
    const g = this.g;
    const z = -PITCH.HALF_L * s;
    const H = PITCH.GOAL_H * Z_SCALE;
    const W = PITCH.GOAL_HALF_W + PITCH.POST_R;
    const D = PITCH.GOAL_DEPTH * s;
    const line = (a: number[], b: number[]): void => {
      if (!this.p(a[0]!, a[1]!, a[2]!)) return;
      const x = this.px;
      const y = this.py;
      if (!this.p(b[0]!, b[1]!, b[2]!)) return;
      g.moveTo(x, y);
      g.lineTo(this.px, this.py);
    };
    g.strokeStyle = 'rgba(238,244,255,0.34)';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i <= 16; i++) {
      const x = -W + (i / 16) * W * 2;
      line([x, 0, z - D], [x, H, z - D * 0.5]);
      line([x, H, z - D * 0.5], [x, H, z]);
    }
    for (let i = 0; i <= 8; i++) {
      const y = (i / 8) * H;
      const d = D * (1 - (i / 8) * 0.5);
      line([-W, y, z - d], [W, y, z - d]);
      line([-W, y, z], [-W, y, z - d]);
      line([W, y, z], [W, y, z - d]);
    }
    g.stroke();
    this.p(0, 1, z);
    g.strokeStyle = '#F8FBFF';
    g.lineWidth = Math.max(2, 0.22 * this.scale());
    g.lineCap = 'round';
    g.beginPath();
    line([-W, 0, z], [-W, H, z]);
    line([-W, H, z], [W, H, z]);
    line([W, H, z], [W, 0, z]);
    g.stroke();
  }

  private drawBall(f: FrameView, dt: number): void {
    const b = f.ball;
    const g = this.g;
    this.spin += Math.hypot(b.vx, b.vy) * dt * 2.4;
    this.p(toWorldX(b.y), 0.27 + Math.max(0, b.z - 0.11) * Z_SCALE, toWorldZ(b.x));
    const r = Math.max(3, 0.27 * this.scale());
    const { px, py } = this;
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0D1C3D';
    g.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = this.spin + (i * Math.PI * 2) / 5;
      const k = Math.sin(this.spin * 0.7 + i);
      g.moveTo(px + Math.cos(a) * r * 0.62 + r * 0.24, py + Math.sin(a) * r * 0.62);
      g.arc(px + Math.cos(a) * r * 0.62, py + Math.sin(a) * r * 0.62, r * (0.17 + 0.07 * k), 0, Math.PI * 2);
    }
    g.fill();
  }

  private drawLabels(): void {
    const g = this.g;
    const L = this.labels;
    const k = (Math.min(this.W, this.H) / 1080) * 1.05;
    for (let n = 0; n < L.mesh.count; n++) {
      if (!this.p(L.aPos.getX(n), L.aPos.getY(n), L.aPos.getZ(n))) continue;
      const row = L.aRow.getX(n);
      const w = L.aRow.getY(n);
      g.globalAlpha = L.aRow.getZ(n);
      g.drawImage(L.canvas, (row % 2) * CELL_W + (CELL_W - w) / 2, Math.floor(row / 2) * CELL_H, w, CELL_H, this.px - (w * k) / 2, this.py - CELL_H * k * 1.1, w * k, CELL_H * k);
    }
    g.globalAlpha = 1;
  }

  private drawConfetti(dt: number): void {
    if (this.confetti.length === 0) return;
    const g = this.g;
    for (const c of this.confetti) {
      c.vy += 520 * dt;
      c.vx *= 1 - dt * 0.9;
      c.vy *= 1 - dt * 1.1;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += dt * 7;
      g.fillStyle = c.c;
      g.fillRect(c.x, c.y, 9 * Math.abs(Math.cos(c.r)) + 1, 6);
    }
    this.confetti = this.confetti.filter((c) => c.y < this.H + 20);
  }

  burst(kind: 'confetti' | 'flash' | 'net' | 'roar', side: 0 | 1 | null, power: number): void {
    if (kind === 'roar') this.excite = power;
    else if (kind === 'net') this.rig.bump(0.35 * power);
    else if (kind === 'confetti') {
      const m = this.setup;
      const cols = side === null || !m ? ['#1DF27A', '#F5C542', '#FFFFFF'] : [m.colors[side], m.kits[side].shirt2, '#F5C542'];
      for (let i = 0; i < this.q.confetti; i++) {
        const l = i % 2 === 0;
        this.confetti.push({ x: l ? 0 : this.W, y: this.H * 0.62, vx: (l ? 1 : -1) * (80 + Math.random() * 420), vy: -(420 + Math.random() * 720) * power, r: Math.random() * 6, c: cols[i % 3]! });
      }
    }
  }

  stats(): RendererStats {
    return { drawCalls: 0, triangles: 0, renderer: 'Canvas 2D' };
  }

  sync(): void {
    this.g.getImageData(0, 0, 1, 1);
  }

  dispose(): void {
    this.actors.dispose();
  }
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number): number => Math.min(255, Math.round(v * k));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function crowdTile(color: string, variant: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1120;
  c.height = 130;
  const g = c.getContext('2d')!;
  let s = 99;
  const rnd = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  g.fillStyle = '#0B1222';
  g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < 13; y++) {
    for (let x = 0; x < 112; x++) {
      const r = rnd();
      const r2 = rnd();
      if (r2 > 0.95) continue;
      const hop = variant === 1 && r > 0.45 ? -3 : 0;
      g.globalAlpha = 0.45 + 0.4 * r2;
      g.fillStyle = r < 0.55 ? color : r < 0.7 ? '#E8ECF2' : r < 0.85 ? '#24304B' : '#8A6B4A';
      g.fillRect(x * 10 + 1.5, y * 10 + 4 + hop, 7, 6);
      g.fillStyle = ['#E3B48C', '#A9713F', '#7E4E2B'][Math.floor(r2 * 3)]!;
      g.fillRect(x * 10 + 3.2, y * 10 + 0.5 + hop, 3.6, 3.6);
    }
  }
  return c;
}

function adTile(custom: readonly string[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 4200;
  c.height = 44;
  drawAds(c, custom);
  return c;
}
