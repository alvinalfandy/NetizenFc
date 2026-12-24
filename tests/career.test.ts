import { describe, expect, it } from 'vitest';
import { ageOneSeason, applyMatch, canChangePosition, changePosition, createRookie, generateNpc, levelFromXp, marketValue, MATCHES_PER_POSITION, parsePosition, recover, ROOKIE, selectSquad, shouldRetire, train } from '@nfc/career-system';
import { emptyPlayerStats } from '@nfc/match-engine';
import { computeOverall, DEFAULT_CAREER, FORMATIONS, type PlayerMatchStats, type PlayerRecord, type Position, POSITIONS, Rng } from '@nfc/shared';

function rookie(seed: string, position: Position = 'ST', over: Partial<PlayerRecord> = {}): PlayerRecord {
  const r = createRookie(seed, position);
  return {
    id: seed, userId: `u-${seed}`, isViewer: true, name: seed, displayName: seed, number: 9, nationality: 'Indonesia', clubId: 'bekasi-united', parentClubId: null, loanUntilSeason: null, contractUntilSeason: 4, wage: 1, marketValue: marketValue(r),
    level: 1, xp: 0, morale: 60, fitness: 100, injury: null, suspendedMatches: 0, squadRole: 'youth', status: 'active', trainingFocus: null, waited: 0, appearances: 0, createdAt: 0, lastActiveAt: 0, wishClubId: null, ...r, ...over,
  };
}
function stats(p: PlayerRecord, over: Partial<PlayerMatchStats>): PlayerMatchStats {
  const sheet = { id: p.id, name: p.name, number: 9, position: p.position, altPositions: [], foot: p.foot, weakFoot: 3, heightCm: 178, attributes: p.attributes, overall: p.overall, fitness: 100, morale: 60, isViewer: true, look: p.look };
  return { ...emptyPlayerStats(sheet, 0, p.position, p.position, true), minutes: 90, rating: 7, fitnessEnd: 70, ...over };
}
const ctx = (seed: string, over = {}): Parameters<typeof applyMatch>[2] => ({ config: DEFAULT_CAREER, academy: 12, won: true, drawn: false, motm: false, rng: new Rng(seed), ...over });

describe('karakter baru', () => {
  it('semua penonton mulai setara: OVR 57 sampai 61, potensi tidak pernah maksimal', () => {
    for (let i = 0; i < 400; i++) {
      const pos = POSITIONS[i % POSITIONS.length]!;
      const r = createRookie(`p${i}`, pos);
      expect(r.overall).toBeGreaterThanOrEqual(ROOKIE.overallMin - 1);
      expect(r.overall).toBeLessThanOrEqual(ROOKIE.overallMax + 1);
      expect(r.potential).toBeLessThan(99);
      expect(r.age).toBe(17);
      expect(computeOverall(r.attributes, pos)).toBe(r.overall);
    }
  });

  it('pendaftaran ulang dengan identitas sama menghasilkan karakter yang sama', () => {
    expect(createRookie('tiktok:1', 'ST')).toEqual(createRookie('tiktok:1', 'ST'));
  });

  it('posisi bisa ditulis dalam bahasa sehari-hari', () => {
    expect(parsePosition('st')).toBe('ST');
    expect(parsePosition(' kiper ')).toBe('GK');
    expect(parsePosition('bek kiri')).toBe('LB');
    expect(parsePosition('<script>')).toBeNull();
  });
});

describe('perkembangan', () => {
  it('bermain bagus menaikkan atribut, duduk di bangku cadangan tidak', () => {
    const a = rookie('main');
    const b = rookie('main');
    for (let i = 0; i < 25; i++) {
      applyMatch(a, stats(a, { rating: 7.6, goals: 1, shots: 3 }), ctx(`a${i}`));
      a.fitness = 100;
      applyMatch(b, stats(b, { minutes: 0, rating: 6 }), ctx(`b${i}`));
    }
    expect(a.overall).toBeGreaterThan(rookie('main').overall + 1);
    expect(b.overall).toBe(rookie('main').overall);
    expect(a.appearances).toBe(25);
    expect(a.level).toBe(levelFromXp(a.xp));
    expect(a.level).toBeGreaterThan(1);
    expect(a.marketValue).toBeGreaterThan(b.marketValue);
  });

  it('OVR tidak melewati potensi walau bermain ratusan laga', () => {
    const p = rookie('panjang');
    for (let i = 0; i < 700; i++) applyMatch(p, stats(p, { rating: 8 }), ctx(`x${i}`));
    expect(p.overall).toBeGreaterThan(75);
    expect(p.overall).toBeLessThanOrEqual(p.potential + 1);
  });

  it('latihan memberi kenaikan kecil pada atribut yang dipilih saja', () => {
    const p = rookie('latih');
    const before = { ...p.attributes };
    const r = train(p, 'finishing', DEFAULT_CAREER, 12, new Rng('t'));
    expect(r.gain).toBeGreaterThan(0);
    expect(r.gain).toBeLessThan(1);
    for (const k of Object.keys(before) as (keyof typeof before)[]) if (k !== 'finishing') expect(p.attributes[k]).toBe(before[k]);
  });

  it('kartu merah berujung skorsing dan cedera sembuh setelah sekian laga', () => {
    const p = rookie('merah');
    applyMatch(p, stats(p, { red: 1, injured: true }), ctx('m'));
    expect(p.suspendedMatches).toBe(1);
    const n = p.injury!.matches;
    let healed = 0;
    for (let i = 0; i < n; i++) if (recover(p)) healed = i + 1;
    expect(healed).toBe(n);
    expect(p.suspendedMatches).toBe(0);
    expect(p.injury).toBeNull();
  });

  it('penuaan menurunkan fisik setelah 30 dan pemain penonton tidak pensiun terlalu cepat', () => {
    const old = rookie('tua', 'CM', { age: 34 });
    const pace = old.attributes.pace;
    for (let i = 0; i < 6; i++) ageOneSeason(old, { ...DEFAULT_CAREER, yearsPerSeason: 1 });
    expect(old.attributes.pace).toBeLessThan(pace);
    expect(shouldRetire(rookie('muda'), DEFAULT_CAREER, new Rng('r'))).toBe(false);
    expect(shouldRetire(rookie('baru', 'ST', { age: 45, appearances: 0 }), DEFAULT_CAREER, new Rng('r'))).toBe(false);
  });
});

describe('perubahan posisi', () => {
  it('posisi alternatif langsung bisa dipakai, posisi baru terbuka lewat pengalaman, kiper tidak bertukar', () => {
    const p = rookie('ST');
    p.altPositions = ['CAM'];
    p.appearances = 0;
    expect(canChangePosition(p, 'ST')).toMatchObject({ ok: false, reason: 'same' });
    expect(canChangePosition(p, 'GK')).toMatchObject({ ok: false, reason: 'keeper' });
    expect(canChangePosition(p, 'CB')).toMatchObject({ ok: false, reason: 'unrelated' });
    expect(canChangePosition(p, 'CAM')).toEqual({ ok: true, learned: false });
    expect(canChangePosition(p, 'LW')).toEqual({ ok: false, reason: 'experience', matchesLeft: MATCHES_PER_POSITION });
    p.appearances = MATCHES_PER_POSITION;
    expect(canChangePosition(p, 'LW')).toEqual({ ok: true, learned: true });
    const before = { ...p.attributes };
    const r = changePosition(p, 'LW');
    expect(r.from).toBe('ST');
    expect(p).toMatchObject({ position: 'LW', altPositions: ['ST', 'CAM'], overall: computeOverall(p.attributes, 'LW') });
    // Yang berubah hanya peran, bukan kemampuan.
    expect(p.attributes).toEqual(before);
    changePosition(p, 'ST');
    expect(p).toMatchObject({ position: 'ST', altPositions: ['LW', 'CAM'] });
  });
});

describe('pemilihan skuad', () => {
  it('sebelas pertama lengkap, tanpa pemain ganda, cedera, atau skorsing', () => {
    const rng = new Rng('skuad');
    const plan: Position[] = ['GK', 'GK', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'RB', 'RB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'LW', 'LW', 'RW', 'RW', 'ST', 'ST', 'ST', 'CAM'];
    const squad = plan.map((pos, i) => {
      const n = generateNpc(rng, pos, 68, 24);
      return rookie(`n${i}`, pos, { ...n, isViewer: false, userId: null, altPositions: [] });
    });
    squad[2]!.injury = { name: 'Memar', matches: 2 };
    squad[20]!.suspendedMatches = 1;
    for (const f of Object.keys(FORMATIONS) as (keyof typeof FORMATIONS)[]) {
      const s = selectSquad(squad, f);
      const all = [...s.starters, ...s.bench].map((p) => p.id);
      expect(s.starters.length).toBe(11);
      expect(new Set(all).size).toBe(all.length);
      expect(all).not.toContain('n2');
      expect(all).not.toContain('n20');
      expect(s.starters[0]!.position).toBe('GK');
    }
  });
});
