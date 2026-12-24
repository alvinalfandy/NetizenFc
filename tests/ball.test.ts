import { describe, expect, it } from 'vitest';
import { createBall, groundLaunchSpeed, integrate, solveLoft, speedOf, stepBall } from '@nfc/ball-physics';
import { BALL_R, PITCH } from '@nfc/shared';

const SUB = 1 / 120;
const L = PITCH.HALF_L;

function run(b: ReturnType<typeof createBall>, sec: number): { goal: number; post: string | null; maxZ: number } {
  let goal = 0;
  let post: string | null = null;
  let maxZ = 0;
  for (let i = 0; i < sec / SUB; i++) {
    const h = stepBall(b, SUB);
    if (h.goal) goal = h.goal;
    if (h.post) post = h.post;
    maxZ = Math.max(maxZ, b.z);
  }
  return { goal, post, maxZ };
}

describe('fisika bola', () => {
  it('gesekan menghentikan bola yang bergulir', () => {
    const b = createBall();
    b.vx = 12;
    run(b, 20);
    expect(speedOf(b)).toBeLessThan(0.05);
    expect(b.x).toBeGreaterThan(10);
    expect(b.x).toBeLessThan(L);
  });

  it('bola melambung memantul makin rendah lalu diam', () => {
    const b = createBall();
    b.z = 6;
    const peaks: number[] = [];
    let up = false;
    for (let i = 0; i < 8 / SUB; i++) {
      const before = b.vz;
      integrate(b, SUB);
      if (before > 0 && b.vz <= 0 && b.z > 0.2) peaks.push(b.z);
      up ||= b.vz > 0;
    }
    expect(up).toBe(true);
    expect(peaks.length).toBeGreaterThan(1);
    for (let i = 1; i < peaks.length; i++) expect(peaks[i]!).toBeLessThan(peaks[i - 1]!);
    expect(b.z).toBeCloseTo(BALL_R, 1);
  });

  it('umpan darat sampai di jarak tujuan dengan kecepatan yang diminta', () => {
    for (const d of [8, 18, 32]) {
      const b = createBall();
      b.x = -30;
      b.vx = groundLaunchSpeed(d, 4);
      while (b.x < -30 + d && speedOf(b) > 0.3) integrate(b, SUB);
      expect(b.x).toBeGreaterThanOrEqual(-30 + d);
      expect(speedOf(b)).toBeGreaterThan(3);
      expect(speedOf(b)).toBeLessThan(5.2);
    }
  });

  it('umpan lambung mendarat di dekat jarak yang dihitung', () => {
    for (const d of [22, 35, 48]) {
      const s = solveLoft(d, 2);
      const b = createBall();
      b.x = -40;
      b.vx = Math.cos(s.angle) * s.speed;
      b.vz = Math.sin(s.angle) * s.speed;
      let landed = NaN;
      for (let i = 0; i < 6 / SUB; i++) {
        const vz = b.vz;
        integrate(b, SUB);
        if (i > 20 && vz < 0 && b.vz > 0) {
          landed = b.x + 40;
          break;
        }
      }
      expect(Math.abs(landed - d)).toBeLessThan(2.5);
    }
  });
});

describe('deteksi gol', () => {
  it('gol hanya sah bila seluruh bola melewati garis di antara tiang dan di bawah mistar', () => {
    const cases: [number, number, number][] = [
      [0, BALL_R, 1], [3.3, 0.5, 1], [-3.3, 2.0, 1], [0, 2.2, 1], [6, 0.5, 0], [0, 3.4, 0], [-5, 2, 0],
    ];
    for (const [y, z, want] of cases) {
      const b = createBall();
      b.x = L - 2;
      b.y = y;
      b.z = z;
      b.vx = 24;
      b.vz = 0.6;
      expect(run(b, 0.25).goal, `y=${y} z=${z}`).toBe(want);
    }
  });

  it('bola yang berhenti tepat di atas garis bukan gol', () => {
    const b = createBall();
    b.x = L + BALL_R - 0.02;
    expect(run(b, 1).goal).toBe(0);
  });

  it('gawang kiri menghasilkan sisi -1', () => {
    const b = createBall();
    b.x = -L + 2;
    b.vx = -20;
    expect(run(b, 0.4).goal).toBe(-1);
  });

  it('tiang dan mistar memantulkan bola, tembakan keras tidak menembus', () => {
    for (const v of [15, 30, 42]) {
      const p = createBall();
      p.x = L - 3;
      p.y = PITCH.GOAL_HALF_W + PITCH.POST_R;
      p.vx = v;
      const r = run(p, 0.4);
      expect(r.post).toBe('post');
      expect(r.goal).toBe(0);
      const q = createBall();
      q.x = L - 3;
      q.z = PITCH.GOAL_H + PITCH.POST_R;
      q.vx = v;
      q.vz = (0.5 * 9.81 * 3) / v;
      expect(run(q, 0.3).post).toBe('bar');
    }
  });

  it('bola yang sudah masuk tertahan jaring', () => {
    const b = createBall();
    b.x = L - 1;
    b.z = 1;
    b.vx = 36;
    expect(run(b, 2).goal).toBe(1);
    expect(b.x).toBeLessThan(L + PITCH.GOAL_DEPTH + 0.3);
    expect(b.x).toBeGreaterThan(L);
  });

  it('bola dari luar tidak bisa masuk lewat jaring samping', () => {
    const b = createBall();
    b.x = L + 1;
    b.y = 8;
    b.vy = -18;
    expect(run(b, 1).goal).toBe(0);
    expect(Math.abs(b.y)).toBeGreaterThan(PITCH.GOAL_HALF_W - 0.1);
  });
});
