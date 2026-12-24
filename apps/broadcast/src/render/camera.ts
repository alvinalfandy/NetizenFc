import * as THREE from 'three';
import { clamp, lerp, PITCH, smoothstep } from '@nfc/shared';
import { type CameraMode, type FrameView, toWorldX, toWorldZ, type ViewOptions } from './view.ts';
import { Z_SCALE } from './actors3d.ts';

interface Shot {
  /** Titik fokus dunia. */
  fx: number;
  fy: number;
  fz: number;
  dist: number;
  elev: number;
  azim: number;
  fov: number;
}

/**
 * Operator kamera. Portrait memakai kamera dari belakang gawang bawah (lapangan memanjang ke atas),
 * landscape memakai kamera sisi lapangan. Semua perpindahan diredam pegas kritis agar tidak membuat mual.
 */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(40, 9 / 16, 1, 900);
  mode: CameraMode = 'live';
  focusSide: 0 | 1 = 0;
  private readonly cur: Shot = { fx: 0, fy: 0, fz: 0, dist: 92, elev: 0.82, azim: 0, fov: 38 };
  private readonly vel = { fx: 0, fz: 0, dist: 0 };
  private cut = true;
  private t = 0;
  private modeAt = 0;
  private shake = 0;
  private w = 1080;
  private h = 1920;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.cam.aspect = w / h;
  }

  set(mode: CameraMode, side: 0 | 1 = 0): void {
    if (mode === this.mode && side === this.focusSide) return;
    // Pindah adegan memakai potongan langsung seperti siaran TV, bukan terbang melintasi stadion.
    this.cut = !(this.mode === 'live' && mode === 'goal') && !(this.mode === 'goal' && mode === 'live');
    this.mode = mode;
    this.focusSide = side;
    this.modeAt = this.t;
  }

  bump(p: number): void {
    this.shake = Math.max(this.shake, p);
  }

  private target(f: FrameView, o: ViewOptions): Shot {
    const b = f.ball;
    const land = o.landscape;
    const bx = b.x;
    const by = b.y;
    const near = smoothstep(24, 44, Math.abs(bx));
    const el = this.t - this.modeAt;
    switch (this.mode) {
      case 'tactical':
        return { fx: 0, fy: 0, fz: 0, dist: land ? 150 : 300, elev: 1.555, azim: 0, fov: land ? 36 : 30 };
      case 'orbit': {
        const a = Math.sin(el * 0.11 + 0.4) * 0.38;
        return { fx: 0, fy: 2, fz: land ? 0 : -4, dist: land ? 118 : 128, elev: 0.5 + Math.sin(el * 0.09) * 0.07, azim: a, fov: 40 };
      }
      case 'parade': {
        // Menyusuri barisan pemain satu tim, rendah dan dekat seperti saat lagu kebangsaan.
        const s = this.focusSide === 0 ? 1 : -1;
        const u = 3 + 17 * smoothstep(0, 9.5, el);
        return land
          ? { fx: 1, fy: 1.5, fz: u * s, dist: 30, elev: 0.2, azim: 0.3 * s, fov: 26 }
          : { fx: -u * s, fy: 1.4, fz: 0, dist: 25, elev: 0.2, azim: -0.34 * s, fov: 36 };
      }
      case 'replay': {
        // Sudut rendah menyamping, mendekat perlahan ke arah gawang.
        const s = by >= 0 ? 1 : -1;
        const z = smoothstep(0, 5, el);
        return { fx: toWorldX(clamp(by, -22, 22)), fy: 1.1 + b.z * 0.6, fz: toWorldZ(clamp(bx + Math.sign(bx) * 3, -49, 49)), dist: lerp(land ? 50 : 60, land ? 32 : 40, z), elev: lerp(0.52, 0.4, z), azim: (land ? 0 : bx < 0 ? Math.PI : 0) + s * lerp(0.62, 0.34, z), fov: 34 };
      }
      case 'goal': {
        // Sesaat menatap bola di jaring, lalu mengikuti pencetak gol merayakan.
        const e = o.focus >= 0 ? f.entities[o.focus]! : null;
        const x = e ? e.x : bx;
        const y = e ? e.y : by;
        return { fx: toWorldX(clamp(y, -29, 29)), fy: 1.6, fz: toWorldZ(clamp(x, -47, 47)), dist: land ? 40 : 52, elev: land ? 0.42 : 0.56, azim: 0, fov: land ? 30 : 38 };
      }
      default: {
        // Bola sedikit mendahului fokus; batas menjaga garis tepi tetap terlihat.
        const lx = clamp(bx + clamp(b.vx * 0.42, -6.5, 6.5), -PITCH.HALF_L + (land ? 21 : 12.5), PITCH.HALF_L - (land ? 21 : 11));
        const ly = clamp(by + clamp(b.vy * 0.24, -3, 3), land ? -16 : -17.5, land ? 16 : 17.5);
        return {
          fx: toWorldX(ly), fy: 0.6 + Math.min(3, b.z * 0.25), fz: toWorldZ(lx),
          dist: land ? lerp(84, 74, near) : lerp(90, 78, near), elev: land ? 0.52 : lerp(0.83, 0.79, near), azim: 0, fov: land ? 23 : 38,
        };
      }
    }
  }

  update(f: FrameView, dt: number, o: ViewOptions): void {
    this.t += dt;
    const t = this.target(f, o);
    const c = this.cur;
    if (this.cut) {
      Object.assign(c, t);
      this.vel.fx = this.vel.fz = this.vel.dist = 0;
      this.cut = false;
    } else {
      const quick = this.mode === 'replay' || this.mode === 'parade' ? 6.5 : 2.7;
      spring(c, this.vel, 'fx', t.fx, quick, dt);
      spring(c, this.vel, 'fz', t.fz, quick, dt);
      spring(c, this.vel, 'dist', t.dist, 1.3, dt);
      const k = Math.min(1, dt * 2.2);
      c.fy += (t.fy - c.fy) * k;
      c.elev += (t.elev - c.elev) * k;
      c.fov += (t.fov - c.fov) * k;
      c.azim += Math.atan2(Math.sin(t.azim - c.azim), Math.cos(t.azim - c.azim)) * k;
    }
    this.shake *= Math.exp(-dt * 3.2);
    const jx = Math.sin(this.t * 47) * this.shake * 0.5;
    const jy = Math.sin(this.t * 39 + 1) * this.shake * 0.4;
    const base = o.landscape ? Math.PI / 2 : 0;
    const a = base + c.azim;
    const ce = Math.cos(c.elev) * c.dist;
    const cam = this.cam;
    cam.position.set(c.fx + Math.sin(a) * ce + jx, c.fy * Z_SCALE + Math.sin(c.elev) * c.dist + jy, c.fz + Math.cos(a) * ce);
    cam.up.set(0, 1, 0);
    if (this.mode === 'tactical') cam.up.set(o.landscape ? -1 : 0, 0, o.landscape ? 0 : -1);
    cam.lookAt(c.fx + jx, c.fy, c.fz);
    cam.fov = c.fov;
    // Geser pusat gambar ke tengah area yang bebas grafis.
    const mid = (o.clearTop + (1 - o.clearBottom)) / 2;
    const off = (0.5 - mid) * this.h;
    cam.setViewOffset(this.w, this.h, 0, off, this.w, this.h);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}

/** Pegas teredam kritis: mulus, tanpa osilasi, tidak bergantung frame rate. */
function spring<K extends 'fx' | 'fz' | 'dist'>(c: Shot, v: Record<K, number>, k: K, target: number, w: number, dt: number): void {
  const e = Math.exp(-w * dt);
  const d = c[k] - target;
  const tmp = (v[k] + w * d) * dt;
  c[k] = target + (d + tmp) * e;
  v[k] = (v[k] - w * tmp) * e;
}
