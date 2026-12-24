import { describe, expect, it } from 'vitest';
import { MatchEngine } from '@nfc/match-engine';
import { createFrame, decodeFrame, encodeFrame, FRAME_BYTES } from '@nfc/shared';
import { createView, FrameBuffer, ReplayClip } from '../apps/broadcast/src/net/frames.ts';
import { makeConfig } from '../scripts/sim-fixtures.ts';

describe('frame siaran', () => {
  it('encode lalu decode mempertahankan posisi dengan ketelitian sentimeter', () => {
    const e = new MatchEngine(makeConfig('frame'));
    for (let i = 0; i < 700; i++) e.step();
    const f = decodeFrame(e.frameBytes, createFrame());
    expect(f.tick).toBe(700);
    expect(f.ball.x).toBeCloseTo(e.w.ball.x, 1);
    expect(f.ball.y).toBeCloseTo(e.w.ball.y, 1);
    e.w.players.forEach((p, i) => {
      expect(Math.abs(f.entities[i]!.x - p.x)).toBeLessThan(0.02);
      expect(Math.abs(f.entities[i]!.y - p.y)).toBeLessThan(0.02);
    });
    const b = new Uint8Array(FRAME_BYTES);
    encodeFrame(f, b);
    expect(decodeFrame(b, createFrame()).tick).toBe(700);
  });

  it('gerak di layar mulus walau paket datang tidak teratur', () => {
    const e = new MatchEngine(makeConfig('mulus'));
    for (let i = 0; i < 300; i++) e.step();
    const buf = new FrameBuffer();
    const v = createView();
    const pkt = new Uint8Array(FRAME_BYTES + 1);
    let owed = 0;
    let worst = 0;
    let px = NaN;
    let py = NaN;
    for (let i = 0; i < 600; i++) {
      owed += 35 / 60;
      // Jaringan bergoyang: paket menumpuk lalu datang bergerombol.
      if (i % 5 === 0) while (owed >= 1) {
        e.step();
        pkt.set(e.frameBytes, 1);
        buf.push(pkt, 1);
        owed--;
      }
      if (!buf.sample(1 / 60, 35 / 30, v) || i < 60) continue;
      const p = v.entities[5]!;
      if (!Number.isNaN(px)) worst = Math.max(worst, Math.hypot(p.x - px, p.y - py));
      px = p.x;
      py = p.y;
    }
    // Pemain tercepat sekitar 10 m/s: pada 60 FPS tidak boleh melompat lebih dari sekitar 0,35 m per gambar.
    expect(worst).toBeGreaterThan(0.01);
    expect(worst).toBeLessThan(0.4);
  });
});

describe('replay', () => {
  it('replay menampilkan persis frame yang sudah terjadi, termasuk bola melewati garis', () => {
    let e!: MatchEngine;
    for (let s = 0; s < 20; s++) {
      e = new MatchEngine(makeConfig(`gol-${s}`));
      while (!e.finished && e.goals.length === 0) e.step();
      if (e.goals.length) break;
    }
    const g = e.goals[0]!;
    // Rekam ulang laga yang sama untuk pembanding: ini sekaligus menguji konsistensi.
    const twin = new MatchEngine(e.config);
    const seen = new Map<number, Uint8Array>();
    while (twin.w.tick < g.tick + 40) {
      twin.step();
      seen.set(twin.w.tick, twin.frameBytes.slice());
    }
    while (e.w.tick < g.tick + 40) e.step();
    const clip = e.replay!.slice(g.tick - 160, g.tick + 36);
    expect(clip.length / FRAME_BYTES).toBe(197);
    for (let i = 0; i < 197; i++) expect(Buffer.compare(clip.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES), seen.get(g.tick - 160 + i)!), `tick ${i}`).toBe(0);
    const score = [...e.w.score];
    const c = new ReplayClip(clip, 0, g.tick, 5600);
    const v = createView();
    c.sample(0, v);
    expect(Math.abs(v.ball.x)).toBeLessThan(52.6);
    let crossed = false;
    let last = -1;
    for (let t = 0; t <= 5600; t += 16) {
      c.sample(t, v);
      expect(v.tick).toBeGreaterThanOrEqual(last);
      last = v.tick;
      crossed ||= Math.abs(v.ball.x) > 52.5 && Math.abs(v.ball.y) < 3.7;
    }
    expect(crossed).toBe(true);
    // Memutar replay tidak menyentuh laga.
    expect(e.w.score).toEqual(score);
  });
});
