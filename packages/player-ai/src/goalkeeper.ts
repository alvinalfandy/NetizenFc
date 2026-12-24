import { clamp, dist, PITCH } from '@nfc/shared';
import type { SimPlayer, SimTeam, World } from './types.ts';
import { setJob, setTarget } from './util.ts';

/** Jumlah bek (selain kiper) yang berada di antara pembawa bola dan gawang. */
export function coverBetween(w: World, t: SimTeam, x: number, y: number): number {
  const cx = x * t.dir;
  const cy = y * t.dir;
  const gl = dist(cx, cy, -PITCH.HALF_L, 0);
  let n = 0;
  for (const d of t.players) {
    if (!d.active || d.isGK || d.busyUntil > w.time + 0.3) continue;
    const px = d.x * t.dir;
    const py = d.y * t.dir;
    if (px > cx - 0.3) continue;
    const ux = (-PITCH.HALF_L - cx) / gl;
    const uy = -cy / gl;
    const lat = Math.abs(-(px - cx) * uy + (py - cy) * ux);
    if (lat < 3.4) n++;
  }
  return n;
}

/** Penempatan kiper di luar situasi tembakan (reaksi dan terjangan ditangani match engine). */
export function moveGoalkeeper(w: World, t: SimTeam, p: SimPlayer): void {
  const b = w.ball;
  const bx = b.x * t.dir;
  const by = b.y * t.dir;
  p.watchBall = true;
  setJob(w, p, 'gk');
  const opp = w.teams[(1 - t.side) as 0 | 1]!;

  if (!w.owner) {
    const ix = p.ix * t.dir;
    const inBox = ix < -PITCH.HALF_L + PITCH.BOX_DEPTH - 0.6 && Math.abs(p.iy) < PITCH.BOX_HALF_W - 0.6;
    const oppT = opp.chaser ? opp.chaser.tBall : 99;
    const mateT = t.chaser && t.chaser !== p ? t.chaser.tBall : 99;
    const nerve = 0.05 + 0.22 * (1 - p.a.decisions);
    // Bola lepas atau umpan silang yang bisa direbut kiper lebih dulu.
    if (inBox && p.tBall < oppT - nerve && (t.chaser === p || p.tBall < mateT - 0.35)) {
      setJob(w, p, 'chase');
      setTarget(p, p.ix, p.iy, p.vmax);
      return;
    }
  }

  const c = w.owner && w.owner.side !== p.side ? w.owner : null;
  const D = dist(bx, by, -PITCH.HALF_L, 0);
  const ux = (bx + PITCH.HALF_L) / (D || 1);
  const uy = by / (D || 1);

  if (c && D < 25 && bx > -PITCH.HALF_L + 2 && coverBetween(w, t, c.x, c.y) === 0) {
    // Satu lawan satu: maju mempersempit sudut, lalu berhenti dan bersiap.
    const out = clamp(D * (0.36 + 0.14 * p.a.oneOnOne), 2, 9.5);
    setTarget(p, (-PITCH.HALF_L + ux * out) * t.dir, uy * out * t.dir, D > 9 ? p.vmax * 0.8 : 3);
    return;
  }

  let out: number;
  if (D < 12) out = 1.1;
  else if (D < 26) out = 1.1 + (D - 12) * 0.16;
  else out = Math.min(13 + Math.max(0, t.params.line) * 0.4, 3.3 + (D - 26) * 0.2);
  // Kiper dengan penempatan buruk salah posisi sedikit.
  const slack = (1 - p.a.positioning) * 0.7 * Math.sin(w.time * 0.6 + p.idx * 3);
  const gx = -PITCH.HALF_L + Math.max(0.5, ux * out);
  const gy = clamp(uy * out + slack, -PITCH.GOAL_HALF_W + 0.3 - out * 0.3, PITCH.GOAL_HALF_W - 0.3 + out * 0.3);
  const d = dist(p.x * t.dir, p.y * t.dir, gx, gy);
  setTarget(p, gx * t.dir, gy * t.dir, d > 8 ? p.vmax * 0.7 : d > 2 ? 4.4 : 2.8);
}
