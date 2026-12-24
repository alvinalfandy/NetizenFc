/**
 * Simulasi headless massal dan laporan statistik engine.
 * Pakai: npm run sim -- [jumlah] [--json berkas] [--md berkas]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MatchEngine } from '@nfc/match-engine';
import type { MatchEventType, MatchResult } from '@nfc/shared';
import { makeConfig } from './sim-fixtures.ts';

export interface SimSummary {
  matches: number;
  msPerMatch: number;
  goals: number;
  goalsSd: number;
  shots: number;
  onTarget: number;
  xg: number;
  conversion: number;
  savePct: number;
  blocks: number;
  passes: number;
  passAcc: number;
  possessionSpread: number;
  tackles: number;
  tacklesWon: number;
  interceptions: number;
  dribbles: number;
  dribbleWin: number;
  crosses: number;
  fouls: number;
  yellow: number;
  red: number;
  corners: number;
  offsides: number;
  throwIns: number;
  goalKicks: number;
  penalties: number;
  injuries: number;
  subs: number;
  turnovers: number;
  playShare: number;
  stillShare: number;
  stuck: number;
  maxStillSec: number;
  maxUnownedSec: number;
  touchedBall: number;
  homeWin: number;
  draw: number;
  awayWin: number;
  favouriteWin: number;
  headerGoals: number;
  longGoals: number;
  penaltyGoals: number;
  lateGoals: number;
  motmGkDef: number;
  avgRating: number;
  scorelines: Record<string, number>;
  distanceKm: number;
}

export function simulate(n: number, prefix = 'sim', opts: Parameters<typeof makeConfig>[1] = {}): { summary: SimSummary; results: MatchResult[] } {
  const results: MatchResult[] = [];
  const acc: Record<string, number> = {};
  const add = (k: string, v: number): void => void (acc[k] = (acc[k] ?? 0) + v);
  const goalsList: number[] = [];
  const scorelines: Record<string, number> = {};
  let fav = 0;
  let favN = 0;
  let maxStill = 0;
  let maxUn = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const cfg = makeConfig(`${prefix}-${i}`, opts);
    const e = new MatchEngine(cfg, { record: false });
    const r = e.runToEnd();
    results.push(r);
    const [h, a] = r.score;
    goalsList.push(h + a);
    scorelines[`${h}-${a}`] = (scorelines[`${h}-${a}`] ?? 0) + 1;
    add(h > a ? 'hw' : h < a ? 'aw' : 'dr', 1);
    const lh = cfg.home.starters.reduce((s, p) => s + p.overall, 0) / 11;
    const la = cfg.away.starters.reduce((s, p) => s + p.overall, 0) / 11;
    if (Math.abs(lh - la) > 3) {
      favN++;
      if ((lh > la && h > a) || (la > lh && a > h)) fav++;
    }
    for (const t of r.teams) {
      add('shots', t.shots);
      add('sot', t.shotsOnTarget);
      add('blocks', t.shotsBlocked);
      add('xg', t.xg);
      add('passes', t.passes);
      add('passOk', t.passesCompleted);
      add('fouls', t.fouls);
      add('yellow', t.yellow);
      add('red', t.red);
      add('corners', t.corners);
      add('offsides', t.offsides);
      add('throwIns', t.throwIns);
      add('saves', t.saves);
      add('inter', t.interceptions);
      add('tackW', t.tackles);
      add('drbW', t.dribblesWon);
      add('crosses', t.crosses);
    }
    add('poss', Math.abs(r.teams[0].possession - 50));
    for (const p of r.players) {
      add('tack', p.tackles);
      add('drb', p.dribbles);
      if (p.touches > 0) add('touched', 1);
      if (p.minutes > 30) {
        add('rat', p.rating);
        add('ratN', 1);
      }
      if (p.started) add('dist', p.distance / 1000 / 22);
    }
    const motm = r.players.find((p) => p.playerId === r.motmId);
    if (motm && ['GK', 'CB', 'LB', 'RB'].includes(motm.position)) add('motmDef', 1);
    for (const g of r.goals) {
      if (g.header) add('hg', 1);
      if (g.distance > 21) add('lg', 1);
      if (g.minute >= 80) add('late', 1);
      if (g.penalty) add('spg', 1);
    }
    const count = (t: MatchEventType): number => e.events.filter((v) => v.type === t).length;
    add('gk', e.events.filter((v) => v.type === 'goal_kick').length);
    add('pen', count('penalty'));
    add('inj', count('injury'));
    add('subs', count('substitution'));
    add('turn', e.diag.turnovers);
    add('play', e.diag.playTicks);
    add('dead', e.diag.deadTicks);
    add('still', e.diag.stillTicks);
    add('stuck', e.diag.stuck);
    maxStill = Math.max(maxStill, e.diag.maxStill / 30);
    maxUn = Math.max(maxUn, e.diag.maxUnowned);
  }
  const ms = performance.now() - t0;
  const g = (k: string): number => acc[k] ?? 0;
  const mean = goalsList.reduce((s, v) => s + v, 0) / n;
  const sd = Math.sqrt(goalsList.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
  const total = mean * n;
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  const summary: SimSummary = {
    matches: n, msPerMatch: r2(ms / n), goals: r2(mean), goalsSd: r2(sd), shots: r2(g('shots') / n), onTarget: r2(g('sot') / n), xg: r2(g('xg') / n),
    conversion: r2((total / Math.max(1, g('shots'))) * 100), savePct: r2((g('saves') / Math.max(1, g('saves') + total)) * 100), blocks: r2(g('blocks') / n),
    passes: r2(g('passes') / n), passAcc: r2((g('passOk') / Math.max(1, g('passes'))) * 100), possessionSpread: r2(g('poss') / n),
    tackles: r2(g('tack') / n), tacklesWon: r2(g('tackW') / n), interceptions: r2(g('inter') / n), dribbles: r2(g('drb') / n),
    dribbleWin: r2((g('drbW') / Math.max(1, g('drb'))) * 100), crosses: r2(g('crosses') / n), fouls: r2(g('fouls') / n), yellow: r2(g('yellow') / n),
    red: r2(g('red') / n), corners: r2(g('corners') / n), offsides: r2(g('offsides') / n), throwIns: r2(g('throwIns') / n), goalKicks: r2(g('gk') / n),
    penalties: r2(g('pen') / n), injuries: r2(g('inj') / n), subs: r2(g('subs') / n), turnovers: r2(g('turn') / n),
    playShare: r2((g('play') / (g('play') + g('dead'))) * 100), stillShare: r2((g('still') / g('play')) * 100), stuck: g('stuck'),
    maxStillSec: r2(maxStill), maxUnownedSec: r2(maxUn), touchedBall: r2(g('touched') / n), homeWin: r2((g('hw') / n) * 100), draw: r2((g('dr') / n) * 100),
    awayWin: r2((g('aw') / n) * 100), favouriteWin: r2((fav / Math.max(1, favN)) * 100), headerGoals: r2((g('hg') / Math.max(1, total)) * 100),
    longGoals: r2((g('lg') / Math.max(1, total)) * 100), penaltyGoals: r2((g('spg') / Math.max(1, total)) * 100), lateGoals: r2((g('late') / Math.max(1, total)) * 100),
    motmGkDef: r2((g('motmDef') / n) * 100), avgRating: r2(g('rat') / Math.max(1, g('ratN'))),
    scorelines: Object.fromEntries(Object.entries(scorelines).sort((a, b) => b[1] - a[1]).slice(0, 10)),
    distanceKm: r2(g('dist') / n),
  };
  return { summary, results };
}

type Check = [label: string, key: Exclude<keyof SimSummary, 'scorelines'>, lo: number, hi: number, unit?: string];

/** Rentang wajar untuk laga siaran (dua babak 180 detik). Di luar rentang berarti engine perlu diperiksa. */
const CHECKS: readonly Check[] = [
  ['Gol per laga', 'goals', 1.8, 3.2], ['Tembakan per laga', 'shots', 10, 20], ['Tepat sasaran per laga', 'onTarget', 3.8, 9], ['Expected goals per laga', 'xg', 1.7, 3.4], ['Konversi tembakan', 'conversion', 11, 23, '%'],
  ['Penyelamatan kiper', 'savePct', 48, 76, '%'], ['Tembakan diblok', 'blocks', 0.8, 5], ['Umpan per laga', 'passes', 150, 260], ['Akurasi umpan', 'passAcc', 70, 88, '%'], ['Tekel menang', 'tacklesWon', 8, 26], ['Intersep', 'interceptions', 9, 28],
  ['Gocekan dicoba', 'dribbles', 6, 24], ['Umpan silang', 'crosses', 4, 16], ['Pelanggaran', 'fouls', 3, 12], ['Kartu kuning', 'yellow', 0.8, 3.2], ['Kartu merah', 'red', 0, 0.36], ['Sepak pojok', 'corners', 2, 8], ['Offside', 'offsides', 0.6, 4],
  ['Lemparan ke dalam', 'throwIns', 2, 14], ['Pergantian pemain', 'subs', 3, 10], ['Hasil seri', 'draw', 14, 37, '%'], ['Tim lebih kuat menang', 'favouriteWin', 52, 86, '%'], ['Gol sundulan', 'headerGoals', 10, 34, '%'], ['Bola hidup', 'playShare', 68, 92, '%'],
  ['Pemain yang menyentuh bola', 'touchedBall', 21, 32], ['Rating rata-rata', 'avgRating', 6.2, 7.2], ['Bola macet', 'stuck', 0, 0, ' kali'], ['Bola diam terlama', 'maxStillSec', 0, 3, ' detik'], ['Bola tak bertuan terlama', 'maxUnownedSec', 0, 12, ' detik'],
];

function report(s: SimSummary): { text: string; bad: number } {
  const f = (v: number): string => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  let bad = 0;
  const rows = CHECKS.map(([label, key, lo, hi, unit = '']) => {
    const v = s[key];
    const ok = v >= lo && v <= hi;
    if (!ok) bad++;
    return `| ${label} | ${f(v)}${unit} | ${f(lo)} sampai ${f(hi)}${unit} | ${ok ? 'wajar' : 'PERIKSA'} |`;
  });
  return {
    bad,
    text: [
      `${s.matches} laga, ${f(s.msPerMatch)} ms per laga, menang kandang ${f(s.homeWin)}%, seri ${f(s.draw)}%, menang tandang ${f(s.awayWin)}%, MOTM kiper atau bek ${f(s.motmGkDef)}%`, '',
      '| Ukuran | Hasil | Rentang wajar | Status |', '|---|---:|---|---|', ...rows, '',
      `Skor tersering: ${Object.entries(s.scorelines).slice(0, 8).map(([k, n]) => `${k} (${n}x)`).join(', ')}`,
    ].join('\n'),
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop()!)) {
  const n = Math.max(1, Number(process.argv[2]) || 100);
  console.log(`Mensimulasikan ${n} pertandingan...`);
  const { summary } = simulate(n);
  const { text, bad } = report(summary);
  console.log(`\n${text}\n`);
  const save = (flag: string, body: string): void => {
    const i = process.argv.indexOf(flag);
    if (i < 0 || !process.argv[i + 1]) return;
    mkdirSync(dirname(process.argv[i + 1]!), { recursive: true });
    writeFileSync(process.argv[i + 1]!, body);
  };
  save('--json', JSON.stringify(summary, null, 2));
  save('--md', `${text}\n`);
  // Sampel kecil terlalu berisik untuk dinilai lulus atau gagal.
  if (bad > 0 && n >= 80) {
    console.log(`${bad} ukuran di luar rentang wajar.`);
    process.exit(1);
  }
}
