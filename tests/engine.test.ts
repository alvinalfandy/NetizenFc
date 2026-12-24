import { beforeAll, describe, expect, it } from 'vitest';
import { MatchEngine, subsLeft } from '@nfc/match-engine';
import { BALL_R, type LoggedCommand, type MatchConfig, type MatchEvent, type MatchResult, PhaseCode, PITCH, Rng, TICK_RATE } from '@nfc/shared';
import { makeConfig, makePlayer } from '../scripts/sim-fixtures.ts';

interface Played {
  e: MatchEngine;
  r: MatchResult;
  all: MatchEvent[];
}

function play(cfg: MatchConfig, watch?: (e: MatchEngine) => void): Played {
  const all: MatchEvent[] = [];
  const e = new MatchEngine(cfg, { record: false, onEvent: (ev) => all.push(ev) });
  while (!e.finished) {
    e.step();
    watch?.(e);
  }
  return { e, r: e.result(), all };
}

const count = (l: readonly MatchEvent[], ...t: MatchEvent['type'][]): number => l.filter((x) => t.includes(x.type)).length;

describe('match engine: aturan dan kejadian', () => {
  const games: Played[] = [];
  const seen = { minBallZ: 9, outside: 0, twoOwners: 0, playersOut: 0, nan: 0, half: 0, maxPlayers: 0 };

  beforeAll(() => {
    for (let i = 0; i < 14; i++) {
      let lastPhase = -1;
      games.push(play(makeConfig(`aturan-${i}`), (e) => {
        const b = e.w.ball;
        if (!Number.isFinite(b.x + b.y + b.z)) seen.nan++;
        seen.minBallZ = Math.min(seen.minBallZ, b.z);
        // Selama bola hidup, bola selalu berada di lapangan (toleransi satu tick gerak).
        if (e.phase === PhaseCode.Play && (Math.abs(b.x) > PITCH.HALF_L + 1.6 || Math.abs(b.y) > PITCH.HALF_W + 1.6)) seen.outside++;
        const on = e.w.players.filter((p) => p.active);
        seen.maxPlayers = Math.max(seen.maxPlayers, on.length);
        for (const p of on) if (Math.abs(p.x) > PITCH.HALF_L + 8 || Math.abs(p.y) > PITCH.HALF_W + 8) seen.playersOut++;
        if (e.phase === PhaseCode.HalfTime && lastPhase !== PhaseCode.HalfTime) seen.half++;
        lastPhase = e.phase;
      }));
    }
  });

  it('kick-off: laga dimulai dengan bola di titik tengah dan 11 lawan 11', () => {
    const e = new MatchEngine(makeConfig('kickoff'), { record: false });
    expect(e.w.players.length).toBe(22);
    expect(Math.hypot(e.w.ball.x, e.w.ball.y)).toBeLessThan(0.01);
    expect(e.phase).toBe(PhaseCode.PreKickoff);
    // Tidak ada pemain lawan di dalam lingkaran tengah dan semua berada di wilayah sendiri.
    for (const p of e.w.players) expect(p.x * e.w.teams[p.side].dir).toBeLessThan(1.2);
    while (e.phase === PhaseCode.PreKickoff) e.step();
    expect(e.phase).toBe(PhaseCode.Play);
    expect(e.events.some((x) => x.type === 'kickoff')).toBe(true);
  });

  it('setiap laga melewati turun minum dan berakhir', () => {
    for (const g of games) {
      expect(count(g.all, 'half_time')).toBe(1);
      expect(count(g.all, 'second_half')).toBe(1);
      expect(count(g.all, 'full_time')).toBe(1);
      expect(g.e.phase).toBe(PhaseCode.FullTime);
      expect(g.e.half).toBe(2);
    }
    expect(seen.half).toBe(games.length);
  });

  it('tim bertukar arah serang di babak kedua', () => {
    const e = new MatchEngine(makeConfig('arah'), { record: false });
    const d = e.w.teams[0].dir;
    while (!e.atHalfTime) e.step();
    e.step();
    expect(e.w.teams[0].dir).toBe(-d);
  });

  it('jam berhenti di sekitar 45 dan 90 menit ditambah waktu tambahan', () => {
    for (const g of games) {
      const ft = g.all.find((x) => x.type === 'full_time')!;
      expect(ft.minute).toBe(90);
      expect(g.e.clock / 60).toBeGreaterThanOrEqual(90);
      expect(g.e.clock / 60).toBeLessThan(100);
      expect(g.e.added[0] + g.e.added[1]).toBeGreaterThanOrEqual(0);
    }
  });

  it('skor sama dengan jumlah event gol dan catatan pencetak gol', () => {
    for (const g of games) {
      expect(count(g.all, 'goal')).toBe(g.r.score[0] + g.r.score[1]);
      expect(g.r.goals.filter((x) => x.side === 0).length).toBe(g.r.score[0]);
      expect(g.r.goals.filter((x) => x.side === 1).length).toBe(g.r.score[1]);
      const scored = g.r.players.reduce((s, p) => s + p.goals, 0);
      expect(scored).toBe(g.r.goals.filter((x) => !x.ownGoal).length);
    }
    expect(games.reduce((s, g) => s + g.r.goals.length, 0)).toBeGreaterThan(10);
  });

  it('assist hanya untuk rekan setim, bukan pencetak gol sendiri', () => {
    for (const g of games) {
      for (const x of g.r.goals) {
        if (!x.assistId) continue;
        expect(x.assistId).not.toBe(x.scorerId);
        expect(g.r.players.find((p) => p.playerId === x.assistId)!.side).toBe(x.side);
      }
    }
  });

  it('umpan: ada ratusan umpan, akurasi masuk akal, yang sukses tidak melebihi yang dicoba', () => {
    for (const g of games) {
      for (const t of g.r.teams) {
        expect(t.passes).toBeGreaterThan(35);
        expect(t.passesCompleted).toBeLessThanOrEqual(t.passes);
        expect(t.passesCompleted / t.passes).toBeGreaterThan(0.5);
      }
    }
    const kinds = new Set(games.flatMap((g) => g.all.map((x) => x.type)));
    for (const k of ['pass', 'through_ball', 'long_ball', 'cross', 'interception', 'tackle', 'dribble', 'clearance'] as const) expect(kinds.has(k), k).toBe(true);
  });

  it('tembakan: hasil tembakan menjumlah ke total tembakan', () => {
    for (const g of games) {
      for (const t of g.r.teams) {
        expect(t.shotsOnTarget + t.shotsBlocked + t.shotsOffTarget).toBe(t.shots);
        expect(t.xg).toBeGreaterThanOrEqual(0);
        expect(t.xg).toBeLessThan(t.shots * 0.99 + 0.01);
      }
    }
    expect(games.reduce((s, g) => s + g.r.teams[0].shots + g.r.teams[1].shots, 0)).toBeGreaterThan(80);
  });

  it('kiper melakukan penyelamatan dan statistiknya tercatat pada kiper', () => {
    let saves = 0;
    for (const g of games) {
      for (const p of g.r.players) if (p.saves > 0) {
        expect(p.position).toBe('GK');
        saves += p.saves;
      }
    }
    expect(saves).toBeGreaterThan(20);
    expect(games.some((g) => count(g.all, 'claim') > 0)).toBe(true);
  });

  it('penguasaan bola kedua tim berjumlah 100 persen', () => {
    for (const g of games) expect(g.r.teams[0].possession + g.r.teams[1].possession).toBe(100);
  });

  it('bola keluar menghasilkan lemparan ke dalam, tendangan gawang, atau pojok', () => {
    const all = games.flatMap((g) => g.all);
    expect(count(all, 'throw_in')).toBeGreaterThan(30);
    expect(count(all, 'goal_kick')).toBeGreaterThan(10);
    expect(count(all, 'corner')).toBeGreaterThan(5);
    expect(seen.outside).toBe(0);
  });

  it('bola tidak pernah menembus tanah, hilang, atau bernilai NaN', () => {
    expect(seen.nan).toBe(0);
    expect(seen.minBallZ).toBeGreaterThan(BALL_R - 0.03);
    for (const g of games) expect(g.e.diag.stuck).toBe(0);
  });

  it('pemain tetap di sekitar lapangan dan jumlahnya tidak pernah lebih dari 22', () => {
    expect(seen.playersOut).toBe(0);
    expect(seen.maxPlayers).toBe(22);
  });

  it('pelanggaran, kartu, dan offside terjadi dan tercatat di statistik tim', () => {
    const all = games.flatMap((g) => g.all);
    expect(count(all, 'foul')).toBeGreaterThan(20);
    expect(count(all, 'offside')).toBeGreaterThan(5);
    for (const g of games) for (const s of [0, 1] as const) expect(g.r.teams[s].fouls).toBe(g.all.filter((x) => x.type === 'foul' && x.side === s).length);
  });

  it('rating pemain berada di rentang 1 sampai 10 dan MOTM adalah rating tertinggi', () => {
    for (const g of games) {
      for (const p of g.r.players) {
        expect(p.rating).toBeGreaterThanOrEqual(1);
        expect(p.rating).toBeLessThanOrEqual(10);
      }
      const m = g.r.players.find((p) => p.playerId === g.r.motmId)!;
      expect(m.rating).toBe(Math.max(...g.r.players.filter((p) => p.minutes >= 20).map((p) => p.rating)));
    }
  });

  it('stamina turun selama laga dan pergantian pemain tidak melebihi jatah', () => {
    for (const g of games) {
      const full = g.r.players.filter((p) => p.minutes > 80 && p.position !== 'GK');
      expect(full.every((p) => p.fitnessEnd < 95)).toBe(true);
      for (const s of [0, 1] as const) expect(g.all.filter((x) => x.type === 'substitution' && x.side === s).length).toBeLessThanOrEqual(5);
    }
  });
});

describe('match engine: determinisme dan pemulihan', () => {
  it('seed dan input yang sama menghasilkan laga yang identik', () => {
    const a = play(makeConfig('kembar')).r;
    const b = play(makeConfig('kembar')).r;
    expect(b.checksum).toBe(a.checksum);
    expect(b.score).toEqual(a.score);
    expect(play(makeConfig('beda')).r.checksum).not.toBe(a.checksum);
  });

  it('merekam frame untuk siaran tidak mengubah hasil laga', () => {
    // Beberapa laga: penyimpangan kecil baru terlihat bila kebetulan menyentuh sebuah keputusan pemain.
    for (const seed of ['rekam', 'rekam-2', 'rekam-3', 'rekam-4', 'rekam-5']) {
      const cfg = makeConfig(seed);
      const a = new MatchEngine(cfg, { record: true });
      const b = new MatchEngine(cfg, { record: false });
      expect(a.runToEnd().checksum, seed).toBe(b.runToEnd().checksum);
    }
  });

  it('server mati di tengah laga: seed + log perintah + tick mengembalikan state yang sama persis', () => {
    const cfg = makeConfig('pulih');
    const extra = makePlayer(new Rng('masuk'), 'netizen-1', 'ST', 60, 77, new Set());
    const live = new MatchEngine(cfg, { record: false });
    for (let i = 0; i < 3000; i++) {
      if (i === 900) live.command({ type: 'sub', side: 0, in: { ...extra, isViewer: true } });
      if (i === 1500) live.command({ type: 'tactics', side: 1, formation: '3-4-3', style: 'high-press' });
      live.step();
    }
    const saved = JSON.parse(JSON.stringify({ tick: live.w.tick, log: live.log, cfg })) as { tick: number; log: LoggedCommand[]; cfg: MatchConfig };
    const back = new MatchEngine(saved.cfg, { record: false, script: saved.log });
    back.fastForward(saved.tick);
    expect(back.checksum()).toBe(live.checksum());
    expect(back.runToEnd().checksum).toBe(live.runToEnd().checksum);
  });

  it('pemain penonton masuk sebagai pengganti lewat perintah dan ikut bermain', () => {
    const cfg = makeConfig('ganti');
    const e = new MatchEngine(cfg, { record: false });
    const p = makePlayer(new Rng('baru'), 'netizen-2', 'CM', 61, 66, new Set());
    for (let i = 0; i < 600; i++) e.step();
    const left = subsLeft(e, 0);
    e.command({ type: 'sub', side: 0, in: { ...p, isViewer: true } });
    const r = e.runToEnd();
    const s = r.players.find((x) => x.playerId === 'netizen-2');
    expect(s, 'pemain masuk lapangan').toBeDefined();
    expect(s!.started).toBe(false);
    expect(s!.minutes).toBeGreaterThan(20);
    expect(s!.touches).toBeGreaterThan(0);
    expect(left).toBeGreaterThan(0);
  });

  it('mode waktu nyata 45 menit per babak memakai jam yang benar', () => {
    const e = new MatchEngine(makeConfig('nyata', { halfSeconds: 2700 }), { record: false });
    for (let i = 0; i < TICK_RATE * 300; i++) e.step();
    // 300 detik fisika = paling banyak 5 menit pertandingan.
    expect(e.clock).toBeLessThanOrEqual(300);
    expect(e.clock).toBeGreaterThan(200);
  });
});
