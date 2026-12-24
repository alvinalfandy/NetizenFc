/** Kode animasi yang dikirim engine ke renderer. Nilainya bagian dari protokol frame. */
export const Anim = {
  Move: 0,
  Kick: 1,
  Slide: 2,
  Header: 3,
  DiveLeft: 4,
  DiveRight: 5,
  Catch: 6,
  HoldBall: 7,
  ThrowIn: 8,
  Celebrate: 9,
  Fallen: 10,
  Control: 11,
  Dejected: 12,
  Poke: 13,
  Whistle: 14,
  Card: 15,
  Feint: 16,
  Point: 17,
} as const;
export type AnimCode = (typeof Anim)[keyof typeof Anim];

/** Bit penanda per pemain di frame. */
export const FrameFlag = {
  HasBall: 1,
  Receiver: 2,
  Yellow: 4,
  Off: 8,
  Sprint: 16,
  RedCard: 32,
} as const;
