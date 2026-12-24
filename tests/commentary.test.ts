import { describe, expect, it } from 'vitest';
import { type CommentaryContext, CommentaryEngine, TEMPLATES } from '@nfc/commentary';
import { MatchEngine } from '@nfc/match-engine';
import { makeConfig } from '../scripts/sim-fixtures.ts';

describe('komentator', () => {
  it('kalimat mengikuti kejadian nyata, bervariasi, tanpa sisa placeholder, tanpa membanjiri layar', () => {
    const lines: { text: string; tick: number; tone: string }[] = [];
    let goals = 0;
    let goalLines = 0;
    for (let g = 0; g < 4; g++) {
      const cfg = makeConfig(`suara-${g}`);
      const c = new CommentaryEngine(cfg.seed);
      const e: MatchEngine = new MatchEngine(cfg, {
        record: false,
        onEvent: (ev) => {
          const got = c.onEvent(ev, ctx());
          for (const l of got) lines.push({ text: l.text, tick: e.w.tick + g * 1e6, tone: l.tone });
          if (ev.type === 'goal') {
            goals++;
            if (got.some((l) => l.tone === 'goal')) goalLines++;
          }
        },
      });
      const find = (id: string | undefined): { name: string; side: 0 | 1; isViewer: boolean; goals: number } | null => {
        const s = [cfg.home, cfg.away].flatMap((t, side) => [...t.starters, ...t.bench].map((p) => ({ p, side: side as 0 | 1 }))).find((x) => x.p.id === id);
        return s ? { name: s.p.name, side: s.side, isViewer: false, goals: e.stats.get(s.p.id)?.goals ?? 0 } : null;
      };
      const ctx = (): CommentaryContext => ({
        teams: ['Bekasi United', 'Jakarta Garuda'], score: e.w.score, minute: e.displayMinute().minute, added: 0, tick: e.w.tick, possession: [50, 50], onPitch: [11, 11],
        dir: [e.w.teams[0].dir, e.w.teams[1].dir], player: find, derby: false, points: true, titleSide: null, viewerOnPitch: null,
      });
      while (!e.finished) {
        e.step();
        const l = c.onIdle(ctx());
        if (l) lines.push({ text: l.text, tick: e.w.tick + g * 1e6, tone: l.tone });
      }
    }
    expect(goalLines).toBe(goals);
    expect(lines.length).toBeGreaterThan(120);
    for (const l of lines) {
      expect(l.text).not.toMatch(/[{}*]|undefined|null|NaN/);
      expect(l.text.length).toBeLessThan(110);
    }
    expect(new Set(lines.map((l) => l.text)).size / lines.length).toBeGreaterThan(0.6);
    // Rata-rata jeda antar kalimat minimal sekitar 2 detik.
    expect((4 * 420) / lines.length).toBeGreaterThan(2);
  });

  it('setiap jenis kejadian punya beberapa variasi kalimat, juga di laga tanpa poin', () => {
    for (const [k, v] of Object.entries(TEMPLATES)) expect(v.filter((t) => !t.startsWith('*')).length, k).toBeGreaterThanOrEqual(2);
  });

  it('laga persahabatan tidak menyebut poin, dan pemenang disebut dengan golnya lebih dulu', () => {
    const say = (type: 'kickoff' | 'full_time', score: [number, number], points: boolean): string[] => {
      const out = new Set<string>();
      for (let i = 0; i < 60; i++) {
        const ctx: CommentaryContext = { teams: ['Rookie Hijau', 'Rookie Putih'], score, minute: type === 'kickoff' ? 1 : 90, added: 0, tick: 0, possession: [50, 50], onPitch: [11, 11], dir: [1, -1], player: () => null, derby: false, points, titleSide: null, viewerOnPitch: null };
        for (const l of new CommentaryEngine(`poin-${i}`).onEvent({ type, side: 0, tick: 0, minute: ctx.minute, x: 0, y: 0 } as never, ctx)) out.add(l.text);
      }
      return [...out];
    };
    for (const type of ['kickoff', 'full_time'] as const) {
      expect(say(type, [1, 2], false).join(' ')).not.toMatch(/poin|berbagi angka/);
      expect(say(type, [1, 2], true).join(' ')).toMatch(/poin/i);
    }
    expect(say('full_time', [1, 2], false)).toContain('Selesai! Rookie Putih menang 2-1 atas Rookie Hijau!');
  });
});
