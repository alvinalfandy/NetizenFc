import type { SimPlayer, World } from './types.ts';

/**
 * Apa yang "dilihat" seorang pemain. Posisi pemain lain dilihat dengan jeda reaksi,
 * dan pemain di luar jangkauan pandang hanya diperkirakan. Keputusan selalu dibuat dari
 * persepsi ini, bukan dari state simulasi yang sebenarnya.
 */
export class Perception {
  readonly x = new Float64Array(22);
  readonly y = new Float64Array(22);
  readonly vx = new Float64Array(22);
  readonly vy = new Float64Array(22);
  /** 1 bila pemain itu berada dalam jangkauan pandang. */
  readonly seen = new Uint8Array(22);

  look(w: World, p: SimPlayer): this {
    const lag = p.react * (1.15 - 0.55 * p.a.anticipation);
    const fx = Math.cos(p.facing);
    const fy = Math.sin(p.facing);
    const blur = 2.4 - 1.7 * p.a.vision;
    const ps = w.players;
    for (let i = 0; i < ps.length; i++) {
      const o = ps[i]!;
      if (o === p) {
        this.x[i] = p.x;
        this.y[i] = p.y;
        this.vx[i] = p.vx;
        this.vy[i] = p.vy;
        this.seen[i] = 1;
        continue;
      }
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      // Bidang pandang sekitar 240 derajat; pemain sangat dekat selalu terasa.
      const cos = (dx * fx + dy * fy) / d;
      const visible = cos > -0.5 || d < 4;
      this.seen[i] = visible ? 1 : 0;
      const l = visible ? lag : lag + 0.45;
      const n = visible ? 0.12 + d * 0.006 : blur;
      this.x[i] = o.x - o.vx * l + w.rng.gauss(0, n);
      this.y[i] = o.y - o.vy * l + w.rng.gauss(0, n);
      this.vx[i] = o.vx;
      this.vy[i] = o.vy;
    }
    return this;
  }
}
