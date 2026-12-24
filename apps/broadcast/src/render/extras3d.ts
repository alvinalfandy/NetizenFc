import * as THREE from 'three';
import { BALL_R, FrameFlag } from '@nfc/shared';
import { Z_SCALE } from './actors3d.ts';
import { type ActorInfo, type EntityView, type FrameView, toWorldX, toWorldZ } from './view.ts';

const BALL_VIS = 0.27;

/** Bola: berputar sesuai arah gulir, dengan bayangan, cincin bantu saat melambung, dan jejak saat kencang. */
export class Ball3D {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  private readonly shadow: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly trail: THREE.Mesh;
  private readonly tpos: Float32Array;
  private readonly talpha: Float32Array;
  private readonly pts: THREE.Vector3[] = [];
  private static readonly TRAIL = 14;

  constructor() {
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vL; varying vec3 vN; void main() { vL = normalize(position); vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Pola panel orisinal: bercak segi pada dua belas arah ikosahedron.
      fragmentShader: `varying vec3 vL; varying vec3 vN;
        void main() {
          const float p = 1.618034; vec3 n = normalize(vL); float d = 0.0;
          vec3 a = abs(n);
          d = max(d, dot(a, normalize(vec3(0.0, 1.0, p)))); d = max(d, dot(a, normalize(vec3(1.0, p, 0.0)))); d = max(d, dot(a, normalize(vec3(p, 0.0, 1.0))));
          float k = smoothstep(0.925, 0.94, d);
          vec3 c = mix(vec3(0.99), vec3(0.05, 0.11, 0.24), k);
          float l = 0.7 + 0.42 * max(0.0, dot(vN, normalize(vec3(-0.4, 1.0, 0.5))));
          gl_FragColor = vec4(c * l, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(BALL_VIS, 2), mat);
    this.mesh.renderOrder = -2;
    const disc = (a: number, inner: number, color: string): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, 1, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 4;
      return m;
    };
    this.shadow = disc(0.42, 0, '#02060C');
    this.ring = disc(0.75, 0.82, '#FFFFFF');
    const n = Ball3D.TRAIL;
    this.tpos = new Float32Array(n * 2 * 3);
    this.talpha = new Float32Array(n * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(this.talpha, 1).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aA; varying float vA; void main() { vA = aA; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(0.75, 1.0, 0.88, vA); }',
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 7;
    this.group.add(this.shadow, this.ring, this.trail, this.mesh);
  }

  update(f: FrameView, dt: number, cam: THREE.Camera): void {
    const b = f.ball;
    const x = toWorldX(b.y);
    const z = toWorldZ(b.x);
    const y = BALL_VIS + Math.max(0, b.z - BALL_R) * Z_SCALE;
    this.mesh.position.set(x, y, z);
    const vx = toWorldX(b.vy);
    const vz = toWorldZ(b.vx);
    const sp = Math.sqrt(vx * vx + vz * vz);
    if (sp > 0.05) {
      AX.set(vz / sp, 0, -vx / sp);
      Q.setFromAxisAngle(AX, (sp * dt) / (BALL_VIS * 1.6));
      this.mesh.quaternion.premultiply(Q);
    }
    const h = y - BALL_VIS;
    this.shadow.position.set(x + h * 0.16, 0.03, z - h * 0.2);
    this.shadow.scale.setScalar(BALL_VIS * (1.05 + h * 0.05));
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.45 / (1 + h * 0.22);
    // Cincin di tanah membantu penonton membaca posisi bola yang sedang melambung.
    this.ring.visible = h > 1.3;
    if (this.ring.visible) {
      this.ring.position.set(x, 0.035, z);
      this.ring.scale.setScalar(0.55 + h * 0.06);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = Math.min(0.55, (h - 1.3) * 0.22);
    }
    this.updateTrail(sp, cam);
  }

  private updateTrail(speed: number, cam: THREE.Camera): void {
    const p = this.mesh.position;
    const last = this.pts[0];
    if (last && last.distanceTo(p) > 7) this.pts.length = 0;
    const v = this.pts.length >= Ball3D.TRAIL ? this.pts.pop()! : new THREE.Vector3();
    this.pts.unshift(v.copy(p));
    const k = Math.min(1, Math.max(0, (speed - 13) / 12));
    this.trail.visible = k > 0.01;
    if (!this.trail.visible) return;
    for (let i = 0; i < Ball3D.TRAIL; i++) {
      const a = this.pts[Math.min(i, this.pts.length - 1)]!;
      const b = this.pts[Math.min(i + 1, this.pts.length - 1)]!;
      DV.subVectors(a, b);
      if (DV.lengthSq() < 1e-6) DV.set(0, 0, 1);
      SV.subVectors(cam.position, a).cross(DV).normalize();
      const w = BALL_VIS * 0.85 * (1 - i / Ball3D.TRAIL);
      this.tpos.set([a.x + SV.x * w, a.y + SV.y * w, a.z + SV.z * w, a.x - SV.x * w, a.y - SV.y * w, a.z - SV.z * w], i * 6);
      this.talpha[i * 2] = this.talpha[i * 2 + 1] = k * 0.42 * (1 - i / Ball3D.TRAIL);
    }
    this.trail.geometry.getAttribute('position').needsUpdate = true;
    this.trail.geometry.getAttribute('aA').needsUpdate = true;
  }

  get position(): THREE.Vector3 {
    return this.mesh.position;
  }
}
const AX = new THREE.Vector3();
const Q = new THREE.Quaternion();
const DV = new THREE.Vector3();
const SV = new THREE.Vector3();

const MARKS = 24;

/** Penanda di tanah: cincin pembawa bola, penerima umpan, dan pemain penonton. Satu panggilan gambar. */
export class Marks3D {
  readonly mesh: THREE.InstancedMesh;
  private readonly color = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4);
  private readonly style = new THREE.InstancedBufferAttribute(new Float32Array(MARKS), 1);

  constructor(private readonly blobShadows: boolean) {
    const g = new THREE.PlaneGeometry(2, 2);
    g.rotateX(-Math.PI / 2);
    g.setAttribute('aC', this.color);
    g.setAttribute('aS', this.style);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 aC; attribute float aS; varying vec4 vC; varying float vS; varying vec2 vU; void main() { vC = aC; vS = aS; vU = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec4 vC; varying float vS; varying vec2 vU;
        void main() {
          float r = length(vU); float w = fwidth(r) * 1.2; float a;
          if (vS < 0.5) a = 1.0 - smoothstep(0.35, 1.0, r);
          else {
            a = smoothstep(0.72 - w, 0.72, r) * (1.0 - smoothstep(0.96 - w, 0.96, r));
            // Cincin penerima umpan dibuat putus-putus agar beda dari pembawa bola.
            if (vS > 1.5) a *= step(0.0, sin(atan(vU.y, vU.x) * 8.0));
            else a = max(a, 0.22 * (1.0 - smoothstep(0.7, 0.96, r)));
          }
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC.rgb, vC.a * a);
        }`,
    }), MARKS * 2);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.count = 0;
  }

  update(ents: readonly EntityView[], actors: readonly (ActorInfo | null)[], owner: number, colors: readonly THREE.Color[], live: boolean): void {
    let n = 0;
    const put = (e: EntityView, r: number, c: THREE.Color, a: number, style: number): void => {
      if (n >= MARKS) return;
      MM.makeScale(r, 1, r);
      MM.setPosition(toWorldX(e.y), 0.028, toWorldZ(e.x));
      this.mesh.setMatrixAt(n, MM);
      this.color.setXYZW(n, c.r, c.g, c.b, a);
      this.style.setX(n, style);
      n++;
    };
    if (this.blobShadows) for (let i = 0; i < 23; i++) if (actors[i] && !(ents[i]!.flags & FrameFlag.Off)) put(ents[i]!, 1.05, BLACK, 0.42, 0);
    if (live) {
      for (let i = 0; i < 22; i++) {
        const e = ents[i]!;
        const a = actors[i];
        if (!a || e.flags & FrameFlag.Off) continue;
        if (i === owner) put(e, 1.28, a.isViewer ? GOLD : colors[a.side === 1 ? 1 : 0]!, 0.95, 1);
        else if (e.flags & FrameFlag.Receiver) put(e, 1.1, WHITE, 0.55, 2);
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.color.needsUpdate = true;
    this.style.needsUpdate = true;
  }
}
const MM = new THREE.Matrix4();
const BLACK = new THREE.Color('#02060C');
const GOLD = new THREE.Color('#F5C542');
const WHITE = new THREE.Color('#FFFFFF');

export const CELL_W = 512;
export const CELL_H = 80;
const ROWS = 24;

/**
 * Label nama: satu atlas tekstur untuk semua pemain, digambar sebagai panel berukuran piksel tetap.
 * Hanya pemain yang relevan ditampilkan supaya tidak ada 22 nama bertumpuk.
 */
export class Labels3D {
  readonly mesh: THREE.InstancedMesh;
  readonly canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  readonly aPos = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * 3), 3);
  /** Baris atlas, lebar piksel, dan transparansi tiap label yang tampil. */
  readonly aRow = new THREE.InstancedBufferAttribute(new Float32Array(ROWS * 3), 3);
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly widths = new Float32Array(ROWS);
  private readonly fade = new Float32Array(ROWS);
  private readonly names: string[] = new Array<string>(ROWS).fill('');

  constructor() {
    this.canvas.width = CELL_W * 2;
    this.canvas.height = (CELL_H * ROWS) / 2;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this.uniforms = { uTex: { value: this.tex }, uView: { value: new THREE.Vector2(1080, 1920) }, uScale: { value: 1 } };
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('aPos', this.aPos);
    g.setAttribute('aRow', this.aRow);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, uniforms: this.uniforms,
      vertexShader: `attribute vec3 aPos; attribute vec3 aRow; uniform vec2 uView; uniform float uScale; varying vec2 vU; varying float vA;
        void main() {
          vec4 c = projectionMatrix * viewMatrix * vec4(aPos, 1.0);
          vec2 size = vec2(aRow.y, ${CELL_H.toFixed(1)}) * uScale * 0.5;
          c.xy += (position.xy * size + vec2(0.0, size.y * 0.62)) * 2.0 / uView * c.w;
          gl_Position = c;
          float col = mod(aRow.x, 2.0); float row = floor(aRow.x / 2.0);
          vU = vec2((col * ${CELL_W.toFixed(1)} + (${CELL_W.toFixed(1)} - aRow.y) * 0.5 + uv.x * aRow.y) / ${(CELL_W * 2).toFixed(1)}, 1.0 - (row + 1.0 - uv.y) / ${(ROWS / 2).toFixed(1)});
          vA = aRow.z;
        }`,
      fragmentShader: 'uniform sampler2D uTex; varying vec2 vU; varying float vA; void main() { vec4 t = texture2D(uTex, vU); gl_FragColor = vec4(t.rgb, t.a * vA); }',
    }), ROWS);
    (this.mesh.material as THREE.ShaderMaterial).premultipliedAlpha = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.count = 0;
  }

  set(i: number, a: ActorInfo): void {
    const g = this.canvas.getContext('2d')!;
    const x = (i % 2) * CELL_W;
    const y = Math.floor(i / 2) * CELL_H;
    g.clearRect(x, y, CELL_W, CELL_H);
    const text = a.isViewer ? a.name.toUpperCase() : a.name;
    this.names[i] = text;
    g.font = `${a.isViewer ? 900 : 750} ${a.isViewer ? 46 : 42}px "Sofia Sans Semi Condensed Variable", "Arial Narrow", sans-serif`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const tw = Math.min(CELL_W - 70, g.measureText(text).width);
    const w = tw + (a.isViewer ? 44 : 34);
    const cx = x + CELL_W / 2;
    const h = 56;
    const top = y + 6;
    if (a.isViewer) {
      // Label penonton berbentuk gelembung komentar: tanda khas bahwa ia datang dari kolom komentar.
      g.fillStyle = '#1DF27A';
      round(g, cx - w / 2, top, w, h, 12);
      g.fill();
      g.beginPath();
      g.moveTo(cx - 12, top + h - 1);
      g.lineTo(cx + 12, top + h - 1);
      g.lineTo(cx - 6, top + h + 14);
      g.fill();
      g.fillStyle = '#07101F';
    } else {
      g.fillStyle = 'rgba(7,16,31,0.8)';
      round(g, cx - w / 2, top + 4, w, h - 8, 8);
      g.fill();
      g.fillStyle = '#F4F8FF';
    }
    g.fillText(text, cx, top + h / 2 + 2, tw);
    this.widths[i] = w + 4;
    this.tex.needsUpdate = true;
  }

  resize(w: number, h: number, scale: number): void {
    this.uniforms.uView!.value.set(w, h);
    this.uniforms.uScale!.value = scale;
  }

  update(ents: readonly EntityView[], heads: readonly THREE.Vector3[], actors: readonly (ActorInfo | null)[], owner: number, all: boolean, dt: number, show: boolean, ball: { x: number; y: number }): void {
    let n = 0;
    let viewers = 0;
    for (let i = 0; i < 22; i++) if (actors[i]?.isViewer) viewers++;
    // Makin banyak pemain penonton, makin dekat jarak ke bola yang diberi label, supaya layar tidak penuh nama.
    const reach = viewers <= 6 ? 200 : viewers <= 11 ? 26 : 17;
    for (let i = 0; i < 22; i++) {
      const a = actors[i];
      const e = ents[i]!;
      const want = show && a && !(e.flags & FrameFlag.Off) && (all || i === owner || (a.isViewer && Math.hypot(e.x - ball.x, e.y - ball.y) < reach) || (e.flags & FrameFlag.Receiver) !== 0);
      this.fade[i] = Math.max(0, Math.min(1, this.fade[i]! + (want ? dt * 7 : -dt * 3.5)));
      if (this.fade[i]! <= 0.02 || !a) continue;
      const h = heads[i]!;
      this.aPos.setXYZ(n, h.x, h.y + 0.42, h.z);
      // Penonton yang jauh dari bola tampil lebih redup daripada pembawa bola.
      const dim = i === owner || e.flags & FrameFlag.Receiver ? 1 : all ? 0.85 : 0.92;
      this.aRow.setXYZ(n, i, this.widths[i]!, this.fade[i]! * dim);
      n++;
    }
    this.mesh.count = n;
    this.aPos.needsUpdate = true;
    this.aRow.needsUpdate = true;
  }
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

const CONFETTI = 420;

/** Konfeti: gerak dihitung di vertex shader, CPU hanya mengirim waktu. */
export class Confetti3D {
  readonly mesh: THREE.InstancedMesh;
  private readonly u: Record<string, THREE.IUniform>;
  private until = -1;

  constructor() {
    const g = new THREE.PlaneGeometry(0.34, 0.2);
    const seed = new Float32Array(CONFETTI * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    this.u = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uA: { value: new THREE.Color('#1DF27A') }, uB: { value: new THREE.Color('#FFFFFF') }, uPow: { value: 1 } };
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 aSeed; uniform float uT; uniform vec3 uC; uniform float uPow; varying vec3 vC; uniform vec3 uA; uniform vec3 uB;
        void main() {
          float t = max(0.0, uT - aSeed.w * 0.5); float side = aSeed.x < 0.5 ? -1.0 : 1.0;
          vec3 v = vec3(-side * (3.0 + aSeed.y * 9.0), 15.0 + aSeed.z * 9.0, (aSeed.y - 0.5) * 16.0) * (0.75 + 0.25 * uPow);
          float d = 1.0 - exp(-t * 1.25);
          vec3 p = uC + vec3(side * 20.0, 0.0, (aSeed.z - 0.5) * 16.0) + v * d * 1.1 + vec3(sin(t * 3.0 + aSeed.y * 20.0) * 0.8, -1.9 * t * t * (0.55 + aSeed.x * 0.3), 0.0);
          float a = t * (6.0 + aSeed.x * 9.0) + aSeed.y * 6.28; float b = t * (4.0 + aSeed.z * 7.0);
          vec3 q = position; q = vec3(q.x * cos(a), q.y * cos(b), q.x * sin(a) + q.y * sin(b));
          p.y = max(p.y, 0.06);
          vC = aSeed.z < 0.42 ? uA : aSeed.z < 0.7 ? uB : aSeed.z < 0.85 ? vec3(0.96, 0.77, 0.26) : vec3(0.95);
          vC *= 0.72 + 0.4 * abs(cos(a));
          gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }',
    }), CONFETTI);
    const id = new THREE.Matrix4();
    for (let i = 0; i < CONFETTI; i++) this.mesh.setMatrixAt(i, id);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 12;
  }

  fire(center: THREE.Vector3, a: string, b: string, power: number, time: number, max: number): void {
    this.u.uC!.value.copy(center);
    this.u.uA!.value.set(a);
    this.u.uB!.value.set(b);
    this.u.uPow!.value = power;
    this.u.uT!.value = 0;
    this.until = time + 6;
    this.mesh.count = Math.min(max, Math.round(CONFETTI * Math.min(1, 0.7 * power)));
    this.mesh.visible = true;
  }

  update(time: number, dt: number): void {
    if (!this.mesh.visible) return;
    this.u.uT!.value += dt;
    if (time > this.until) this.mesh.visible = false;
  }
}

/** Hujan: garis tipis di ruang layar kamera, hanya pada suasana hujan. */
export class Rain3D {
  readonly mesh: THREE.InstancedMesh;
  private readonly u = { uT: { value: 0 }, uC: { value: new THREE.Vector3() } };

  constructor(count: number) {
    const g = new THREE.PlaneGeometry(0.04, 1.05);
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: 'attribute vec3 aSeed; uniform float uT; uniform vec3 uC; void main() { vec3 p = uC + vec3((aSeed.x - 0.5) * 46.0, 26.0 - fract(aSeed.y + uT * (1.1 + aSeed.z * 0.4)) * 27.0, (aSeed.z - 0.5) * 60.0); vec4 v = viewMatrix * vec4(p, 1.0); v.xyz += position * step(18.0, -v.z); v.x += position.y * 0.14; gl_Position = projectionMatrix * v; }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.78, 0.86, 1.0, 0.3); }',
    }), count);
    const id = new THREE.Matrix4();
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, id);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    this.mesh.visible = false;
  }

  update(dt: number, c: THREE.Vector3): void {
    if (!this.mesh.visible) return;
    this.u.uT.value += dt;
    this.u.uC.value.set(c.x, 0, c.z);
  }
}
