import type { Atmosphere, KitColors, PlayerLook } from '@nfc/shared';

/** Satu entitas siap gambar: hasil interpolasi dua frame server. Koordinat simulasi (meter). */
export interface EntityView {
  x: number;
  y: number;
  z: number;
  facing: number;
  speed: number;
  anim: number;
  /** Detik sejak animasi dimulai. */
  animTime: number;
  flags: number;
}

export interface FrameView {
  tick: number;
  phase: number;
  half: number;
  clock: number;
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
  owner: number;
  entities: EntityView[];
}

export interface ActorInfo {
  name: string;
  number: number;
  isViewer: boolean;
  isGK: boolean;
  side: 0 | 1 | 2;
  kit: KitColors;
  look: PlayerLook;
  /** Skala tubuh dari tinggi badan. */
  height: number;
}

export interface MatchSetup {
  id: string;
  actors: ActorInfo[];
  colors: [string, string];
  kits: [KitColors, KitColors];
  atmosphere: Atmosphere;
}

/** `parade` menyusuri barisan pemain sebelum laga; `focusSide` memilih barisan tim. */
export type CameraMode = 'live' | 'replay' | 'orbit' | 'tactical' | 'goal' | 'parade';

export interface ViewOptions {
  landscape: boolean;
  /** Bagian layar yang bebas grafis, 0..1 dari tinggi (atas, bawah). */
  clearTop: number;
  clearBottom: number;
  allNames: boolean;
  /** Pemain yang diikuti kamera selebrasi, -1 bila tidak ada. */
  focus: number;
}

export interface RendererStats {
  drawCalls: number;
  triangles: number;
  renderer: string;
}

/** Kontrak renderer. Implementasi: Three.js (WebGL) dan Canvas 2D. Keduanya hanya membaca FrameView. */
export interface MatchRenderer {
  readonly kind: 'webgl' | 'canvas';
  setMatch(m: MatchSetup): void;
  setActor(idx: number, a: ActorInfo): void;
  /** Tulisan khusus di papan LED tepi lapangan. */
  setBoards(custom: readonly string[]): void;
  resize(w: number, h: number, dpr: number): void;
  setCamera(mode: CameraMode, focusSide?: 0 | 1): void;
  render(f: FrameView, dt: number, o: ViewOptions): void;
  burst(kind: 'confetti' | 'flash' | 'net' | 'roar', side: 0 | 1 | null, power: number): void;
  stats(): RendererStats;
  /** Tunggu sampai gambar benar-benar selesai dihitung GPU/CPU. Hanya untuk benchmark. */
  sync(): void;
  dispose(): void;
}

/** Palet penampilan pemain. */
export const SKIN = ['#F3D2B3', '#E3B48C', '#C98F63', '#A9713F', '#7E4E2B', '#5B3620'] as const;
export const HAIR = ['#17110D', '#3A2416', '#6B4423', '#C9A25A', '#B8B8B8'] as const;
export const BOOTS = ['#F8FAFC', '#1DF27A', '#F97316', '#111827', '#F43F5E', '#FACC15'] as const;

export const REFEREE_KIT: KitColors = { shirt: '#111827', shirt2: '#FACC15', pattern: 'sleeves', shorts: '#0B0F19', socks: '#0B0F19', number: '#FACC15' };

/** Titik dunia Three.js dari koordinat simulasi: +x simulasi menjauh dari kamera (ke atas layar). */
export const toWorldX = (y: number): number => -y;
export const toWorldZ = (x: number): number => -x;
