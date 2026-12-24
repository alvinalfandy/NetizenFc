import type { FrameView } from '../render/view.ts';

/** Susunan sebelum laga: kedua tim berbaris di garis tengah menghadap kamera, wasit di antara mereka. */
export function paradeView(v: FrameView, landscape: boolean, time: number): FrameView {
  for (let i = 0; i < 23; i++) {
    const e = v.entities[i]!;
    const side = i < 11 ? 1 : -1;
    const k = i === 22 ? 0 : 2.4 + (i % 11) * 1.75;
    e.x = landscape ? -k * side : -0.6;
    e.y = landscape ? -0.6 : k * side;
    // Kepala sedikit menoleh bergiliran supaya barisan tidak kaku.
    e.facing = (landscape ? -Math.PI / 2 : Math.PI) + Math.sin(time * 0.5 + i * 1.9) * 0.12;
    e.z = 0;
    e.speed = 0;
    e.anim = 0;
    e.animTime = time;
    e.flags = 0;
  }
  Object.assign(v.ball, { x: landscape ? 0 : -1.5, y: landscape ? -1.5 : 0, z: 0.11, vx: 0, vy: 0, vz: 0 });
  v.owner = -1;
  v.phase = 0;
  v.half = 1;
  v.clock = 0;
  return v;
}
