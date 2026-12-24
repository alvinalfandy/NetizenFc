import { Anim, clamp, clamp01, lerp, smoothstep } from '@nfc/shared';

/**
 * Pose tubuh prosedural. Sudut dalam radian, ruang lokal: Y ke atas, +Z arah hadap,
 * +X sisi kiri pemain. Positif pada pinggul/bahu berarti mengayun ke depan.
 */
export interface Pose {
  /** Naik turun badan dan rotasi seluruh tubuh. */
  lift: number;
  pitch: number;
  roll: number;
  yaw: number;
  /** Condong batang tubuh relatif terhadap pinggul. */
  lean: number;
  sway: number;
  twist: number;
  hipL: number;
  hipR: number;
  spreadL: number;
  spreadR: number;
  kneeL: number;
  kneeR: number;
  shL: number;
  shR: number;
  /** Bukaan lengan ke samping. */
  outL: number;
  outR: number;
  elL: number;
  elR: number;
  nod: number;
}

export function newPose(): Pose {
  return { lift: 0, pitch: 0, roll: 0, yaw: 0, lean: 0, sway: 0, twist: 0, hipL: 0, hipR: 0, spreadL: 0.05, spreadR: 0.05, kneeL: 0, kneeR: 0, shL: 0, shR: 0, outL: 0.14, outR: 0.14, elL: 0.3, elR: 0.3, nod: 0 };
}

const KEYS = Object.keys(newPose()) as (keyof Pose)[];

function mix(p: Pose, q: Pose, t: number): void {
  for (const k of KEYS) p[k] += (q[k] - p[k]) * t;
}

const act = newPose();
const base = newPose();

function reset(p: Pose): Pose {
  p.lift = p.pitch = p.roll = p.yaw = p.lean = p.sway = p.twist = p.hipL = p.hipR = p.kneeL = p.kneeR = p.shL = p.shR = p.nod = 0;
  p.spreadL = p.spreadR = 0.05;
  p.outL = p.outR = 0.14;
  p.elL = p.elR = 0.3;
  return p;
}

/** Panjang satu siklus lari (dua langkah), meter, disesuaikan dengan skala figur. */
export function strideLength(speed: number): number {
  return lerp(1.9, 5.4, clamp01((speed - 1) / 8));
}

/** Jalan, jogging, sprint: satu rumus dengan amplitudo mengikuti kecepatan. */
export function locomotion(p: Pose, phase: number, speed: number, accel: number, idle: number): Pose {
  reset(p);
  const m = smoothstep(0.35, 1.4, speed);
  const s = clamp01((speed - 1) / 7.6);
  const amp = lerp(0.42, 1.02, s) * m;
  const flex = lerp(0.75, 2.05, s) * m;
  const a = Math.sin(phase);
  const c = Math.cos(phase);
  p.hipL = a * amp + s * 0.16 * m;
  p.hipR = -a * amp + s * 0.16 * m;
  // Lutut menekuk saat tungkai diayun ke depan, hampir lurus saat menapak.
  p.kneeL = flex * Math.pow(Math.max(0, c), 1.2) + 0.14 + 0.1 * s;
  p.kneeR = flex * Math.pow(Math.max(0, -c), 1.2) + 0.14 + 0.1 * s;
  const arm = lerp(0.35, 1.05, s) * m;
  p.shL = -a * arm;
  p.shR = a * arm;
  p.elL = lerp(0.35, 1.55, s) * m + 0.22;
  p.elR = p.elL;
  p.outL = p.outR = lerp(0.16, 0.24, s);
  p.lift = Math.abs(c) * lerp(0.015, 0.075, s) * m - 0.02 * s;
  p.lean = lerp(0.02, 0.24, s) * m + clamp(accel * 0.02, -0.16, 0.2);
  p.twist = a * 0.16 * m;
  p.sway = c * 0.03 * m;
  // Diam: bernapas dan siap bergerak.
  const i = 1 - m;
  p.kneeL += i * 0.12;
  p.kneeR += i * 0.12;
  p.hipL += i * 0.07;
  p.hipR += i * 0.07;
  p.lean += i * (0.07 + Math.sin(idle * 2.1) * 0.015);
  p.shL += i * Math.sin(idle * 1.7) * 0.05;
  p.shR -= i * Math.sin(idle * 1.7) * 0.05;
  return p;
}

const window = (t: number, a: number, b: number, c: number, d: number): number => smoothstep(a, b, t) * (1 - smoothstep(c, d, t));

/** Terapkan animasi aksi di atas gerak dasar. Mengembalikan pose akhir. */
export function applyAction(p: Pose, anim: number, t: number, variant: number, rightFoot: boolean): Pose {
  const q = act;
  Object.assign(q, p);
  switch (anim) {
    case Anim.Kick: {
      // 0-0,13 dtk ayun ke belakang, 0,13-0,2 kontak, sesudahnya ayunan lanjutan.
      const back = window(t, 0, 0.08, 0.1, 0.17);
      const thru = window(t, 0.1, 0.19, 0.3, 0.5);
      const hip = -0.95 * back + 1.25 * thru;
      const knee = 1.55 * back + 0.12 * thru;
      const w = Math.max(back, thru);
      if (rightFoot) {
        q.hipR = lerp(q.hipR, hip, w);
        q.kneeR = lerp(q.kneeR, knee, w);
        q.hipL = lerp(q.hipL, 0.08, w);
        q.kneeL = lerp(q.kneeL, 0.28, w);
        q.shL = lerp(q.shL, 1.1 * thru - 0.6 * back, w);
        q.outL = lerp(q.outL, 0.95, w);
        q.shR = lerp(q.shR, -0.75 * thru, w);
        q.outR = lerp(q.outR, 0.6, w);
      } else {
        q.hipL = lerp(q.hipL, hip, w);
        q.kneeL = lerp(q.kneeL, knee, w);
        q.hipR = lerp(q.hipR, 0.08, w);
        q.kneeR = lerp(q.kneeR, 0.28, w);
        q.shR = lerp(q.shR, 1.1 * thru - 0.6 * back, w);
        q.outR = lerp(q.outR, 0.95, w);
        q.shL = lerp(q.shL, -0.75 * thru, w);
        q.outL = lerp(q.outL, 0.6, w);
      }
      q.lean = lerp(q.lean, -0.16 * thru + 0.12 * back, w);
      q.elL = lerp(q.elL, 0.5, w);
      q.elR = lerp(q.elR, 0.5, w);
      return assign(p, q);
    }
    case Anim.Control: {
      const w = window(t, 0, 0.08, 0.16, 0.32);
      q.hipR = lerp(q.hipR, 0.55, w);
      q.kneeR = lerp(q.kneeR, 0.75, w);
      q.outL = lerp(q.outL, 0.7, w);
      q.outR = lerp(q.outR, 0.7, w);
      return assign(p, q);
    }
    case Anim.Poke: {
      const w = window(t, 0, 0.09, 0.2, 0.42);
      q.hipR = lerp(q.hipR, 1.05, w);
      q.kneeR = lerp(q.kneeR, 0.1, w);
      q.kneeL = lerp(q.kneeL, 0.75, w);
      q.lift -= 0.12 * w;
      q.lean = lerp(q.lean, 0.18, w);
      q.outL = lerp(q.outL, 0.85, w);
      q.outR = lerp(q.outR, 0.85, w);
      return assign(p, q);
    }
    case Anim.Feint: {
      const w = window(t, 0, 0.08, 0.3, 0.5);
      const s = Math.sin(t * 17);
      q.roll += s * 0.22 * w;
      q.sway += -s * 0.18 * w;
      q.twist += s * 0.3 * w;
      q.outL = lerp(q.outL, 0.65, w);
      q.outR = lerp(q.outR, 0.65, w);
      return assign(p, q);
    }
    case Anim.Slide: {
      const w = window(t, 0, 0.12, 0.72, 0.98);
      const b = reset(base);
      b.pitch = -0.98;
      b.lift = -0.62;
      b.hipR = 0.92;
      b.kneeR = 0.08;
      b.hipL = 1.25;
      b.kneeL = 1.7;
      b.spreadL = 0.3;
      b.lean = 0.62;
      b.shL = -0.9;
      b.shR = -0.5;
      b.outL = 0.8;
      b.outR = 0.95;
      b.elL = 0.4;
      b.elR = 0.4;
      mix(q, b, w);
      return assign(p, q);
    }
    case Anim.Header: {
      const w = window(t, 0, 0.08, 0.35, 0.6);
      const snap = window(t, 0.06, 0.15, 0.22, 0.4);
      q.hipL = lerp(q.hipL, -0.35, w);
      q.hipR = lerp(q.hipR, -0.2, w);
      q.kneeL = lerp(q.kneeL, 1.0, w);
      q.kneeR = lerp(q.kneeR, 0.75, w);
      q.lean = lerp(q.lean, -0.3 + 0.75 * snap, w);
      q.nod = lerp(q.nod, 0.45 * snap, w);
      q.shL = lerp(q.shL, 0.55, w);
      q.shR = lerp(q.shR, 0.55, w);
      q.outL = lerp(q.outL, 1.0, w);
      q.outR = lerp(q.outR, 1.0, w);
      q.elL = lerp(q.elL, 1.1, w);
      q.elR = lerp(q.elR, 1.1, w);
      return assign(p, q);
    }
    case Anim.DiveLeft:
    case Anim.DiveRight: {
      const left = anim === Anim.DiveLeft;
      const w = window(t, 0, 0.14, 0.95, 1.25);
      const b = reset(base);
      b.roll = left ? -1.32 : 1.32;
      b.lift = -0.5 * smoothstep(0.28, 0.55, t) - 0.12;
      b.shL = 2.75;
      b.shR = 2.75;
      b.outL = left ? 0.12 : 0.3;
      b.outR = left ? 0.3 : 0.12;
      b.elL = 0.06;
      b.elR = 0.06;
      b.hipL = left ? 0.15 : 0.7;
      b.hipR = left ? 0.7 : 0.15;
      b.kneeL = left ? 0.2 : 1.1;
      b.kneeR = left ? 1.1 : 0.2;
      mix(q, b, w);
      return assign(p, q);
    }
    case Anim.Catch: {
      const w = window(t, 0, 0.1, 0.38, 0.62);
      q.shL = lerp(q.shL, 1.75, w);
      q.shR = lerp(q.shR, 1.75, w);
      q.outL = lerp(q.outL, 0.02, w);
      q.outR = lerp(q.outR, 0.02, w);
      q.elL = lerp(q.elL, 0.35, w);
      q.elR = lerp(q.elR, 0.35, w);
      q.kneeL += 0.2 * w;
      q.kneeR += 0.2 * w;
      return assign(p, q);
    }
    case Anim.HoldBall: {
      q.shL = 0.95;
      q.shR = 0.95;
      q.outL = -0.08;
      q.outR = -0.08;
      q.elL = 1.25;
      q.elR = 1.25;
      return assign(p, q);
    }
    case Anim.ThrowIn: {
      const w = window(t, 0, 0.08, 0.5, 0.8);
      const go = smoothstep(0.24, 0.4, t);
      q.shL = lerp(q.shL, lerp(3.3, 1.7, go), w);
      q.shR = lerp(q.shR, lerp(3.3, 1.7, go), w);
      q.outL = lerp(q.outL, 0.05, w);
      q.outR = lerp(q.outR, 0.05, w);
      q.elL = lerp(q.elL, lerp(1.1, 0.15, go), w);
      q.elR = lerp(q.elR, lerp(1.1, 0.15, go), w);
      q.lean = lerp(q.lean, lerp(-0.22, 0.28, go), w);
      return assign(p, q);
    }
    case Anim.Celebrate: {
      const w = smoothstep(0, 0.25, t);
      const b = reset(base);
      const beat = Math.sin(t * 9 + variant);
      switch (variant % 4) {
        case 0: // melompat dengan kepalan di udara
          b.lift = Math.abs(beat) * 0.34;
          b.shL = 2.85;
          b.shR = 2.85;
          b.outL = b.outR = 0.38;
          b.elL = b.elR = 0.35 + 0.3 * Math.abs(beat);
          b.kneeL = b.kneeR = 0.7 * Math.abs(beat);
          break;
        case 1: // lengan terbentang seperti pesawat
          b.outL = 1.5 + beat * 0.12;
          b.outR = 1.5 - beat * 0.12;
          b.elL = b.elR = 0.05;
          b.roll = beat * 0.16;
          b.lean = 0.12;
          b.hipL = beat * 0.4;
          b.hipR = -beat * 0.4;
          b.kneeL = b.kneeR = 0.35;
          break;
        case 2: // meluncur berlutut
          b.lift = -0.52;
          b.kneeL = b.kneeR = 2.05;
          b.hipL = b.hipR = -0.15;
          b.lean = -0.32;
          b.outL = b.outR = 1.15;
          b.shL = b.shR = 0.5;
          b.elL = b.elR = 0.5;
          break;
        default: // pukul udara
          b.shR = 1.9 + beat * 0.7;
          b.elR = 1.5 - beat * 0.5;
          b.outR = 0.2;
          b.shL = -0.3;
          b.elL = 1.6;
          b.lift = Math.abs(beat) * 0.12;
          b.kneeL = 0.4;
          b.hipL = 0.35;
      }
      mix(q, b, w);
      return assign(p, q);
    }
    case Anim.Fallen: {
      const w = smoothstep(0, 0.28, t);
      const b = reset(base);
      b.pitch = 1.42;
      b.lift = -0.78;
      b.hipL = 0.25;
      b.kneeL = 0.9 + Math.sin(t * 3) * 0.2;
      b.shL = 2.1;
      b.shR = 1.2;
      b.outL = 0.5;
      b.elL = 0.8;
      mix(q, b, w);
      return assign(p, q);
    }
    case Anim.Dejected: {
      const w = smoothstep(0.1, 0.6, t);
      if (variant % 2 === 0) {
        q.shL = lerp(q.shL, 2.35, w);
        q.shR = lerp(q.shR, 2.35, w);
        q.outL = lerp(q.outL, 0.55, w);
        q.outR = lerp(q.outR, 0.55, w);
        q.elL = lerp(q.elL, 2.2, w);
        q.elR = lerp(q.elR, 2.2, w);
      } else {
        q.lean = lerp(q.lean, 0.62, w);
        q.shL = lerp(q.shL, 0.85, w);
        q.shR = lerp(q.shR, 0.85, w);
        q.elL = lerp(q.elL, 0.35, w);
        q.elR = lerp(q.elR, 0.35, w);
        q.kneeL += 0.3 * w;
        q.kneeR += 0.3 * w;
        q.lift -= 0.05 * w;
      }
      q.nod = lerp(q.nod, 0.55, w);
      return assign(p, q);
    }
    case Anim.Whistle: {
      const w = window(t, 0, 0.12, 0.9, 1.2);
      q.shR = lerp(q.shR, 1.7, w);
      q.elR = lerp(q.elR, 2.2, w);
      return assign(p, q);
    }
    case Anim.Card: {
      const w = window(t, 0, 0.2, 1.3, 1.6);
      q.shR = lerp(q.shR, 3.0, w);
      q.elR = lerp(q.elR, 0.05, w);
      q.outR = lerp(q.outR, 0.1, w);
      return assign(p, q);
    }
    case Anim.Point: {
      const w = window(t, 0, 0.2, 1.3, 1.6);
      q.shR = lerp(q.shR, 1.55, w);
      q.elR = lerp(q.elR, 0.05, w);
      return assign(p, q);
    }
    default:
      return p;
  }
}

function assign(p: Pose, q: Pose): Pose {
  for (const k of KEYS) p[k] = q[k];
  return p;
}
