import * as THREE from 'three';
import { type Atmosphere, PITCH } from '@nfc/shared';
import { Z_SCALE, type LightRig } from './actors3d.ts';
import { drawAds } from './ads.ts';

export interface Mood {
  sky: string;
  horizon: string;
  grassA: string;
  grassB: string;
  /** Terang keseluruhan lapangan. */
  gain: number;
  /** Kuat genangan cahaya lampu stadion. */
  pool: number;
  crowd: number;
  lamps: number;
  wet: number;
  light: LightRig;
}

const rig = (key: [number, number, number], keyColor: string, k: number, sky: string, ground: string, rim: number, shadow: LightRig['shadow']): LightRig => ({
  key: new THREE.Vector3(...key), keyColor: new THREE.Color(keyColor).multiplyScalar(k), sky: new THREE.Color(sky), ground: new THREE.Color(ground), rim, shadow,
});

export const MOODS: Record<Atmosphere, Mood> = {
  night: {
    sky: '#050B1A', horizon: '#0E2247', grassA: '#1B7A3C', grassB: '#239149', gain: 1, pool: 0.34, crowd: 0.72, lamps: 1, wet: 0,
    light: rig([-0.42, 1, 0.5], '#F4F9FF', 0.78, '#7C8CA8', '#2E4A3A', 0.34, [{ x: 0.42, z: -0.5, alpha: 0.34 }, { x: -0.5, z: -0.32, alpha: 0.2 }]),
  },
  rain: {
    sky: '#0A1220', horizon: '#1B2C45', grassA: '#17653A', grassB: '#1C7742', gain: 0.94, pool: 0.4, crowd: 0.6, lamps: 1, wet: 1,
    light: rig([-0.3, 1, 0.4], '#E4EEFF', 0.7, '#7F8DA3', '#2A4438', 0.42, [{ x: 0.36, z: -0.42, alpha: 0.26 }, { x: -0.4, z: -0.3, alpha: 0.16 }]),
  },
  dusk: {
    sky: '#241B4A', horizon: '#E2784A', grassA: '#2B7A38', grassB: '#378F42', gain: 1.02, pool: 0.2, crowd: 0.85, lamps: 0.8, wet: 0,
    light: rig([-0.85, 0.8, 0.25], '#FFD3A1', 0.86, '#9A8FB8', '#4A5138', 0.4, [{ x: 0.95, z: -0.28, alpha: 0.34 }, { x: -0.4, z: -0.35, alpha: 0.12 }]),
  },
  day: {
    sky: '#3E8FD6', horizon: '#BFE0F5', grassA: '#33903F', grassB: '#41A64B', gain: 1.08, pool: 0.04, crowd: 1.05, lamps: 0, wet: 0,
    light: rig([-0.5, 1, 0.35], '#FFF6E0', 0.92, '#A9BED2', '#55704A', 0.18, [{ x: 0.52, z: -0.36, alpha: 0.42 }, { x: 0.52, z: -0.36, alpha: 0 }]),
  },
};

const GROUND_VERT = /* glsl */ `varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const GROUND_FRAG = /* glsl */ `
varying vec2 vP;
uniform vec3 uA; uniform vec3 uB; uniform float uGain; uniform float uPool; uniform float uWet; uniform sampler2D uNoise; uniform vec3 uSkyRef;
float box(vec2 q, vec2 b) { vec2 d = abs(q) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main() {
  // p.x = lebar lapangan, p.y = panjang.
  vec2 p = vP;
  vec2 q = vec2(p.x, 52.5 - abs(p.y));
  float inside = box(p, vec2(34.0, 52.5));
  float d = abs(inside);
  d = min(d, max(abs(p.y), abs(p.x) - 34.0));
  d = min(d, abs(length(p) - 9.15));
  d = min(d, abs(box(q, vec2(20.16, 16.5))));
  d = min(d, abs(box(q, vec2(9.16, 5.5))));
  d = min(d, max(abs(length(q - vec2(0.0, 11.0)) - 9.15), 16.5 - q.y));
  d = min(d, length(q - vec2(0.0, 11.0)) - 0.13);
  d = min(d, length(p) - 0.13);
  vec2 k = vec2(34.0 - abs(p.x), q.y);
  d = min(d, max(abs(length(k) - 1.0), -min(k.x, k.y)));
  float w = fwidth(p.x) + fwidth(p.y);
  float line = 1.0 - smoothstep(0.075, 0.075 + w * 0.75, d);
  line *= 1.0 - smoothstep(0.08, 0.2, inside);

  // Pola potongan rumput: pita memanjang ditambah kotak halus.
  float s1 = smoothstep(-0.06, 0.06, sin(p.y * 3.14159 / 5.25));
  float s2 = smoothstep(-0.06, 0.06, sin(p.x * 3.14159 / 6.8));
  float band = s1 * 0.78 + s2 * 0.22;
  vec3 c = mix(uA, uB, band);
  #ifdef DETAIL
  float n = texture2D(uNoise, p * 0.31).r;
  float n2 = texture2D(uNoise, p * 0.047 + 0.3).g;
  c *= 0.9 + 0.17 * n + 0.1 * (n2 - 0.5);
  // Rumput aus di depan gawang dan di titik tengah.
  float wear = exp(-dot(q - vec2(0.0, 1.5), q - vec2(0.0, 1.5)) * 0.06) * 0.5 + exp(-dot(p, p) * 0.35) * 0.2;
  c = mix(c, vec3(0.34, 0.33, 0.17), wear * smoothstep(0.35, 0.8, n) * 0.55);
  #endif
  // Area di luar garis lebih gelap, lalu lintasan teknis.
  float off = smoothstep(0.0, 0.5, inside);
  c = mix(c, uA * 0.66, off * 0.8);
  c = mix(c, vec3(0.10, 0.13, 0.19), smoothstep(5.2, 5.6, inside));
  c = mix(c, vec3(0.95, 0.98, 0.96), line * 0.93);
  // Cahaya baked: empat menara lampu dan redup di tepi.
  vec2 a = abs(p) / vec2(34.0, 52.5);
  float pool = exp(-dot(a - vec2(0.62, 0.6), a - vec2(0.62, 0.6)) * 2.4);
  float vig = 1.0 - 0.3 * smoothstep(0.7, 1.7, length(a));
  c *= uGain * vig * (1.0 - uPool * 0.42 + uPool * pool);
  #ifdef DETAIL
  c += uSkyRef * uWet * (0.045 + 0.04 * smoothstep(0.35, 0.95, n2));
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

const CROWD_VERT = /* glsl */ `varying vec2 vUv; varying float vH; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CROWD_FRAG = /* glsl */ `
varying vec2 vUv; varying float vH;
uniform float uTime; uniform float uExcite; uniform float uGain; uniform vec3 uHome; uniform vec3 uAway; uniform float uAwayShare; uniform vec2 uCells; uniform float uFlash;
float h1(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  vec2 g = vUv * uCells;
  vec2 id = floor(g);
  float r = h1(id);
  float r2 = h1(id + 17.0);
  // Setiap orang melompat dengan fase sendiri; sorak membuat semuanya bergerak.
  float hop = abs(sin(uTime * (3.2 + r * 2.4) + r2 * 6.28)) * uExcite * 0.42;
  vec2 f = fract(g) - vec2(0.5, 0.12 + hop);
  float aa = fwidth(g.x) * 1.4;
  float body = 1.0 - smoothstep(0.33, 0.33 + aa, max(abs(f.x) * 1.05, abs(f.y - 0.2) * 1.15));
  float head = 1.0 - smoothstep(0.17, 0.17 + aa, length((f - vec2(0.0, 0.62)) * vec2(1.0, 1.05)));
  float away = step(1.0 - uAwayShare, vUv.x);
  vec3 team = mix(uHome, uAway, away);
  vec3 shirt = r < 0.52 ? team : r < 0.68 ? vec3(0.92) : r < 0.82 ? vec3(0.13, 0.16, 0.25) : vec3(0.35 + r2 * 0.5, 0.3 + r * 0.3, 0.32);
  shirt *= 0.62 + 0.5 * r2;
  vec3 skin = mix(vec3(0.42, 0.26, 0.17), vec3(0.86, 0.66, 0.5), r2);
  vec3 seat = vec3(0.045, 0.07, 0.13);
  float empty = step(0.955, r2);
  vec3 c = mix(seat, shirt, body * (1.0 - empty));
  c = mix(c, skin * 0.9, head * (1.0 - empty));
  // Jauh dari kamera detail melebur menjadi warna rata, tanpa kedip.
  float lod = clamp(aa * 1.5 - 0.45, 0.0, 1.0);
  c = mix(c, mix(seat, team * 0.55 + 0.1, 0.62), lod);
  // Lorong tribun
  float aisle = step(0.965, fract(vUv.x * 9.0));
  c = mix(c, vec3(0.16, 0.2, 0.28), aisle);
  c *= uGain * (0.5 + 0.55 * smoothstep(0.0, 1.0, 1.0 - vUv.y));
  float fl = step(0.9985 - uFlash * 0.006, h1(id + floor(uTime * 7.0) * 3.1));
  c += fl * (1.0 - empty) * vec3(0.9, 0.95, 1.0) * (0.4 + uFlash);
  gl_FragColor = vec4(c, 1.0);
}`;

function adTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 64;
  drawAds(c);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

function noiseTexture(): THREE.DataTexture {
  const n = 128;
  const d = new Uint8Array(n * n * 4);
  let s = 12345;
  const rnd = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const low = new Float32Array(16 * 16).map(() => rnd());
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const fx = (x / n) * 16;
      const fy = (y / n) * 16;
      const x0 = Math.floor(fx) % 16;
      const y0 = Math.floor(fy) % 16;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const v = (a: number, b: number): number => low[(b % 16) * 16 + (a % 16)]!;
      const l = (v(x0, y0) * (1 - tx) + v(x0 + 1, y0) * tx) * (1 - ty) + (v(x0, y0 + 1) * (1 - tx) + v(x0 + 1, y0 + 1) * tx) * ty;
      d[i] = 90 + rnd() * 165;
      d[i + 1] = l * 255;
      d[i + 2] = 0;
      d[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function netTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

const NET_VERT = /* glsl */ `
uniform vec4 uHit; varying vec2 vUv;
void main() {
  vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0);
  // Jaring menggembung di titik bola masuk.
  float d = distance(w.xyz, uHit.xyz);
  float b = exp(-d * d * 0.55) * uHit.w;
  w.z += sign(w.z) * b; w.y += b * 0.25;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const NET_FRAG = /* glsl */ `uniform sampler2D uTex; varying vec2 vUv; void main() { float a = texture2D(uTex, vUv).a; if (a < 0.03) discard; gl_FragColor = vec4(0.93, 0.96, 1.0, a * 0.62); }`;

const MM = new THREE.Matrix4();
/** Ukuran bidang lapangan yang dipanggang, meter. */
const BAKE_W = 96;
const BAKE_L = 128;

/** Lapangan, gawang, papan iklan, tribun, dan lampu. Semua cahaya dihitung di shader (baked), tanpa shadow map. */
export class Stadium3D {
  readonly group = new THREE.Group();
  private readonly ground: THREE.ShaderMaterial;
  private readonly crowd: THREE.ShaderMaterial[] = [];
  private readonly crowdMeshes: THREE.Mesh[] = [];
  private readonly plane: THREE.Mesh;
  /** Hasil panggang tekstur untuk mode Rendah. */
  private baked: { ground: THREE.WebGLRenderTarget; crowd: THREE.WebGLRenderTarget[][]; mats: THREE.MeshBasicMaterial[] } | null = null;
  private readonly ads: THREE.CanvasTexture;
  private readonly net: THREE.ShaderMaterial;
  private readonly hit = new THREE.Vector4(0, 0, 999, 0);
  private hitAt = -9;
  private readonly lamps: THREE.Sprite[] = [];
  private readonly sides: Record<'far' | 'near' | 'left' | 'right', THREE.Group>;
  private readonly boardMats: THREE.MeshBasicMaterial[] = [];
  private readonly sky: THREE.ShaderMaterial;
  excite = 0.12;
  flash = 0;

  constructor(detail: 'high' | 'medium' | 'low') {
    this.ground = new THREE.ShaderMaterial({
      vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, defines: detail === 'low' ? {} : { DETAIL: 1 },
      uniforms: { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uGain: { value: 1 }, uPool: { value: 0.3 }, uWet: { value: 0 }, uNoise: { value: noiseTexture() }, uSkyRef: { value: new THREE.Color('#9FC3FF') } },
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(190, 230), this.ground);
    plane.rotation.x = -Math.PI / 2;
    // Digambar setelah tribun dan pemain: piksel yang tertutup tidak dihitung dua kali (penting tanpa GPU).
    plane.renderOrder = 8;
    this.plane = plane;
    this.group.add(plane);

    this.sky = new THREE.ShaderMaterial({
      depthWrite: false, side: THREE.BackSide, uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() } },
      vertexShader: 'varying float vY; void main() { vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vY; uniform vec3 uTop; uniform vec3 uHor; void main() { gl_FragColor = vec4(mix(uHor, uTop, smoothstep(0.0, 0.45, vY)), 1.0); }',
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 16, 8), this.sky);
    dome.renderOrder = 9;
    this.group.add(dome);

    this.ads = adTexture();
    this.net = new THREE.ShaderMaterial({ vertexShader: NET_VERT, fragmentShader: NET_FRAG, uniforms: { uTex: { value: netTexture() }, uHit: { value: this.hit } }, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    this.sides = { far: new THREE.Group(), near: new THREE.Group(), left: new THREE.Group(), right: new THREE.Group() };
    this.buildSides(detail);
    this.buildGoals();
    this.buildFlags();
    this.buildBenches();
    this.buildLamps();
  }

  private buildSides(detail: 'high' | 'medium' | 'low'): void {
    const X = PITCH.HALF_W + PITCH.RUNOFF_Y + 1.3;
    const Z = PITCH.HALF_L + PITCH.RUNOFF_X + 1.4;
    const wall = new THREE.MeshBasicMaterial({ color: '#0C1730' });
    const ribbon = new THREE.MeshBasicMaterial({ color: '#0F2A4F' });
    const rear = new THREE.MeshBasicMaterial({ color: '#0A1428', side: THREE.BackSide });
    const make = (g: THREE.Group, len: number, base: number, awayShare: number): void => {
      // Ruang lokal: stand memanjang di X, menjauhi lapangan ke -Z.
      const quad = (y0: number, z0: number, y1: number, z1: number, mat: THREE.Material, u = 1): THREE.Mesh => {
        const geo = new THREE.BufferGeometry();
        const h = len / 2;
        geo.setAttribute('position', new THREE.Float32BufferAttribute([-h, y0, -z0, h, y0, -z0, h, y1, -z1, -h, y1, -z1], 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, 1, 0, 1], 2));
        geo.setIndex([0, 1, 2, 0, 2, 3]);
        const m = new THREE.Mesh(geo, mat);
        g.add(m);
        return m;
      };
      const tier = (y0: number, z0: number, y1: number, z1: number, rows: number): THREE.Mesh => {
        const m = quad(y0, z0, y1, z1, stand(rows));
        this.crowdMeshes.push(m);
        return m;
      };
      const stand = (rows: number): THREE.ShaderMaterial => {
        const m = new THREE.ShaderMaterial({
          vertexShader: CROWD_VERT, fragmentShader: CROWD_FRAG, side: THREE.DoubleSide,
          uniforms: { uTime: { value: 0 }, uExcite: { value: 0.1 }, uGain: { value: 1 }, uHome: { value: new THREE.Color() }, uAway: { value: new THREE.Color() }, uAwayShare: { value: awayShare }, uCells: { value: new THREE.Vector2(Math.round(len / 1.05), rows) }, uFlash: { value: 0 } },
        });
        this.crowd.push(m);
        return m;
      };
      const board = new THREE.MeshBasicMaterial({ map: this.ads.clone() });
      board.map!.repeat.set(len / 92, 1);
      this.boardMats.push(board);
      quad(0, base, 1.45, base + 0.12, board);
      // Sisi belakang papan polos, supaya iklan tidak terbaca terbalik dari arah kamera.
      quad(0, base + 0.02, 1.45, base + 0.14, rear);
      quad(0, base + 2.2, 2.1, base + 2.4, wall);
      tier(2.1, base + 2.4, 13.5, base + 17, 13);
      quad(13.5, base + 17, 16, base + 17, ribbon);
      const upper = tier(16, base + 17.6, 31, base + 34, 15);
      upper.userData.upper = true;
      const roof = quad(34, base + 13, 37, base + 37, new THREE.MeshBasicMaterial({ color: '#0A1226', side: THREE.DoubleSide }));
      roof.userData.upper = true;
      if (detail === 'low') roof.visible = false;
    };
    make(this.sides.far, 118, 0, 0.16);
    this.sides.far.position.z = -Z;
    make(this.sides.near, 118, 0, 0);
    this.sides.near.position.z = Z;
    this.sides.near.rotation.y = Math.PI;
    make(this.sides.left, 134, 0, 0);
    this.sides.left.position.x = -X;
    this.sides.left.rotation.y = Math.PI / 2;
    make(this.sides.right, 134, 0, 0);
    this.sides.right.position.x = X;
    this.sides.right.rotation.y = -Math.PI / 2;
    for (const g of Object.values(this.sides)) this.group.add(g);
  }

  setBoards(custom: readonly string[]): void {
    drawAds(this.ads.image as HTMLCanvasElement, custom);
    for (const m of this.boardMats) m.map!.needsUpdate = true;
  }

  /** Sembunyikan tribun yang berada di antara kamera dan lapangan. */
  setNearSide(landscape: boolean): void {
    const hideUpper = (g: THREE.Group, hide: boolean): void => {
      for (const c of g.children) if (c.userData.upper) c.visible = !hide;
    };
    hideUpper(this.sides.near, !landscape);
    hideUpper(this.sides.right, landscape);
    this.sides.right.visible = true;
    for (const c of this.sides.right.children) if (!c.userData.upper) c.visible = true;
  }

  private buildGoals(): void {
    const post = new THREE.MeshBasicMaterial({ color: '#F8FBFF' });
    const H = PITCH.GOAL_H * Z_SCALE;
    const W = PITCH.GOAL_HALF_W + PITCH.POST_R;
    const D = PITCH.GOAL_DEPTH;
    const r = 0.11;
    for (const s of [1, -1]) {
      const g = new THREE.Group();
      const cyl = (len: number): THREE.Mesh => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), post);
      for (const x of [-W, W]) {
        const p = cyl(H);
        p.position.set(x, H / 2, 0);
        g.add(p);
      }
      const bar = cyl(W * 2 + r * 2);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, H, 0);
      g.add(bar);
      const panel = (pts: number[][], nu: number, nv: number, ru: number, rv: number): void => {
        // Panel terbagi halus supaya jaring bisa menggembung.
        const geo = new THREE.PlaneGeometry(1, 1, nu, nv);
        const pos = geo.getAttribute('position');
        const uv = geo.getAttribute('uv');
        for (let i = 0; i < pos.count; i++) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          const [a, b, c, d] = pts as [number[], number[], number[], number[]];
          const f = (k: number): number => (a[k]! * (1 - u) + b[k]! * u) * (1 - v) + (d[k]! * (1 - u) + c[k]! * u) * v;
          pos.setXYZ(i, f(0), f(1), f(2));
          uv.setXY(i, u * ru, v * rv);
        }
        const m = new THREE.Mesh(geo, this.net);
        m.renderOrder = 8;
        g.add(m);
      };
      const top = D * 0.5;
      panel([[-W, 0, -D], [W, 0, -D], [W, H, -top], [-W, H, -top]], 14, 8, 20, 10);
      panel([[-W, H, -top], [W, H, -top], [W, H, 0], [-W, H, 0]], 8, 2, 20, 3);
      panel([[-W, 0, 0], [-W, 0, -D], [-W, H, -top], [-W, H, 0]], 3, 5, 5, 10);
      panel([[W, 0, 0], [W, 0, -D], [W, H, -top], [W, H, 0]], 3, 5, 5, 10);
      // s=1: gawang di +x simulasi, yaitu -Z dunia.
      g.position.z = -PITCH.HALF_L * s;
      if (s === -1) g.rotation.y = Math.PI;
      this.group.add(g);
    }
  }

  private buildFlags(): void {
    const pole = new THREE.MeshBasicMaterial({ color: '#F5F7FA' });
    const cloth = new THREE.MeshBasicMaterial({ color: '#1DF27A', side: THREE.DoubleSide });
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 5), pole);
        p.position.set(x * PITCH.HALF_W, 1.15, z * PITCH.HALF_L);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.52), cloth);
        f.position.set(x * PITCH.HALF_W + 0.42, 2.02, z * PITCH.HALF_L);
        this.group.add(p, f);
      }
    }
  }

  private buildBenches(): void {
    const glass = new THREE.MeshBasicMaterial({ color: '#7FB3E8', side: THREE.DoubleSide, transparent: true, opacity: 0.26, depthWrite: false });
    const frame = new THREE.MeshBasicMaterial({ color: '#C7D6EA' });
    const seat = new THREE.MeshBasicMaterial({ color: '#0D1B36' });
    const people = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: '#FFFFFF' }), 32);
    let n = 0;
    const put = (x: number, y: number, z: number, w: number, h: number, color: string): void => {
      MM.makeScale(w, h, w);
      MM.setPosition(x, y, z);
      people.setMatrixAt(n, MM);
      people.setColorAt(n, new THREE.Color(color));
      n++;
    };
    for (const z of [-11, 11]) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 8), seat);
      b.position.y = 0.28;
      const r = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 8.4), glass);
      r.rotation.x = -Math.PI / 2;
      r.position.set(-0.1, 1.95, 0);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.95), glass);
      back.rotation.y = Math.PI / 2;
      back.position.set(-0.85, 0.98, 0);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 8.5), frame);
      bar.position.set(0.65, 1.95, 0);
      r.renderOrder = back.renderOrder = 9;
      g.add(b, r, back, bar);
      const X = -(PITCH.HALF_W + 3.1);
      g.position.set(X, 0, z);
      this.group.add(g);
      for (let i = 0; i < 8; i++) {
        const pz = z - 3.5 + i;
        put(X + 0.05, 0.95, pz, 0.62, 0.95, z < 0 ? '#1B3A6B' : '#A63A28');
        put(X + 0.12, 1.55, pz, 0.36, 0.4, ['#E3B48C', '#A9713F', '#7E4E2B', '#C98F63'][(i * 3) % 4]!);
      }
    }
    people.count = n;
    people.frustumCulled = false;
    this.group.add(people);
  }

  private buildLamps(): void {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.12, 'rgba(235,244,255,0.75)');
    gr.addColorStop(0.4, 'rgba(150,190,255,0.18)');
    gr.addColorStop(1, 'rgba(120,170,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
          s.position.set(x * (50 + k * 5), 41, z * (88 - k * 9));
          s.scale.setScalar(17);
          s.renderOrder = 9;
          this.lamps.push(s);
          this.group.add(s);
        }
      }
    }
  }

  setMood(m: Mood, home: string, away: string): void {
    const g = this.ground.uniforms;
    g.uA!.value.set(m.grassA);
    g.uB!.value.set(m.grassB);
    g.uGain!.value = m.gain;
    g.uPool!.value = m.pool;
    g.uWet!.value = m.wet;
    this.sky.uniforms.uTop!.value.set(m.sky);
    this.sky.uniforms.uHor!.value.set(m.horizon);
    for (const c of this.crowd) {
      c.uniforms.uHome!.value.set(home);
      c.uniforms.uAway!.value.set(away);
      c.uniforms.uGain!.value = m.crowd;
    }
    for (const l of this.lamps) l.visible = m.lamps > 0;
    for (const b of this.boardMats) b.color.setScalar(m.lamps > 0 ? 1.0 : 0.92);
  }

  /**
   * Mode Rendah: garis, rumput, cahaya, dan penonton dipanggang sekali menjadi tekstur, sehingga
   * tiap frame cukup membaca tekstur. Dipanggil ulang saat suasana atau warna tim berganti.
   */
  bake(gl: THREE.WebGLRenderer): void {
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    const cam = new THREE.Camera();
    const paint = (rt: THREE.WebGLRenderTarget, m: THREE.Material): void => {
      quad.material = m;
      gl.setRenderTarget(rt);
      gl.render(scene, cam);
    };
    const target = (w: number, h: number): THREE.WebGLRenderTarget =>
      new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapNearestFilter, magFilter: THREE.LinearFilter });
    if (!this.baked) {
      const ground = target(1536, 2048);
      const crowd = this.crowd.map((m) => {
        const c = m.uniforms.uCells!.value as THREE.Vector2;
        return [0, 1, 2].map(() => target(Math.min(2048, c.x * 12), c.y * 12));
      });
      const mats = this.crowdMeshes.map((mesh) => {
        const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
        mesh.material = mat;
        return mat;
      });
      const flat = new THREE.Mesh(new THREE.PlaneGeometry(BAKE_W, BAKE_L), new THREE.MeshBasicMaterial({ map: ground.texture }));
      flat.rotation.x = -Math.PI / 2;
      flat.renderOrder = 8;
      this.plane.visible = false;
      this.group.add(flat);
      this.baked = { ground, crowd, mats };
    }
    const g = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vP; void main() { vP = vec2(position.x * ${(BAKE_W / 2).toFixed(1)}, -position.y * ${(BAKE_L / 2).toFixed(1)}); gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: GROUND_FRAG, defines: { DETAIL: 1 }, uniforms: this.ground.uniforms,
    });
    paint(this.baked.ground, g);
    g.dispose();
    this.crowd.forEach((m, i) => {
      const c = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; varying float vH; void main() { vUv = uv; vH = 0.0; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: CROWD_FRAG, uniforms: m.uniforms });
      this.baked!.crowd[i]!.forEach((rt, k) => {
        m.uniforms.uTime!.value = 1.7 + k * 0.23;
        m.uniforms.uExcite!.value = k === 0 ? 0.08 : 0.95;
        m.uniforms.uFlash!.value = k === 0 ? 0 : 0.7;
        paint(rt, c);
      });
      c.dispose();
    });
    gl.setRenderTarget(null);
    quad.geometry.dispose();
  }

  /** Bola masuk di titik ini (dunia Three.js). */
  hitNet(x: number, y: number, z: number, time: number): void {
    this.hit.set(x, y, z, 0);
    this.hitAt = time;
  }

  update(time: number, dt: number): void {
    const t = time - this.hitAt;
    this.hit.w = t < 1.6 ? 1.15 * Math.exp(-t * 2.4) * Math.abs(Math.cos(t * 7)) + (t < 0.12 ? t * 4 : 0) : 0;
    this.excite += (0.1 - this.excite) * Math.min(1, dt * 0.35);
    this.flash += (0.05 - this.flash) * Math.min(1, dt * 0.5);
    if (this.baked) {
      // Penonton bergantian duduk dan melompat dari tiga gambar jadi.
      const k = this.excite > 0.3 ? 1 + (Math.floor(time * 5) % 2) : 0;
      this.baked.mats.forEach((m, i) => {
        const map = this.baked!.crowd[i]![this.excite > 0.3 && i % 2 === 1 ? 3 - k : k]!.texture;
        if (m.map !== map) {
          const first = m.map === null;
          m.map = map;
          if (first) m.needsUpdate = true;
        }
      });
    } else for (const c of this.crowd) {
      c.uniforms.uTime!.value = time;
      c.uniforms.uExcite!.value = this.excite;
      c.uniforms.uFlash!.value = this.flash;
    }
    // Papan LED berganti tiap beberapa detik, bukan bergulir terus, agar tidak mengganggu mata.
    const slot = Math.floor(time / 9);
    const k = Math.min(1, (time / 9 - slot) * 9);
    for (let i = 0; i < this.boardMats.length; i++) this.boardMats[i]!.map!.offset.x = (slot + k * k * (3 - 2 * k)) * 0.2 + i * 0.13;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
