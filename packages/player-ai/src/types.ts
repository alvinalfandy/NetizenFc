import type { BallState, Trajectory } from '@nfc/ball-physics';
import type { Attributes, FormationSlot, PlayStyle, Rng, SheetPlayer, Side, TeamSheet } from '@nfc/shared';

/** Tugas tanpa bola yang sedang dijalankan pemain. Dipakai AI, commentary, dan debug overlay. */
export type Job =
  | 'shape' // menjaga formasi
  | 'support' // menawarkan opsi umpan
  | 'run' // lari ke belakang garis bek
  | 'overlap'
  | 'underlap'
  | 'box' // menyerang kotak penalti
  | 'press'
  | 'cover'
  | 'mark'
  | 'recover'
  | 'chase' // mengejar bola lepas
  | 'receive' // menjemput umpan
  | 'carry' // menguasai bola
  | 'gk'
  | 'setpiece'
  | 'walk';

export interface StyleParams {
  /** Pergeseran garis bek dalam meter. */
  line: number;
  /** 0..1 intensitas pressing. */
  press: number;
  /** 0..1 kecenderungan main langsung ke depan. */
  direct: number;
  /** 0..1 keberanian mengambil risiko. */
  risk: number;
  width: number;
  /** Pengali jarak antarlini. */
  compact: number;
  /** Seberapa sering bek sayap dan gelandang ikut menyerang. */
  support: number;
}

/** Satu pemain di lapangan. Objek datar supaya cepat diakses di loop simulasi. */
export interface SimPlayer {
  readonly sheet: SheetPlayer;
  readonly id: string;
  side: Side;
  /** Indeks slot di lapangan 0..21 (tim tuan rumah 0..10). */
  idx: number;
  slot: FormationSlot;
  /** Atribut ternormalisasi 0..1, sudah memperhitungkan posisi dan moral. */
  a: Attributes;
  isGK: boolean;
  /** false bila diusir atau ditarik keluar tanpa pengganti. */
  active: boolean;

  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  speed: number;

  vmax: number;
  accel: number;
  decel: number;
  turn: number;
  /** Waktu reaksi dasar, detik. */
  react: number;

  /** 0..1 */
  stamina: number;

  tx: number;
  ty: number;
  /** Kecepatan yang diinginkan, m/s. */
  pace: number;
  /** Hadapkan badan ke bola walau bergerak ke arah lain. */
  watchBall: boolean;
  job: Job;
  jobSince: number;
  /** Waktu berpikir berikutnya, detik simulasi. */
  nextThink: number;
  /** Tidak bisa mengambil keputusan sampai waktu ini (menendang, jatuh, terkecoh). */
  busyUntil: number;
  /** Tidak bisa menyentuh bola sampai waktu ini. */
  noTouchUntil: number;
  tackleCooldown: number;

  runUntil: number;
  runX: number;
  runY: number;
  nextRunCheck: number;
  /** Peran dukungan di dekat pembawa bola: 0 tidak ada, 1 belakang, 2 dalam, 3 depan. */
  sup: 0 | 1 | 2 | 3;
  supX: number;
  supY: number;
  marking: SimPlayer | null;
  /** Hilang konsentrasi sampai waktu ini: penjaga terlambat mengikuti pergerakan lawan. */
  lapseUntil: number;
  nextLapse: number;
  /** Perkiraan waktu tercepat mencapai bola, detik. */
  tBall: number;
  /** Titik temu dengan bola menurut perkiraan pemain. */
  ix: number;
  iy: number;

  anim: number;
  animTick: number;

  yellow: number;
  sentOff: boolean;
  injured: boolean;
  /** Waktu mulai menguasai bola. */
  ctrlSince: number;
  /** Arah dribel saat ini. */
  dribX: number;
  dribY: number;
}

export interface SimTeam {
  side: Side;
  /** +1 bila menyerang ke +x. */
  dir: 1 | -1;
  sheet: TeamSheet;
  style: PlayStyle;
  params: StyleParams;
  slots: readonly FormationSlot[];
  players: SimPlayer[];
  /** -1 bertahan total .. +1 menyerang total. */
  mentality: number;
  /** Garis bek saat ini di ruang tim. */
  lineX: number;
  /** Garis penyerang di ruang tim. */
  frontX: number;
  /** Batas offside untuk penyerang tim ini, di ruang tim. */
  offsideX: number;
  presser: SimPlayer | null;
  second: SimPlayer | null;
  chaser: SimPlayer | null;
  /** Waktu terakhir penguasaan berpindah ke/dari tim ini. */
  wonAt: number;
  lostAt: number;
  subsUsed: number;
  nextBrain: number;
}

export interface World {
  tick: number;
  time: number;
  rng: Rng;
  ball: BallState;
  traj: Trajectory;
  players: SimPlayer[];
  teams: [SimTeam, SimTeam];
  owner: SimPlayer | null;
  /** Tim yang terakhir menguasai bola. */
  possSide: Side;
  lastTouch: SimPlayer | null;
  /** Penerima yang dituju pada umpan yang sedang berjalan. */
  receiver: SimPlayer | null;
  /** Waktu tendangan terakhir. */
  kickAt: number;
  kicker: SimPlayer | null;
  /** Menit pertandingan 0..90+. */
  minute: number;
  score: [number, number];
  /** 1 = tempo siaran padat, 0 = tempo pertandingan 90 menit penuh. */
  tempo: number;
}

export type PassKind = 'ground' | 'through' | 'loft' | 'cross' | 'clear' | 'throw';

/** Keputusan pemain saat menguasai bola. Dieksekusi oleh match engine, lengkap dengan galat manusiawi. */
export type BallAction =
  | { type: 'pass'; kind: PassKind; target: SimPlayer | null; x: number; y: number; ev: number; pSuccess: number; loftIdx: number; height: 0 | 1 | 2; arrive: number }
  | { type: 'shoot'; y: number; z: number; power: number; curl: number; ev: number; xg: number }
  | { type: 'dribble'; dx: number; dy: number; pace: number; ev: number; takeOn: SimPlayer | null }
  | { type: 'hold'; ev: number }
  | { type: 'clear'; x: number; y: number; ev: number };
