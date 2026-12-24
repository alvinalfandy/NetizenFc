/**
 * Codec biner untuk satu frame pertandingan (posisi 22 pemain, wasit, bola).
 * Dipakai oleh WebSocket dan ring buffer replay, jadi replay memutar data yang sama
 * persis dengan yang tadi disiarkan.
 */
export const FRAME_ENTITIES = 23;
const HEADER = 22;
const PER_ENTITY = 11;
export const FRAME_BYTES = HEADER + FRAME_ENTITIES * PER_ENTITY;

export interface EntityFrame {
  x: number;
  y: number;
  z: number;
  /** Arah hadap, radian. */
  facing: number;
  /** m/s. */
  speed: number;
  anim: number;
  /** Tick sejak animasi dimulai (maks 255). */
  animT: number;
  flags: number;
}

export interface FrameData {
  tick: number;
  /** Detik pertandingan (skala 90 menit), termasuk injury time. */
  clock: number;
  half: number;
  phase: number;
  ball: { x: number; y: number; z: number; spin: number };
  /** Indeks pemain (0..21) yang menguasai bola, -1 bila lepas. */
  owner: number;
  entities: EntityFrame[];
}

export function createFrame(): FrameData {
  return {
    tick: 0,
    clock: 0,
    half: 1,
    phase: 0,
    ball: { x: 0, y: 0, z: 0, spin: 0 },
    owner: -1,
    entities: Array.from({ length: FRAME_ENTITIES }, () => ({
      x: 0, y: 0, z: 0, facing: 0, speed: 0, anim: 0, animT: 0, flags: 0,
    })),
  };
}

const TAU = Math.PI * 2;
const i16 = (v: number): number => Math.max(-32768, Math.min(32767, Math.round(v)));
const u8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));

export function encodeFrame(f: FrameData, out: Uint8Array = new Uint8Array(FRAME_BYTES), offset = 0): Uint8Array {
  const dv = new DataView(out.buffer, out.byteOffset + offset, FRAME_BYTES);
  dv.setUint32(0, f.tick, true);
  dv.setFloat32(4, f.clock, true);
  dv.setUint8(8, f.half);
  dv.setUint8(9, f.phase);
  dv.setInt16(10, i16(f.ball.x * 100), true);
  dv.setInt16(12, i16(f.ball.y * 100), true);
  dv.setInt16(14, i16(f.ball.z * 100), true);
  dv.setInt16(16, i16(f.ball.spin * 100), true);
  dv.setInt8(18, f.owner);
  // 19..21 cadangan protokol
  let p = HEADER;
  for (let i = 0; i < FRAME_ENTITIES; i++) {
    const e = f.entities[i]!;
    dv.setInt16(p, i16(e.x * 100), true);
    dv.setInt16(p + 2, i16(e.y * 100), true);
    dv.setUint8(p + 4, u8(e.z * 100));
    let a = e.facing % TAU;
    if (a < 0) a += TAU;
    dv.setUint16(p + 5, Math.round((a / TAU) * 65535), true);
    dv.setUint8(p + 7, u8(e.speed * 20));
    dv.setUint8(p + 8, u8(e.anim));
    dv.setUint8(p + 9, u8(e.animT));
    dv.setUint8(p + 10, e.flags & 255);
    p += PER_ENTITY;
  }
  return out;
}

export function decodeFrame(buf: Uint8Array, out: FrameData = createFrame(), offset = 0): FrameData {
  const dv = new DataView(buf.buffer, buf.byteOffset + offset, FRAME_BYTES);
  out.tick = dv.getUint32(0, true);
  out.clock = dv.getFloat32(4, true);
  out.half = dv.getUint8(8);
  out.phase = dv.getUint8(9);
  out.ball.x = dv.getInt16(10, true) / 100;
  out.ball.y = dv.getInt16(12, true) / 100;
  out.ball.z = dv.getInt16(14, true) / 100;
  out.ball.spin = dv.getInt16(16, true) / 100;
  out.owner = dv.getInt8(18);
  let p = HEADER;
  for (let i = 0; i < FRAME_ENTITIES; i++) {
    const e = out.entities[i]!;
    e.x = dv.getInt16(p, true) / 100;
    e.y = dv.getInt16(p + 2, true) / 100;
    e.z = dv.getUint8(p + 4) / 100;
    e.facing = (dv.getUint16(p + 5, true) / 65535) * TAU;
    e.speed = dv.getUint8(p + 7) / 20;
    e.anim = dv.getUint8(p + 8);
    e.animT = dv.getUint8(p + 9);
    e.flags = dv.getUint8(p + 10);
    p += PER_ENTITY;
  }
  return out;
}

/** Fase pertandingan sebagaimana dikirim di frame. */
export const PhaseCode = {
  PreKickoff: 0,
  Play: 1,
  DeadBall: 2,
  Goal: 3,
  HalfTime: 4,
  FullTime: 5,
} as const;
export type PhaseCodeValue = (typeof PhaseCode)[keyof typeof PhaseCode];
