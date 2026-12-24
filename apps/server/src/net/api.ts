import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SimulatedChatProvider, SimulatedKind } from '@nfc/chat-adapter';
import { rolesFor } from '@nfc/career-system';
import type { MatchKind } from '@nfc/database';
import {
  ATTRIBUTE_KEYS, type AwardType, AWARD_LABELS, BOARD_SLOTS, type BroadcastSettings, type CareerConfig, clamp, cleanBoard, computeOverall, DEFAULT_SETTINGS, isFormation, isPlayStyle, type PlayerRecord, type Side, SQUAD_ROLE_LABELS, TRANSFER_LABELS,
} from '@nfc/shared';
import type { ChatService } from '../live/chat-service.ts';
import type { Director, SpeedMode } from '../live/director.ts';
import type { Logger } from '../logger.ts';
import type { MatchPool } from '../match/pool.ts';
import type { Metrics } from '../metrics.ts';
import type { World } from '../world/world.ts';
import { type Http, HttpError } from './http.ts';

export interface ApiDeps {
  http: Http;
  world: World;
  director: Director;
  chat: ChatService;
  sim: SimulatedChatProvider;
  metrics: Metrics;
  pool: MatchPool;
  log: Logger;
  backupDir: string;
  /** Rahasia sekali pakai di data/server.json untuk skrip STOP. */
  shutdownKey: string;
  shutdown: (why: string) => void;
  reset: () => Promise<void>;
}

const str = (v: unknown, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v: unknown, d: number, lo: number, hi: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(Math.floor(n), lo, hi) : d;
};

export const RESET_PHRASE = 'HAPUS SEMUA DATA';

export function registerApi(d: ApiDeps): void {
  const { http, world, director, chat, sim, metrics, pool } = d;
  const clubBrief = (id: string | null): { id: string; name: string; short: string } | null => {
    const c = id ? world.clubs.get(id) : undefined;
    return c ? { id: c.id, name: c.name, short: c.short } : null;
  };
  const brief = (p: PlayerRecord) => ({
    id: p.id, name: p.displayName, fullName: p.name, number: p.number, age: Math.floor(p.age * 10) / 10, position: p.position, overall: p.overall, potential: p.potential, club: clubBrief(p.clubId), isViewer: p.isViewer,
    marketValue: p.marketValue, level: p.level, fitness: Math.round(p.fitness), morale: Math.round(p.morale), injury: p.injury, suspended: p.suspendedMatches, appearances: p.appearances, waited: p.waited, role: SQUAD_ROLE_LABELS[p.squadRole], status: p.status,
  });
  const clubId = (v: unknown): string => {
    const id = str(v);
    if (!world.clubs.has(id)) throw new HttpError(404, 'Klub tidak ditemukan');
    return id;
  };

  http.on('GET /api/health', () => ({ ok: true, app: 'netizen-fc', instance: director.instanceId, pid: process.pid, uptime: Math.round(process.uptime()) }), true);
  http.on('GET /api/status', () => ({ ...director.status(), instance: director.instanceId, season: world.season, viewers: world.viewers().length, chat: { queue: chat.queue.stats(), providers: chat.status() }, clients: metrics.history.at(-1)?.clients ?? 0 }));
  http.on('GET /api/metrics', () => ({ ...metrics.summary(), history: metrics.history.slice(-180), pool: pool.stats(), counts: world.repo.counts() }));
  http.on('GET /api/logs', (c) => d.log.recent(int(c.url.searchParams.get('n'), 200, 1, 500)));

  // --- Kendali laga -------------------------------------------------------------------------------
  http.on('POST /api/match/start', () => director.startNow());
  http.on('POST /api/match/pause', (c) => director.setPaused(c.body.paused !== false));
  http.on('POST /api/match/skip', () => director.skipScene());
  http.on('POST /api/match/speed', (c) => {
    const m = str(c.body.mode) as SpeedMode;
    if (!['broadcast', 'realtime', 'fast2', 'fast4', 'fast8', 'max'].includes(m)) throw new HttpError(400, 'Mode kecepatan tidak dikenal');
    director.setSpeed(m);
  });
  http.on('POST /api/match/exhibition', (c) => {
    const home = clubId(c.body.home);
    const away = clubId(c.body.away);
    if (home === away) throw new HttpError(400, 'Pilih dua klub yang berbeda');
    const f = (k: string): string | undefined => str(c.body[k]) || undefined;
    const [hf, af, hs, as] = [f('hf'), f('af'), f('hs'), f('as')];
    return director.exhibition({ home, away, ...(hf && isFormation(hf) ? { hf } : {}), ...(af && isFormation(af) ? { af } : {}), ...(hs && isPlayStyle(hs) ? { hs } : {}), ...(as && isPlayStyle(as) ? { as } : {}) });
  });
  http.on('POST /api/match/exhibition/restart', () => director.restartExhibition());
  http.on('POST /api/match/tactics', (c) => {
    const f = str(c.body.formation);
    const s = str(c.body.style);
    director.setTactics((c.body.side === 1 ? 1 : 0) as Side, isFormation(f) ? f : undefined, isPlayStyle(s) ? s : undefined);
  });
  // Simulasi berjalan di belakang; progres dibaca lewat /api/status.
  const launch = (n: number, label: string): { started: true } => {
    if (director.sim.active) throw new HttpError(409, 'Simulasi lain sedang berjalan');
    director.simulate(n, label).catch((err) => d.log.error('sim', label, err));
    return { started: true };
  };
  http.on('POST /api/sim/match', async () => {
    director.setSpeed('max');
    await new Promise((r) => setTimeout(r, 300));
    director.skipScene();
  });
  http.on('POST /api/sim/matchday', () => launch(1, 'Simulasi satu matchday'));
  http.on('POST /api/sim/season', () => launch(world.season.totalMatchdays - world.season.matchday + 1, `Simulasi sisa ${world.season.name}`));

  // --- Data ---------------------------------------------------------------------------------------
  http.on('GET /api/players', (c) => {
    const q = c.url.searchParams;
    const limit = int(q.get('limit'), 40, 1, 200);
    const v = q.get('viewers');
    const r = world.repo.searchPlayers({
      ...(q.get('q') ? { q: q.get('q')!.slice(0, 40) } : {}), ...(q.get('club') ? { clubId: q.get('club')! } : {}), ...(v === '1' || v === '0' ? { viewers: v === '1' } : {}), ...(q.get('status') === 'retired' ? { status: 'retired' } : {}),
      sort: q.get('sort') ?? 'overall', limit, offset: int(q.get('page'), 0, 0, 100_000) * limit,
    });
    return { total: r.total, rows: r.rows.map(brief) };
  });
  http.on('GET /api/players/:id', (c) => {
    const p = world.players.get(c.params.id!) ?? world.repo.player(c.params.id!);
    if (!p) throw new HttpError(404, 'Pemain tidak ditemukan');
    return {
      ...brief(p), nationality: p.nationality, altPositions: p.altPositions, foot: p.foot, weakFoot: p.weakFoot, heightCm: p.heightCm, contractUntilSeason: p.contractUntilSeason, wage: p.wage, xp: p.xp, parentClub: clubBrief(p.parentClubId),
      wishClub: clubBrief(p.wishClubId), trainingFocus: p.trainingFocus, createdAt: p.createdAt, attributes: Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, Math.round(p.attributes[k] * 10) / 10])), overallCheck: computeOverall(p.attributes, p.position),
      season: world.repo.playerSeason(p.id, world.season.id), totals: world.repo.careerTotals(p.id), career: world.repo.career(p.id).map((r) => ({ ...r, club: clubBrief(r.clubId) })), recent: world.repo.playerRecent(p.id, 8),
      transfers: world.repo.transfers({ playerId: p.id, limit: 20 }).map((t) => ({ ...t, label: TRANSFER_LABELS[t.kind], from: clubBrief(t.fromClubId), to: clubBrief(t.toClubId) })), awards: world.repo.awards({ playerId: p.id, limit: 60 }).map((a) => ({ ...a, label: AWARD_LABELS[a.type] })),
    };
  });
  http.on('POST /api/players/:id/moderate', (c) => {
    const p = world.players.get(c.params.id!);
    if (!p?.userId) throw new HttpError(404, 'Pemain penonton tidak ditemukan');
    if (typeof c.body.name === 'string') {
      const r = world.moderation.displayName(c.body.name, p.userId);
      if (!r.ok) throw new HttpError(400, `Nama ditolak: ${r.reason}`);
      p.displayName = r.text;
      p.name = r.text;
      world.repo.savePlayer(p);
    }
    if (typeof c.body.banned === 'boolean') world.repo.setBanned(p.userId, c.body.banned);
    return brief(p);
  });
  http.on('GET /api/clubs', () => {
    const t = new Map(world.standings().map((r) => [r.clubId, r]));
    return [...world.clubs.values()].map((c) => {
      const sq = world.squad(c.id);
      const top = sq.map((p) => p.overall).sort((a, b) => b - a).slice(0, 11);
      return { ...c, inLeague: world.season.clubIds.includes(c.id), rank: t.get(c.id)?.rank ?? null, points: t.get(c.id)?.points ?? 0, squad: sq.length, viewers: sq.filter((p) => p.isViewer).length, level: top.length ? Math.round(top.reduce((s, v) => s + v, 0) / top.length) : 0 };
    });
  });
  http.on('GET /api/clubs/:id', (c) => {
    const id = clubId(c.params.id);
    const sq = world.squad(id);
    const roles = rolesFor(sq);
    return { ...world.club(id), players: sq.map((p) => ({ ...brief(p), role: SQUAD_ROLE_LABELS[roles.get(p.id)!] })).sort((a, b) => b.overall - a.overall), matches: world.repo.matches({ clubId: id, limit: 10 }) };
  });
  http.on('POST /api/clubs/:id/tactics', (c) => {
    const f = str(c.body.formation);
    const s = str(c.body.style);
    return world.setClubTactics(clubId(c.params.id), isFormation(f) ? f : undefined, isPlayStyle(s) ? s : undefined);
  });
  http.on('GET /api/table', () => ({ season: world.season, rows: world.standings().map((r) => ({ ...r, club: clubBrief(r.clubId) })) }));
  http.on('GET /api/fixtures', (c) => {
    const md = int(c.url.searchParams.get('matchday'), world.season.matchday, 1, world.season.totalMatchdays);
    const res = new Map(world.results.map((m) => [m.fixtureId, m]));
    return { matchday: md, total: world.season.totalMatchdays, rows: world.fixtures.filter((f) => f.matchday === md).map((f) => ({ ...f, home: clubBrief(f.homeId), away: clubBrief(f.awayId), result: res.get(f.id) ? { home: res.get(f.id)!.homeGoals, away: res.get(f.id)!.awayGoals, matchId: res.get(f.id)!.id } : null })) };
  });
  http.on('GET /api/matches', (c) => {
    const k = c.url.searchParams.get('kind');
    return world.repo.matches({ limit: int(c.url.searchParams.get('limit'), 30, 1, 200), ...(k === 'league' || k === 'exhibition' || k === 'rookie' ? { kind: k as MatchKind } : {}), ...(c.url.searchParams.get('featured') === '1' ? { featured: true } : {}) });
  });
  http.on('GET /api/matches/:id', (c) => {
    const m = world.repo.match(c.params.id!);
    if (!m) throw new HttpError(404, 'Pertandingan tidak ditemukan');
    return { ...m, events: world.repo.matchEvents(m.id), players: world.repo.matchPlayers(m.id) };
  });
  http.on('GET /api/live', () => {
    const e = director.live?.engine;
    if (!e) return { match: null };
    const r = e.result();
    return { match: director.state.match, live: director.state.live, players: r.players.sort((a, b) => b.rating - a.rating), events: r.events.slice(-60).reverse(), names: Object.fromEntries([...director.live!.names].map(([id, n]) => [id, n.p.name])) };
  });
  http.on('GET /api/leaders', () => {
    const f = (o: 'goals' | 'assists' | 'clean_sheets' | 'avg_rating' | 'motm', n = 15, min = 1): unknown[] =>
      world.repo.seasonStats(world.season.id, o, n, min).map((s) => {
        const p = world.players.get(s.playerId) ?? world.repo.player(s.playerId);
        return { ...s, name: p?.displayName ?? '?', position: p?.position, isViewer: p?.isViewer ?? false, club: clubBrief(p?.clubId ?? s.clubId) };
      });
    return { goals: f('goals'), assists: f('assists'), cleanSheets: f('clean_sheets'), rating: f('avg_rating', 15, Math.max(1, Math.floor(world.season.matchday * 0.4))), motm: f('motm') };
  });
  http.on('GET /api/transfers', (c) => world.repo.transfers({ limit: int(c.url.searchParams.get('limit'), 80, 1, 300), kinds: ['transfer', 'free', 'loan', 'renewal'] }).map((t) => ({ ...t, label: TRANSFER_LABELS[t.kind], from: clubBrief(t.fromClubId), to: clubBrief(t.toClubId) })));
  http.on('GET /api/awards', () => {
    const types: AwardType[] = ['golden_boot', 'golden_glove', 'top_assist', 'pots', 'young_pots', 'world_player', 'mvp', 'record_transfer', 'hall_of_fame'];
    return {
      seasons: world.repo.seasons().map((s) => ({ ...s, champion: clubBrief(s.championId) })), awards: world.repo.awards({ types, limit: 400 }).map((a) => ({ ...a, label: AWARD_LABELS[a.type], club: clubBrief(a.clubId) })),
      totw: world.season.matchday > 1 ? world.teamOfTheWeek(world.season.matchday - 1).map((t) => ({ ...t, club: clubBrief(t.clubId) })) : [], recordTransfer: world.repo.recordTransfer(),
    };
  });
  http.on('GET /api/news', () => world.repo.news(60));

  // --- Pengaturan ---------------------------------------------------------------------------------
  http.on('GET /api/settings', () => ({ broadcast: director.state.settings, defaults: DEFAULT_SETTINGS, career: world.career }));
  http.on('POST /api/settings', (c) => {
    const b = c.body;
    const p: Partial<BroadcastSettings> = {};
    for (const k of ['safeTop', 'safeBottom', 'safeSide'] as const) if (b[k] !== undefined) p[k] = int(b[k], DEFAULT_SETTINGS[k], 0, k === 'safeSide' ? 160 : 700);
    for (const k of ['allNames', 'tacticalView', 'swapDirection', 'sound', 'speech', 'showFps', 'confetti', 'supporterFx'] as const) if (typeof b[k] === 'boolean') p[k] = b[k];
    if (b.volume !== undefined) p.volume = clamp(Number(b.volume) || 0, 0, 1);
    if (['auto', 'high', 'medium', 'low', 'canvas'].includes(str(b.quality))) p.quality = str(b.quality) as BroadcastSettings['quality'];
    if ([0, 24, 30, 60].includes(Number(b.maxFps))) p.maxFps = Number(b.maxFps) as BroadcastSettings['maxFps'];
    if (Array.isArray(b.boards)) p.boards = b.boards.slice(0, BOARD_SLOTS).map((t) => cleanBoard(str(t))).filter(Boolean);
    return director.updateSettings(p);
  });
  http.on('POST /api/announce', (c) => {
    const title = cleanBoard(str(c.body.title));
    const text = str(c.body.text, 120).replace(/\s+/g, ' ').trim();
    if (!title) throw new HttpError(400, 'Judul pengumuman wajib diisi');
    if (director.state.scene.type === 'idle') throw new HttpError(409, 'Layar siaran sedang jeda, tunggu laga berikutnya');
    director.cosmetic({ kind: 'announcement', title, text });
  });
  http.on('POST /api/career-config', (c) => {
    const p: Partial<CareerConfig> = {};
    const lim: Record<keyof CareerConfig, [number, number]> = { yearsPerSeason: [0.02, 2], growth: [0.1, 5], decline: [0, 5], retireAge: [30, 45], minAppearancesBeforeRetire: [0, 5000] };
    for (const k of Object.keys(lim) as (keyof CareerConfig)[]) if (c.body[k] !== undefined && Number.isFinite(Number(c.body[k]))) p[k] = clamp(Number(c.body[k]), lim[k][0], lim[k][1]);
    return world.setCareer(p);
  });

  // --- Simulator chat ------------------------------------------------------------------------------
  http.on('GET /api/chat', () => ({ log: chat.log.slice(-150), queue: chat.queue.stats(), providers: chat.status() }));
  http.on('POST /api/chat/send', (c) => {
    const u = str(c.body.username, 64).trim();
    const kind = c.body.kind === 'follow' || c.body.kind === 'gift' ? c.body.kind : 'comment';
    if (!u) throw new HttpError(400, 'Username wajib diisi');
    const e = sim.send(u, str(c.body.text, 400), kind, kind === 'gift' ? { name: str(c.body.gift, 24) || 'Mawar', count: int(c.body.count, 1, 1, 999) } : undefined);
    return { id: e.id };
  });
  http.on('POST /api/chat/burst', (c) => {
    const kind = str(c.body.kind) || 'mixed';
    if (!['join', 'profile', 'training', 'mixed', 'follow', 'gift'].includes(kind)) throw new HttpError(400, 'Jenis simulasi tidak dikenal');
    return { sent: sim.burst(int(c.body.count, 10, 1, 2000), kind as SimulatedKind) };
  });

  // --- Sistem -------------------------------------------------------------------------------------
  http.on('GET /api/backups', () => (existsSync(d.backupDir) ? readdirSync(d.backupDir).filter((f) => f.endsWith('.db')).map((f) => ({ name: f, bytes: statSync(join(d.backupDir, f)).size, at: statSync(join(d.backupDir, f)).mtimeMs })).sort((a, b) => b.at - a.at) : []));
  http.on('POST /api/backup', async () => {
    const f = await world.repo.db.backupTo(d.backupDir);
    d.log.info('backup', f);
    return { file: f, bytes: statSync(f).size };
  });
  // Hasil uji performa dari halaman /broadcast/bench.html, disimpan sebagai berkas agar bisa dibandingkan.
  const benchDir = join(d.backupDir, '..', 'benchmarks');
  http.on('GET /api/benchmarks', () => (existsSync(benchDir) ? readdirSync(benchDir).filter((f) => f.endsWith('.json')).sort().reverse().slice(0, 20).map((f) => JSON.parse(readFileSync(join(benchDir, f), 'utf8')) as unknown) : []));
  http.on('POST /api/benchmark', (c) => {
    const rows = Array.isArray(c.body.rows) ? c.body.rows.slice(0, 24) : [];
    if (rows.length === 0) throw new HttpError(400, 'Hasil benchmark kosong');
    const at = new Date();
    const doc = { at: at.toISOString(), gpu: str(c.body.gpu, 200), browser: str(c.body.browser, 200), cores: int(c.body.cores, 0, 0, 1024), screen: str(c.body.screen, 40), server: { platform: process.platform, node: process.version }, rows };
    mkdirSync(benchDir, { recursive: true });
    const file = join(benchDir, `benchmark-${at.toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, JSON.stringify(doc, null, 2));
    d.log.info('bench', `Hasil disimpan: ${file}`);
    return { file };
  });
  http.on('POST /api/reset', async (c) => {
    if (c.body.confirm !== RESET_PHRASE) throw new HttpError(400, `Ketik "${RESET_PHRASE}" untuk mengonfirmasi`);
    await d.reset();
  });
  http.on('POST /api/system/shutdown', (c) => {
    if (c.body.key !== d.shutdownKey) throw new HttpError(403, 'Kunci tidak cocok');
    setTimeout(() => d.shutdown('Diminta skrip STOP'), 50);
    return { stopping: true };
  }, true);
}
