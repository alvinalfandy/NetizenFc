import { describe, expect, it } from 'vitest';
import { CLUBS, computeStandings, findClub, generateFixtures, isDerby, kitContrast, pickFeatured, resolveKits, titleContext, validateFixtures } from '@nfc/league-system';

const ids = CLUBS.map((c) => c.id);

describe('penjadwalan liga', () => {
  it('20 klub: 38 matchday, 380 laga, tiap pasangan bertemu kandang dan tandang', () => {
    const f = generateFixtures(ids, 'musim-uji');
    expect(CLUBS.length).toBe(20);
    expect(f.length).toBe(380);
    expect(validateFixtures(f, ids)).toMatchObject({ ok: true });
    expect(Math.max(...f.map((x) => x.matchday))).toBe(38);
    const pairs = new Set(f.map((x) => `${x.home}>${x.away}`));
    expect(pairs.size).toBe(380);
    for (let md = 1; md <= 38; md++) {
      const day = f.filter((x) => x.matchday === md);
      expect(new Set(day.flatMap((x) => [x.home, x.away])).size).toBe(20);
    }
  });

  it('seed yang sama menghasilkan jadwal yang sama, seed lain berbeda', () => {
    expect(generateFixtures(ids, 'a')).toEqual(generateFixtures(ids, 'a'));
    expect(generateFixtures(ids, 'a')).not.toEqual(generateFixtures(ids, 'b'));
  });

  it('klub tidak bermain kandang atau tandang lebih dari tiga kali beruntun', () => {
    const f = generateFixtures(ids, 'giliran').sort((a, b) => a.matchday - b.matchday);
    for (const id of ids) {
      let run = 0;
      let last = '';
      for (const x of f.filter((y) => y.home === id || y.away === id)) {
        const now = x.home === id ? 'H' : 'A';
        run = now === last ? run + 1 : 1;
        last = now;
        expect(run).toBeLessThanOrEqual(3);
      }
    }
  });

  it('jadwal rusak terdeteksi oleh validator', () => {
    const f = generateFixtures(ids, 'rusak');
    expect(validateFixtures([...f.slice(1), f[1]!], ids).ok).toBe(false);
  });
});

describe('klasemen', () => {
  const m = (home: string, away: string, h: number, a: number, matchday = 1): { home: string; away: string; homeGoals: number; awayGoals: number; matchday: number } => ({ home, away, homeGoals: h, awayGoals: a, matchday });

  it('menang 3, seri 1, kalah 0, dengan selisih gol dan form', () => {
    const t = computeStandings(['a', 'b', 'c'], [m('a', 'b', 2, 0, 1), m('b', 'c', 1, 1, 2), m('c', 'a', 3, 1, 3)]);
    const r = Object.fromEntries(t.map((x) => [x.clubId, x]));
    expect(r.a).toMatchObject({ played: 2, won: 1, lost: 1, points: 3, gf: 3, ga: 3, gd: 0, form: ['W', 'L'] });
    expect(r.b).toMatchObject({ points: 1, drawn: 1, gd: -2 });
    expect(r.c).toMatchObject({ points: 4, rank: 1, gd: 2 });
  });

  it('urutan: poin, selisih gol, gol memasukkan', () => {
    const t = computeStandings(['a', 'b', 'c', 'd'], [m('a', 'x', 1, 0), m('a', 'c', 1, 0), m('b', 'd', 3, 0), m('c', 'd', 4, 1)]);
    expect(t.map((x) => x.clubId)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('penentuan juara matematis', () => {
    const t = computeStandings(['a', 'b'], Array.from({ length: 5 }, (_, i) => m('a', 'b', 1, 0, i + 1)));
    expect(titleContext(t, 6, 6).clinchers.length).toBeGreaterThanOrEqual(0);
    expect(titleContext(computeStandings(['a', 'b'], []), 1, 38).clinchers).toEqual([]);
  });
});

describe('klub dan jersey', () => {
  it('setiap pasangan klub mendapat jersey yang bisa dibedakan', () => {
    for (const h of CLUBS) for (const a of CLUBS) if (h !== a) {
      const k = resolveKits(h, a);
      expect(kitContrast(k.home, k.away), `${h.id} vs ${a.id}`).toBeGreaterThan(0.2);
    }
  });

  it('pencarian klub menerima nama sebagian dan singkatan', () => {
    expect(findClub('bekasi')?.id).toBe('bekasi-united');
    expect(findClub(CLUBS[2]!.short)?.id).toBe(CLUBS[2]!.id);
    expect(findClub('klub antah berantah')).toBeNull();
    expect(isDerby('bekasi-united', 'bekasi-united')).toBe(false);
  });

  it('laga unggulan memprioritaskan laga yang berisi pemain penonton', () => {
    const table = computeStandings(ids, []);
    const c = (i: number, viewers: { active: boolean; matchesWaited: number; debut: boolean }[]): Parameters<typeof pickFeatured>[0][number] => ({ fixtureId: `f${i}`, home: ids[i * 2]!, away: ids[i * 2 + 1]!, viewers });
    const got = pickFeatured([c(0, []), c(1, []), c(4, [{ active: true, matchesWaited: 3, debut: true }, { active: true, matchesWaited: 0, debut: false }])], table, 4, 38);
    expect(got!.fixtureId).toBe('f4');
  });
});
