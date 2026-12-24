import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSchemaSql, Db, MIGRATIONS, Repo, TABLES } from '@nfc/database';
import { MatchEngine } from '@nfc/match-engine';
import { evaluateNeeds, runTransferWindow, SQUAD_MAX } from '@nfc/transfer-system';
import { Rng } from '@nfc/shared';
import { type AppConfig, loadConfig } from '../apps/server/src/config.ts';
import { Logger } from '../apps/server/src/logger.ts';
import { World } from '../apps/server/src/world/world.ts';

const dir = mkdtempSync(join(tmpdir(), 'nfc-world-'));
const cfg: AppConfig = { ...loadConfig(), dataDir: dir, dbPath: join(dir, 'uji.db'), backupDir: join(dir, 'backups'), logDir: join(dir, 'logs'), leagueSize: 4, worldSeed: 'uji' };
const log = new Logger(cfg.logDir, true);
let db!: Db;
let world!: World;

function open(): void {
  db = new Db(cfg.dbPath);
  world = new World(new Repo(db), log, cfg);
  world.boot();
}
const joinAs = (id: string, name = id, position = 'ST'): ReturnType<World['register']> => world.register({ platform: 'simulated', platformUserId: id, username: name, position, at: Date.now(), onAir: [] });

/** Mainkan seluruh laga matchday ini dengan engine asli lalu simpan. */
function playMatchday(): void {
  for (const f of world.todays().filter((x) => x.status !== 'finished')) {
    const c = world.fixtureConfig(f);
    const r = new MatchEngine(c, { record: false }).runToEnd();
    world.commitMatch(c, r, { kind: 'league', fixture: f, featured: false, homeClub: f.homeId, awayClub: f.awayId });
  }
}

beforeAll(open);
afterAll(() => {
  db.close();
  log.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe('dunia awal', () => {
  it('20 klub dengan skuad lengkap, migrasi tercatat, dan bisa direproduksi dari seed', () => {
    expect(world.clubs.size).toBe(20);
    for (const c of world.clubs.values()) expect(world.squad(c.id).length).toBeGreaterThanOrEqual(22);
    expect(db.version()).toBe(MIGRATIONS.length);
    expect(db.integrity()).toBe(true);
    const d2 = new Db(':memory:');
    const w2 = new World(new Repo(d2), log, cfg);
    w2.boot();
    expect([...w2.players.keys()].sort()).toEqual([...world.players.keys()].sort());
    d2.close();
  });

  it('skema tersedia untuk SQLite dan PostgreSQL dari satu definisi', () => {
    const pg = createSchemaSql('postgres').join('\n');
    const lite = createSchemaSql('sqlite').join('\n');
    for (const t of TABLES) {
      expect(pg).toContain(t.name);
      expect(lite).toContain(t.name);
    }
    expect(pg).toMatch(/JSONB/i);
    expect(lite).not.toMatch(/JSONB/i);
  });
});

describe('pendaftaran penonton', () => {
  it('!join membuat pemain permanen di klub liga', () => {
    const r = joinAs('andi', 'Andi', 'GK');
    expect(r.created).toBe(true);
    expect(r.player).toMatchObject({ isViewer: true, displayName: 'Andi', position: 'GK' });
    expect(world.season.clubIds).toContain(r.player.clubId);
    expect(world.repo.player(r.player.id)?.displayName).toBe('Andi');
  });

  it('join kedua mengembalikan pemain yang sama, bukan pemain baru', () => {
    const a = joinAs('siti', 'Siti', 'CM');
    const b = joinAs('siti', 'Siti Ganti Nama', 'ST');
    expect(b.created).toBe(false);
    expect(b.player.id).toBe(a.player.id);
    expect(b.player.position).toBe('CM');
    expect(world.viewers().filter((p) => p.displayName === 'Siti').length).toBe(1);
  });

  it('posisi asal ditolak, tanpa posisi diberi posisi yang dibutuhkan', () => {
    expect(() => joinAs('ngawur', 'Ngawur', 'PRESIDEN')).toThrow(/tidak dikenal/);
    expect(joinAs('bebas', 'Bebas', '').created).toBe(true);
  });

  it('pemain tersebar rata antar klub', () => {
    for (let i = 0; i < 60; i++) joinAs(`rata-${i}`, `Rata ${i}`, ['ST', 'CM', 'CB', 'LW'][i % 4]!);
    const n = world.season.clubIds.map((c) => world.squad(c).filter((p) => p.isViewer).length);
    expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(4);
  });
});

describe('hasil laga dan penyimpanan', () => {
  it('hasil laga tersimpan sekali saja walau disimpan berulang', () => {
    const f = world.todays()[0]!;
    const c = world.fixtureConfig(f);
    const r = new MatchEngine(c, { record: false }).runToEnd();
    const meta = { kind: 'league' as const, fixture: f, featured: true, homeClub: f.homeId, awayClub: f.awayId };
    const one = world.commitMatch(c, r, meta);
    const apps = world.players.get(r.players[0]!.playerId)!.appearances;
    const rows = db.all('SELECT COUNT(*) AS n FROM player_match_stats')[0]!.n;
    const two = world.commitMatch(c, r, meta);
    expect(one.fresh).toBe(true);
    expect(two.fresh).toBe(false);
    expect(world.players.get(r.players[0]!.playerId)!.appearances).toBe(apps);
    expect(db.all('SELECT COUNT(*) AS n FROM player_match_stats')[0]!.n).toBe(rows);
    expect(world.standings().reduce((s, x) => s + x.played, 0)).toBe(2);
  });

  it('momen penting pemain penonton menjadi berita, sekali saja per laga', () => {
    // Dunia tersendiri di memori: laga rekaan ini tidak boleh mencemari klasemen dunia uji utama.
    const d = new Db(':memory:');
    const w = new World(new Repo(d), log, cfg);
    w.boot();
    const { player } = w.register({ platform: 'simulated', platformUserId: 'bintang', username: 'Bintang', position: 'ST', at: Date.now(), onAir: [] });
    const f = w.todays().find((x) => x.homeId === player.clubId || x.awayId === player.clubId)!;
    const c = w.fixtureConfig(f);
    const r = new MatchEngine(c, { record: false }).runToEnd();
    const side = f.homeId === player.clubId ? 0 : 1;
    const mate = r.players.find((s) => s.side === side && s.minutes > 60 && s.position !== 'GK' && s.playerId !== player.id)!;
    // Pinjam baris statistik rekan setim: yang diuji adalah pemberitaan, bukan engine.
    const crafted = { ...r, players: [{ ...mate, playerId: player.id, name: 'Bintang', goals: 3 }] };
    const meta = { kind: 'league' as const, fixture: f, featured: false, homeClub: f.homeId, awayClub: f.awayId };
    expect(w.commitMatch(c, crafted, meta).headlines.map((h) => h.title)).toEqual(expect.arrayContaining(['Hattrick', 'Gol perdana']));
    expect(w.commitMatch(c, crafted, meta).headlines).toEqual([]);
    expect(w.repo.news(50).filter((n) => n.kind === 'milestone' && n.text.startsWith('Hattrick: Bintang'))).toHaveLength(1);
    d.close();
  });

  it('server ditutup lalu dibuka lagi: pemain, atribut, klasemen, dan jadwal tetap sama', () => {
    playMatchday();
    const before = { table: world.standings(), players: [...world.players.values()].map((p) => [p.id, p.overall, p.appearances, p.clubId, p.attributes.finishing]), season: world.season, done: world.fixtures.filter((f) => f.status === 'finished').length };
    db.close();
    open();
    expect(world.standings()).toEqual(before.table);
    expect(new Map(world.players.size ? [...world.players.values()].map((p) => [p.id, [p.id, p.overall, p.appearances, p.clubId, p.attributes.finishing]]) : [])).toEqual(new Map(before.players.map((p) => [p[0], p])));
    expect(world.season).toEqual(before.season);
    expect(world.fixtures.filter((f) => f.status === 'finished').length).toBe(before.done);
  });

  it('transaksi yang gagal dibatalkan seluruhnya', () => {
    const n = world.repo.viewerCount();
    expect(() => db.tx(() => {
      joinAs('gagal', 'Gagal', 'ST');
      throw new Error('listrik padam');
    })).toThrow('listrik padam');
    expect(world.repo.viewerCount()).toBe(n);
    world.reload();
    expect(world.viewers().some((p) => p.displayName === 'Gagal')).toBe(false);
  });

  it('transaksi bersarang: bagian dalam yang gagal tidak merusak bagian luar', () => {
    db.tx(() => {
      world.repo.setSetting('luar', 1);
      expect(() => db.tx(() => {
        world.repo.setSetting('dalam', 1);
        throw new Error('gagal');
      })).toThrow('gagal');
    });
    expect(world.repo.getSetting('luar')).toBe(1);
    expect(world.repo.getSetting('dalam')).toBeNull();
  });

  it('event chat yang sama tidak diproses dua kali, juga setelah restart', () => {
    expect(world.repo.markProcessed('simulated:abc', 1)).toBe(true);
    expect(world.repo.markProcessed('simulated:abc', 2)).toBe(false);
    db.close();
    open();
    expect(world.repo.markProcessed('simulated:abc', 3)).toBe(false);
  });

  it('cadangan bisa dibuka dan berisi data yang sama', async () => {
    const f = await db.backupTo(cfg.backupDir);
    const b = new Db(f);
    expect(b.integrity()).toBe(true);
    expect(new Repo(b).viewerCount()).toBe(world.repo.viewerCount());
    b.close();
  });
});

describe('transfer', () => {
  it('bursa tidak menggandakan pemain, menguras kas, atau melampaui batas skuad', () => {
    const clubs = [...world.clubs.values()].map((c) => ({ ...c }));
    const players = [...world.players.values()].map((p) => ({ ...p, contractUntilSeason: world.season.id + 1 }));
    let total = 0;
    for (let i = 0; i < 12; i++) {
      const deals = runTransferWindow({ season: world.season.id, clubs, players, form: new Map() }, new Rng(`bursa-${i}`), { maxDeals: 10, loans: true });
      total += deals.length;
      expect(new Set(deals.map((d) => d.playerId)).size).toBe(deals.length);
      const cash = new Map(clubs.map((c) => [c.id, c.balance]));
      const size = new Map(clubs.map((c) => [c.id, players.filter((p) => p.clubId === c.id).length]));
      for (const d of deals) {
        expect(d.fromClubId).not.toBe(d.toClubId);
        expect(players.find((p) => p.id === d.playerId)!.clubId).toBe(d.fromClubId);
        expect(d.fee).toBeGreaterThanOrEqual(0);
        if (d.toClubId) {
          cash.set(d.toClubId, cash.get(d.toClubId)! - d.fee);
          size.set(d.toClubId, size.get(d.toClubId)! + 1);
        }
        if (d.fromClubId) {
          cash.set(d.fromClubId, cash.get(d.fromClubId)! + d.fee);
          size.set(d.fromClubId, size.get(d.fromClubId)! - 1);
        }
      }
      for (const [id, v] of cash) expect(v, id).toBeGreaterThanOrEqual(0);
      for (const d of deals) if (d.toClubId) expect(size.get(d.toClubId)!).toBeLessThanOrEqual(SQUAD_MAX);
    }
    expect(total).toBeGreaterThan(5);
  });

  it('klub yang kehilangan kiper menilai posisi kiper sebagai kebutuhan paling mendesak', () => {
    const c = world.club(world.season.clubIds[0]!);
    const squad = world.squad(c.id).filter((p) => p.position !== 'GK');
    expect(evaluateNeeds(c, squad)[0]!.position).toBe('GK');
  });
});

describe('satu musim penuh', () => {
  it('musim selesai, juara dan penghargaan tercatat, musim baru dibuka tanpa kehilangan pemain penonton', () => {
    const viewers = new Set(world.viewers().map((p) => p.id));
    let over = false;
    for (let guard = 0; guard < 10 && !over; guard++) {
      playMatchday();
      over = world.advanceMatchday().seasonOver;
    }
    expect(over).toBe(true);
    const table = world.standings();
    expect(table.every((r) => r.played === 6)).toBe(true);
    const s = world.endSeason();
    expect(s.view.championId).toBe(table[0]!.clubId);
    expect(s.view.awards.map((a) => a.type)).toEqual(expect.arrayContaining(['golden_boot', 'golden_glove', 'pots']));
    expect(world.season.id).toBe(2);
    expect(world.season.matchday).toBe(1);
    expect(world.fixtures.every((f) => f.status === 'scheduled')).toBe(true);
    for (const id of viewers) expect(world.players.has(id)).toBe(true);
    const grown = world.viewers().filter((p) => p.appearances > 0);
    expect(grown.length).toBeGreaterThan(20);
    const p = grown[0]!;
    expect(world.repo.career(p.id).length).toBeGreaterThan(0);
    expect(world.repo.careerTotals(p.id).apps).toBeGreaterThan(0);
    db.close();
    open();
    expect(world.season.id).toBe(2);
    expect(world.repo.seasons().find((x) => x.id === 1)!.championId).toBe(s.view.championId);
  });
});
