/** Ukuran lapangan dalam meter. Titik (0,0) ada di tengah lapangan. x = panjang, y = lebar, z = tinggi. */
export const PITCH = {
  LENGTH: 105,
  WIDTH: 68,
  HALF_L: 52.5,
  HALF_W: 34,
  GOAL_HALF_W: 3.66,
  GOAL_H: 2.44,
  GOAL_DEPTH: 2.1,
  POST_R: 0.06,
  BOX_DEPTH: 16.5,
  BOX_HALF_W: 20.16,
  SIX_DEPTH: 5.5,
  SIX_HALF_W: 9.16,
  SPOT: 11,
  CIRCLE_R: 9.15,
  /** Batas area di luar garis yang masih boleh dimasuki pemain dan bola (papan iklan). */
  RUNOFF_X: 4.6,
  RUNOFF_Y: 3.8,
} as const;

export const BALL_R = 0.11;

/** Frekuensi simulasi tetap. Semua waktu di engine dihitung dalam tick. */
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

/** Jumlah entitas per frame: 22 pemain + 1 wasit. */
export const MAX_ON_PITCH = 22;
export const REFEREE_SLOT = 22;
