import * as THREE from 'three';
import { Anim, clamp, FrameFlag } from '@nfc/shared';
import { applyAction, locomotion, newPose, type Pose, strideLength } from './pose.ts';
import { type ActorInfo, BOOTS, type EntityView, HAIR, SKIN, toWorldX, toWorldZ } from './view.ts';

/** Figur sedikit lebih besar dari ukuran asli supaya terbaca di layar HP. */
export const FIGURE_SCALE = 1.62;
/** Ketinggian bola, lompatan, dan mistar ikut diperbesar agar proporsional dengan figur. */
export const Z_SCALE = 1.45;

const COUNT = 23;
const LIMBS = 8;
const BALLS = 9;

const HIP_Y = 0.88;
const HIP_W = 0.098;
const THIGH = 0.42;
const SHIN = 0.42;
const SHOULDER_W = 0.212;
const ARM = 0.28;
const FORE = 0.26;
const HEAD_R = 0.142;

const PATTERN: Record<string, number> = { solid: 0, stripes: 1, hoops: 2, halves: 3, sash: 4, sleeves: 5, pinstripe: 6, chevron: 7, center: 8 };

const LIGHTING = /* glsl */ `
uniform vec3 uKey; uniform vec3 uKeyCol; uniform vec3 uSky; uniform vec3 uGround; uniform float uRim;
vec3 shade(vec3 base, vec3 n, vec3 v) {
  float d = max(0.0, dot(n, uKey));
  float band = smoothstep(0.02, 0.5, d) * 0.75 + d * 0.25;
  vec3 hemi = mix(uGround, uSky, n.y * 0.5 + 0.5);
  float face = max(0.0, dot(n, v));
  float rim = pow(1.0 - face, 3.0) * uRim;
  // Lampu isi dari arah kamera: pemain tidak pernah gelap total walau membelakangi lampu utama.
  return base * (hemi + uKeyCol * band + vec3(0.26, 0.28, 0.32) * face) + rim * vec3(0.75, 0.88, 1.0);
}`;

const LIMB_VERT = /* glsl */ `
attribute vec3 aColA; attribute vec3 aColB; attribute vec2 aSplit;
varying vec3 vN; varying vec3 vV; varying vec3 vA; varying vec3 vB; varying float vY; varying float vS;
void main() {
  vec3 p = position;
  float a = 1.0 - smoothstep(aSplit.x - 0.03, aSplit.x + 0.03, position.y);
  p.xz *= mix(1.0, aSplit.y, a) * mix(1.0, 0.82, clamp(position.y, 0.0, 1.0));
  vec4 w = instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(instanceMatrix) * vec3(normal.x, normal.y * 0.05, normal.z));
  vV = normalize(cameraPosition - w.xyz);
  vA = aColA; vB = aColB; vY = position.y; vS = aSplit.x;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const LIMB_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vA; varying vec3 vB; varying float vY; varying float vS;
${LIGHTING}
void main() { gl_FragColor = vec4(shade(vY < vS ? vA : vB, normalize(vN), normalize(vV)), 1.0); }`;

const BALL_VERT = /* glsl */ `
attribute vec3 aColA;
varying vec3 vN; varying vec3 vV; varying vec3 vA; varying vec3 vL; varying float vFace;
void main() {
  vL = position;
  // Bola pertama dari tiap pemain adalah kepala.
  vFace = gl_InstanceID % 9 == 0 ? 1.0 : 0.0;
  vec4 w = instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(instanceMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vA = aColA;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const BALL_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vA; varying vec3 vL; varying float vFace;
${LIGHTING}
void main() {
  vec3 c = vA;
  if (vFace > 0.5 && vL.z > 0.2) {
    // Mata dan alis, terlihat saat barisan pemain dan tayangan ulang.
    vec2 e = vec2(abs(vL.x) - 0.33, vL.y - 0.02);
    float w = fwidth(vL.y) * 1.3 + 0.002;
    float eye = 1.0 - smoothstep(0.105 - w, 0.105 + w, length(e * vec2(1.2, 0.82)));
    float brow = (1.0 - smoothstep(0.03 - w, 0.03 + w, abs(e.y - 0.2 + e.x * 0.12))) * (1.0 - smoothstep(0.15 - w, 0.15 + w, abs(e.x)));
    c = mix(c, vec3(0.05, 0.06, 0.09), max(eye, brow * 0.75));
  }
  gl_FragColor = vec4(shade(c, normalize(vN), normalize(vV)), 1.0);
}`;

const TORSO_VERT = /* glsl */ `
attribute vec3 aColA; attribute vec3 aColB; attribute vec3 aColN; attribute vec2 aKit;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vA; varying vec3 vB; varying vec3 vC; varying vec2 vK;
void main() {
  vec4 w = instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(instanceMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  vP = position; vA = aColA; vB = aColB; vC = aColN; vK = aKit;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const TORSO_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vA; varying vec3 vB; varying vec3 vC; varying vec2 vK;
uniform sampler2D uDigits;
${LIGHTING}
float digit(vec2 uv, float d) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return texture2D(uDigits, vec2((d + uv.x) / 10.0, uv.y)).a;
}
void main() {
  float x = vP.x / 0.21, y = vP.y / 0.5;
  float k = floor(vK.x + 0.5);
  float m = 0.0;
  if (k == 1.0) m = step(0.5, fract(x * 1.75 + 0.25));
  else if (k == 2.0) m = step(0.5, fract(y * 2.6 + 0.2));
  else if (k == 3.0) m = step(0.0, x);
  else if (k == 4.0) m = 1.0 - smoothstep(0.17, 0.2, abs(x * 0.62 + (y - 0.52)) );
  else if (k == 6.0) m = 1.0 - smoothstep(0.05, 0.08, abs(fract(x * 2.6) - 0.5));
  else if (k == 7.0) m = 1.0 - smoothstep(0.1, 0.13, abs(y - 0.66 - abs(x) * 0.3));
  else if (k == 8.0) m = 1.0 - smoothstep(0.24, 0.27, abs(x));
  vec3 c = mix(vA, vB, m);
  // Kerah
  if (y > 0.97) c = vB;
  float n = vK.y;
  if (n > 0.5 && vP.z < 0.02) {
    // Nomor punggung; kiri-kanan dibalik karena dilihat dari belakang.
    vec2 q = vec2(-x, (y - 0.24) / 0.56);
    float a = 0.0;
    // Jersey bermotif diberi bidang polos di belakang nomor agar terbaca dari jauh.
    if (k > 0.5 && k != 5.0 && k != 3.0) c = mix(vA, c, smoothstep(0.62, 0.68, abs(q.x)) + step(1.06, q.y) + step(q.y, -0.06) > 0.5 ? 1.0 : 0.0);
    if (n > 9.5) {
      a = max(digit(vec2((q.x + 0.62) / 0.6, q.y), floor(n / 10.0)), digit(vec2((q.x - 0.02) / 0.6, q.y), mod(n, 10.0)));
    } else a = digit(vec2((q.x + 0.34) / 0.68, q.y), n);
    c = mix(c, vC, a);
  }
  gl_FragColor = vec4(shade(c, normalize(vN), normalize(vV)), 1.0);
}`;

const SHADOW_VERT = /* glsl */ `
uniform vec2 uDir; uniform float uFlare;
#ifdef LIMB
attribute vec2 aSplit;
#endif
void main() {
  vec3 p = position;
  #ifdef LIMB
  p.xz *= mix(1.0, aSplit.y, 1.0 - step(aSplit.x, position.y));
  #endif
  vec4 w = instanceMatrix * vec4(p, 1.0);
  w.xz += uDir * max(0.0, w.y);
  w.y = 0.02;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHADOW_FRAG = /* glsl */ `uniform float uAlpha; void main() { gl_FragColor = vec4(0.0, 0.02, 0.05, uAlpha); }`;

/** Kapsul meruncing satuan: y 0..1, radius 1. */
function limbGeometry(radial: number): THREE.BufferGeometry {
  const pts = [[0, -0.07], [0.7, -0.045], [1, 0.02], [1, 0.5], [1, 0.98], [0.7, 1.045], [0, 1.07]].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, radial);
}

/** Batang tubuh: penampang elips yang melebar di bahu. */
function torsoGeometry(radial: number): THREE.BufferGeometry {
  const rings: [number, number, number][] = [[0, 0.142, 0.1], [0.12, 0.152, 0.108], [0.28, 0.186, 0.122], [0.4, 0.206, 0.12], [0.46, 0.188, 0.104], [0.5, 0.11, 0.078], [0.515, 0.0, 0.0]];
  const pos: number[] = [];
  const idx: number[] = [];
  rings.forEach(([y, a, b]) => {
    for (let i = 0; i <= radial; i++) {
      const t = (i / radial) * Math.PI * 2;
      // Superelips agar bahu terasa persegi.
      const c = Math.cos(t);
      const s = Math.sin(t);
      const e = 0.78;
      pos.push(Math.sign(c) * Math.pow(Math.abs(c), e) * a, y, Math.sign(s) * Math.pow(Math.abs(s), e) * b);
    }
  });
  const n = radial + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < radial; i++) {
      const a = r * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function digitTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1000;
  c.height = 140;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 150px "Big Shoulders Variable", "Arial Narrow", sans-serif';
  for (let i = 0; i < 10; i++) {
    g.save();
    g.translate(i * 100 + 50, 76);
    g.scale(1.25, 1);
    g.fillText(String(i), 0, 0);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

export interface LightRig {
  key: THREE.Vector3;
  keyColor: THREE.Color;
  sky: THREE.Color;
  ground: THREE.Color;
  rim: number;
  shadow: { x: number; z: number; alpha: number }[];
}

interface ActorState {
  phase: number;
  idle: number;
  speed: number;
  pose: Pose;
  kickRight: boolean;
}

const col = (hex: string): THREE.Color => new THREE.Color(hex);

/**
 * 23 figur dalam tiga panggilan gambar: anggota badan, bola-bola (kepala, tangan, sepatu, pinggul),
 * dan batang tubuh. Bayangan memakai matriks yang sama, diproyeksikan ke tanah.
 */
export class Actors3D {
  readonly group = new THREE.Group();
  readonly limbs: THREE.InstancedMesh;
  readonly balls: THREE.InstancedMesh;
  readonly torsos: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh[] = [];
  private readonly mats: THREE.ShaderMaterial[] = [];
  private readonly shadowMats: THREE.ShaderMaterial[] = [];
  private readonly st: ActorState[] = [];
  private readonly info: (ActorInfo | null)[] = new Array<ActorInfo | null>(COUNT).fill(null);
  readonly aLimbA = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * LIMBS * 3), 3);
  readonly aLimbB = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * LIMBS * 3), 3);
  readonly aLimbS = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * LIMBS * 2), 2);
  readonly aBall = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * BALLS * 3), 3);
  readonly aTA = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  readonly aTB = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  readonly aTN = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 3), 3);
  private readonly aTK = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2);
  /** Posisi kepala tiap pemain di dunia, untuk label. */
  readonly heads = Array.from({ length: COUNT }, () => new THREE.Vector3());
  readonly feet = Array.from({ length: COUNT }, () => new THREE.Vector3());

  constructor(detail: 'high' | 'medium' | 'low', shadowPasses: number) {
    const radial = detail === 'high' ? 10 : detail === 'medium' ? 8 : 6;
    const uniforms = {
      uKey: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Color(1, 1, 1) }, uSky: { value: new THREE.Color(0.6, 0.6, 0.7) }, uGround: { value: new THREE.Color(0.2, 0.3, 0.2) }, uRim: { value: 0.25 },
      uDigits: { value: digitTexture() },
    };
    const mat = (v: string, f: string): THREE.ShaderMaterial => {
      const m = new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms });
      this.mats.push(m);
      return m;
    };
    const lg = limbGeometry(radial);
    lg.setAttribute('aColA', this.aLimbA);
    lg.setAttribute('aColB', this.aLimbB);
    lg.setAttribute('aSplit', this.aLimbS);
    this.limbs = new THREE.InstancedMesh(lg, mat(LIMB_VERT, LIMB_FRAG), COUNT * LIMBS);
    const sg = new THREE.SphereGeometry(1, detail === 'high' ? 14 : 10, detail === 'high' ? 10 : 7);
    sg.setAttribute('aColA', this.aBall);
    this.balls = new THREE.InstancedMesh(sg, mat(BALL_VERT, BALL_FRAG), COUNT * BALLS);
    const tg = torsoGeometry(detail === 'low' ? 10 : 16);
    tg.setAttribute('aColA', this.aTA);
    tg.setAttribute('aColB', this.aTB);
    tg.setAttribute('aColN', this.aTN);
    tg.setAttribute('aKit', this.aTK);
    this.torsos = new THREE.InstancedMesh(tg, mat(TORSO_VERT, TORSO_FRAG), COUNT);

    for (let s = 0; s < shadowPasses; s++) {
      for (const [src, limb] of [[this.limbs, true], [this.balls, false], [this.torsos, false]] as const) {
        const m = new THREE.ShaderMaterial({
          vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG, uniforms: { uDir: { value: new THREE.Vector2() }, uAlpha: { value: 0.3 }, uFlare: { value: 1 } }, defines: limb ? { LIMB: 1 } : {}, transparent: true, depthWrite: false,
          stencilWrite: true, stencilRef: s + 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        });
        m.userData.pass = s;
        const im = new THREE.InstancedMesh(src.geometry, m, src.count);
        // Berbagi buffer matriks: pose dihitung sekali, dipakai tubuh dan bayangan.
        im.instanceMatrix = src.instanceMatrix;
        im.frustumCulled = false;
        im.renderOrder = 2 + s;
        this.shadows.push(im);
        this.shadowMats.push(m);
        this.group.add(im);
      }
    }
    for (const m of [this.limbs, this.balls, this.torsos]) {
      m.frustumCulled = false;
      // Pemain digambar paling awal agar rumput di belakangnya tidak dihitung.
      m.renderOrder = -2;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
    }
    for (let i = 0; i < COUNT; i++) this.st.push({ phase: i * 1.7, idle: i * 0.9, speed: 0, pose: newPose(), kickRight: true });
  }

  setLight(l: LightRig): void {
    for (const m of this.mats) {
      m.uniforms.uKey!.value.copy(l.key).normalize();
      m.uniforms.uKeyCol!.value.copy(l.keyColor);
      m.uniforms.uSky!.value.copy(l.sky);
      m.uniforms.uGround!.value.copy(l.ground);
      m.uniforms.uRim!.value = l.rim;
    }
    for (const m of this.shadowMats) {
      const s = l.shadow[m.userData.pass as number] ?? l.shadow[0]!;
      m.uniforms.uDir!.value.set(s.x, s.z);
      m.uniforms.uAlpha!.value = s.alpha;
    }
  }

  setActor(i: number, a: ActorInfo): void {
    this.info[i] = a;
    this.st[i]!.kickRight = true;
    const skin = col(SKIN[a.look.skin % SKIN.length]!);
    const hair = col(HAIR[a.look.hairColor % HAIR.length]!);
    const shirt = col(a.kit.shirt);
    const shirt2 = col(a.kit.shirt2);
    const sleeve = a.kit.pattern === 'sleeves' ? shirt2 : a.kit.pattern === 'halves' ? shirt : shirt;
    const shorts = col(a.kit.shorts);
    const socks = col(a.kit.socks);
    const boots = a.side === 2 ? col('#0B0F19') : col(BOOTS[(a.number * 7 + a.look.hair) % BOOTS.length]!);
    const glove = a.isGK ? col('#F8FAFC') : skin;
    const L = i * LIMBS;
    const limb = (k: number, A: THREE.Color, B: THREE.Color, split: number, flare: number): void => {
      A.toArray(this.aLimbA.array, (L + k) * 3);
      B.toArray(this.aLimbB.array, (L + k) * 3);
      this.aLimbS.setXY(L + k, split, flare);
    };
    limb(0, shorts, skin, 0.56, 1.34);
    limb(1, shorts, skin, 0.56, 1.34);
    limb(2, skin, socks, 0.12, 1.02);
    limb(3, skin, socks, 0.12, 1.02);
    limb(4, sleeve, skin, a.isGK ? 1.2 : 0.66, 1.26);
    limb(5, a.kit.pattern === 'halves' ? shirt2 : sleeve, skin, a.isGK ? 1.2 : 0.66, 1.26);
    limb(6, a.isGK ? sleeve : skin, glove, a.isGK ? 0.78 : 1.2, 1);
    limb(7, a.isGK ? sleeve : skin, glove, a.isGK ? 0.78 : 1.2, 1);
    const B = i * BALLS;
    [skin, hair, hair, glove, glove, boots, boots, shorts, a.side === 2 ? shirt2 : hair].forEach((c, k) => c.toArray(this.aBall.array, (B + k) * 3));
    shirt.toArray(this.aTA.array, i * 3);
    shirt2.toArray(this.aTB.array, i * 3);
    col(a.kit.number).toArray(this.aTN.array, i * 3);
    this.aTK.setXY(i, PATTERN[a.kit.pattern] ?? 0, a.side === 2 ? 0 : a.number % 100);
    for (const at of [this.aLimbA, this.aLimbB, this.aLimbS, this.aBall, this.aTA, this.aTB, this.aTN, this.aTK]) at.needsUpdate = true;
  }

  update(ents: readonly EntityView[], dt: number): void {
    for (let i = 0; i < COUNT; i++) this.place(i, ents[i]!, dt);
    this.limbs.instanceMatrix.needsUpdate = true;
    this.balls.instanceMatrix.needsUpdate = true;
    this.torsos.instanceMatrix.needsUpdate = true;
  }

  private place(i: number, e: EntityView, dt: number): void {
    const a = this.info[i];
    const st = this.st[i]!;
    if (!a || (e.flags & FrameFlag.Off) !== 0) {
      this.hide(i);
      return;
    }
    const accel = dt > 0 ? clamp((e.speed - st.speed) / dt, -9, 9) : 0;
    st.speed += (e.speed - st.speed) * Math.min(1, dt * 14);
    st.idle += dt;
    st.phase = (st.phase + ((Math.PI * 2) / strideLength(e.speed)) * e.speed * dt) % (Math.PI * 2);
    const p = locomotion(st.pose, st.phase, e.speed, accel, st.idle);
    if (e.anim === Anim.Kick && e.animTime < 0.06) st.kickRight = Math.sin(st.phase) < 0.2 || a.look.hair % 5 !== 0;
    applyAction(p, e.anim, e.animTime, i + a.number, st.kickRight);

    const S = FIGURE_SCALE * a.height;
    const wx = toWorldX(e.y);
    const wz = toWorldZ(e.x);
    // Rotasi akar: yaw lalu pitch lalu roll.
    M.makeRotationFromEuler(E.set(p.pitch, e.facing + Math.PI + p.yaw, p.roll, 'YXZ'));
    basis(M, RX, RY, RZ);
    const py = (HIP_Y + p.lift) * S + e.z * Z_SCALE;
    P0.set(wx, py, wz);

    const li = i * LIMBS;
    const bi = i * BALLS;
    for (let s = 0; s < 2; s++) {
      const sg = s === 0 ? 1 : -1;
      const h = s === 0 ? p.hipL : p.hipR;
      const k = s === 0 ? p.kneeL : p.kneeR;
      const sp = s === 0 ? p.spreadL : p.spreadR;
      local(H, P0, RX, RY, RZ, sg * HIP_W * S, -0.03 * S, 0);
      dir(D, RX, RY, RZ, sg * Math.sin(sp), -Math.cos(h) * Math.cos(sp), Math.sin(h) * Math.cos(sp));
      K.copy(H).addScaledVector(D, THIGH * S);
      const f = h - k;
      dir(D2, RX, RY, RZ, sg * Math.sin(sp) * 0.4, -Math.cos(f), Math.sin(f));
      A.copy(K).addScaledVector(D2, SHIN * S);
      if (A.y < 0.07 * S) A.y = 0.07 * S;
      bone(this.limbs, li + s, H, K, 0.086 * S);
      bone(this.limbs, li + 2 + s, K, A, 0.066 * S);
      const fp = f * 0.72;
      dir(D, RX, RY, RZ, 0, Math.sin(fp) * 0.9, Math.cos(fp));
      T.copy(A).addScaledVector(D, 0.055 * S);
      T.y = Math.max(0.045 * S, T.y - 0.03 * S);
      ell(this.balls, bi + 5 + s, T, D, 0.058 * S, 0.05 * S, 0.135 * S);
      if (s === 0) this.feet[i]!.copy(A);
    }
    // Batang tubuh
    M2.makeRotationFromEuler(E.set(p.lean, p.twist, p.sway, 'YXZ'));
    M2.premultiply(M);
    basis(M2, TX, TY, TZ);
    local(B0, P0, RX, RY, RZ, 0, 0.05 * S, 0);
    mat4(this.torsos, i, B0, TX, TY, TZ, S, S, S);
    local(T, P0, RX, RY, RZ, 0, 0.0, 0);
    mat4(this.balls, bi + 7, T, RX, RY, RZ, 0.158 * S, 0.125 * S, 0.12 * S);
    for (let s = 0; s < 2; s++) {
      const sg = s === 0 ? 1 : -1;
      const sh = s === 0 ? p.shL : p.shR;
      const o = s === 0 ? p.outL : p.outR;
      const el = s === 0 ? p.elL : p.elR;
      local(H, B0, TX, TY, TZ, sg * SHOULDER_W * S, 0.42 * S, 0);
      dir(D, TX, TY, TZ, sg * Math.sin(o), -Math.cos(sh) * Math.cos(o), Math.sin(sh) * Math.cos(o));
      K.copy(H).addScaledVector(D, ARM * S);
      dir(D2, TX, TY, TZ, sg * Math.sin(o) * 0.45, -Math.cos(sh + el), Math.sin(sh + el));
      A.copy(K).addScaledVector(D2, FORE * S);
      bone(this.limbs, li + 4 + s, H, K, 0.056 * S);
      bone(this.limbs, li + 6 + s, K, A, 0.045 * S);
      T.copy(A).addScaledVector(D2, 0.03 * S);
      const hr = (a.isGK ? 0.07 : 0.05) * S;
      mat4(this.balls, bi + 3 + s, T, TX, TY, TZ, hr, hr, hr);
    }
    // Kepala dan rambut
    M3.makeRotationX(p.nod);
    M3.premultiply(M2);
    basis(M3, HX, HY, HZ);
    local(H, B0, TX, TY, TZ, 0, 0.5 * S, 0);
    const hr = HEAD_R * S;
    K.copy(H).addScaledVector(HY, 0.13 * S).addScaledVector(HZ, 0.012 * S);
    mat4(this.balls, bi, K, HX, HY, HZ, hr * 0.92, hr * 1.04, hr * 0.97);
    this.heads[i]!.copy(K);
    this.hair(a.look.hair, bi, K, hr);
    // Detail tambahan: sanggul, atau peluit wasit yang tak terlihat dari jauh.
    if (a.look.hair !== 5 || a.side === 2) zero(this.balls, bi + 8);
    else {
      T.copy(K).addScaledVector(HY, hr * 0.95).addScaledVector(HZ, -hr * 0.6);
      mat4(this.balls, bi + 8, T, HX, HY, HZ, hr * 0.4, hr * 0.4, hr * 0.4);
    }
  }

  private hair(style: number, bi: number, head: THREE.Vector3, r: number): void {
    zero(this.balls, bi + 2);
    const put = (k: number, up: number, back: number, sx: number, sy: number, sz: number): void => {
      T.copy(head).addScaledVector(HY, up * r).addScaledVector(HZ, -back * r);
      mat4(this.balls, bi + k, T, HX, HY, HZ, sx * r, sy * r, sz * r);
    };
    switch (style % 8) {
      case 1: put(1, 0.22, 0.12, 0.97, 0.86, 0.98); break;
      case 2: put(1, 0.36, 0.2, 1.28, 1.1, 1.24); break;
      case 3: zero(this.balls, bi + 1); break;
      case 4:
        put(1, 0.12, 0.12, 0.95, 0.9, 0.97);
        put(2, 0.55, 0.1, 0.26, 0.75, 0.98);
        break;
      case 6:
        put(1, 0.2, 0.18, 1.05, 0.95, 1.02);
        put(2, -0.35, 0.5, 0.82, 0.85, 0.55);
        break;
      default: put(1, 0.24, 0.16, 1.02, 0.92, 1.02);
    }
  }

  private hide(i: number): void {
    for (let k = 0; k < LIMBS; k++) zero(this.limbs, i * LIMBS + k);
    for (let k = 0; k < BALLS; k++) zero(this.balls, i * BALLS + k);
    zero(this.torsos, i);
    this.heads[i]!.set(0, -50, 0);
  }

  dispose(): void {
    for (const m of [this.limbs, this.balls, this.torsos]) m.geometry.dispose();
    for (const m of [...this.mats, ...this.shadowMats]) m.dispose();
  }
}

const M = new THREE.Matrix4();
const M2 = new THREE.Matrix4();
const M3 = new THREE.Matrix4();
const E = new THREE.Euler();
const v3 = (): THREE.Vector3 => new THREE.Vector3();
const [RX, RY, RZ, TX, TY, TZ, HX, HY, HZ, P0, B0, H, K, A, T, D, D2, N1, N2] = [v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3(), v3()];

function basis(m: THREE.Matrix4, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): void {
  const e = m.elements;
  x.set(e[0]!, e[1]!, e[2]!);
  y.set(e[4]!, e[5]!, e[6]!);
  z.set(e[8]!, e[9]!, e[10]!);
}
function local(o: THREE.Vector3, base: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, a: number, b: number, c: number): void {
  o.set(base.x + x.x * a + y.x * b + z.x * c, base.y + x.y * a + y.y * b + z.y * c, base.z + x.z * a + y.z * b + z.z * c);
}
function dir(o: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, a: number, b: number, c: number): void {
  o.set(x.x * a + y.x * b + z.x * c, x.y * a + y.y * b + z.y * c, x.z * a + y.z * b + z.z * c).normalize();
}
function mat4(im: THREE.InstancedMesh, i: number, p: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, sx: number, sy: number, sz: number): void {
  const a = im.instanceMatrix.array;
  const o = i * 16;
  a[o] = x.x * sx;
  a[o + 1] = x.y * sx;
  a[o + 2] = x.z * sx;
  a[o + 3] = 0;
  a[o + 4] = y.x * sy;
  a[o + 5] = y.y * sy;
  a[o + 6] = y.z * sy;
  a[o + 7] = 0;
  a[o + 8] = z.x * sz;
  a[o + 9] = z.y * sz;
  a[o + 10] = z.z * sz;
  a[o + 11] = 0;
  a[o + 12] = p.x;
  a[o + 13] = p.y;
  a[o + 14] = p.z;
  a[o + 15] = 1;
}
/** Ruas dari titik p ke q dengan radius r. */
function bone(im: THREE.InstancedMesh, i: number, p: THREE.Vector3, q: THREE.Vector3, r: number): void {
  D.subVectors(q, p);
  const l = D.length() || 0.001;
  D.multiplyScalar(1 / l);
  N1.set(D.z, 0, -D.x);
  if (N1.lengthSq() < 1e-4) N1.set(1, 0, 0);
  N1.normalize();
  N2.crossVectors(N1, D);
  mat4(im, i, p, N1, D, N2, r, l, r);
}
/** Elipsoid memanjang searah d. */
function ell(im: THREE.InstancedMesh, i: number, p: THREE.Vector3, d: THREE.Vector3, sx: number, sy: number, sz: number): void {
  N1.set(d.z, 0, -d.x);
  if (N1.lengthSq() < 1e-4) N1.set(1, 0, 0);
  N1.normalize();
  N2.crossVectors(d, N1);
  mat4(im, i, p, N1, N2, d, sx, sy, sz);
}
function zero(im: THREE.InstancedMesh, i: number): void {
  const a = im.instanceMatrix.array;
  a.fill(0, i * 16, i * 16 + 16);
}
