/** Uji ujung ke ujung: proses server sungguhan, HTTP, WebSocket, komentar serentak, dan mati mendadak. */
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BIN_FRAME, createFrame, decodeFrame, FRAME_BYTES, type ServerMessage } from '@nfc/shared';
import { WebSocket } from 'ws';

const root = join(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'nfc-server-'));
// Yang diuji adalah bundel hasil build, sama seperti yang dijalankan pengguna.
const bundle = join(dir, 'server');
const args = ['--disable-warning=ExperimentalWarning', join(bundle, 'index.js')];
let port = 0;
let proc: ChildProcess | null = null;
let out = '';

const freePort = (): Promise<number> => new Promise((res) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const p = (s.address() as { port: number }).port;
    s.close(() => res(p));
  });
});
const url = (p: string): string => `http://127.0.0.1:${port}${p}`;
const get = async <T = Record<string, unknown>>(p: string): Promise<T> => (await fetch(url(p))).json() as Promise<T>;
const post = (p: string, b: unknown = {}, h: Record<string, string> = {}): Promise<Response> => fetch(url(p), { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
async function until<T>(f: () => Promise<T | false | null | undefined>, ms = 40_000): Promise<T> {
  const t = Date.now();
  for (;;) {
    const v = await f().catch(() => null);
    if (v) return v;
    if (Date.now() - t > ms) throw new Error(`Waktu habis. Log server:\n${out.slice(-3000)}`);
    await sleep(120);
  }
}
interface Status {
  scene: { type: string };
  match: { id: string; score: [number, number]; tick: number; minute: { minute: number }; kind: string } | null;
  season: { id: number; matchday: number };
  sim: { active: boolean };
}
const status = (): Promise<Status> => get<Status>('/api/status');

async function start(): Promise<void> {
  proc = spawn(process.execPath, args, {
    cwd: root, env: { ...process.env, NFC_ROOT: root, NFC_DATA_DIR: dir, NFC_PORT: String(port), NFC_LEAGUE_SIZE: '4', NFC_SCENE_SCALE: '0.02', NFC_WORLD_SEED: 'uji-server', NFC_ADMIN_TOKEN: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout!.on('data', (d) => { out += d; });
  proc.stderr!.on('data', (d) => { out += d; });
  await until(async () => (await get<{ ok: boolean }>('/api/health')).ok);
}
const exited = (): Promise<number | null> => new Promise((r) => (proc!.exitCode !== null || proc!.signalCode !== null ? r(proc!.exitCode) : proc!.once('exit', (c) => r(c))));

beforeAll(async () => {
  execFileSync(process.execPath, [join(root, 'scripts/build-server.mjs'), bundle]);
  port = await freePort();
  await start();
});
afterAll(async () => {
  if (proc && proc.exitCode === null) {
    proc.kill('SIGKILL');
    await exited();
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe('server siaran', () => {
  it('hanya melayani localhost dan menolak permintaan lintas situs', async () => {
    expect((await fetch(url('/api/status'))).status).toBe(200);
    expect((await post('/api/match/pause', {}, { origin: 'https://jahat.example' })).status).toBe(403);
    expect((await fetch(url('/api/match/pause'), { method: 'POST', body: 'paused=1' })).status).toBeGreaterThanOrEqual(400);
    expect((await fetch(url('/api/match/pause'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{rusak' })).status).toBe(400);
    expect((await fetch(url('/assets/..%2f..%2fpackage.json'))).status).toBeGreaterThanOrEqual(400);
    expect((await post('/api/reset', { confirm: 'ya' })).status).toBe(400);
    expect((await post('/api/system/shutdown', { key: 'tebak' })).status).toBe(403);
  });

  it('layar menerima state lengkap lalu frame biner yang berurutan', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/broadcast`);
    const texts: ServerMessage[] = [];
    const ticks: number[] = [];
    let moved = 0;
    let bx = 0;
    ws.on('message', (d: Buffer, bin: boolean) => {
      if (!bin) texts.push(JSON.parse(String(d)) as ServerMessage);
      else if (d[0] === BIN_FRAME) {
        expect(d.length).toBe(FRAME_BYTES + 1);
        const f = decodeFrame(new Uint8Array(d), createFrame(), 1);
        ticks.push(f.tick);
        moved += Math.abs(f.ball.x - bx);
        bx = f.ball.x;
      }
    });
    await until(async () => ticks.length > 90);
    ws.close();
    expect(texts[0]!.t).toBe('state');
    const s = (texts[0] as Extract<ServerMessage, { t: 'state' }>).s;
    expect(s.match!.home.starters.length).toBe(11);
    expect(s.table.length).toBe(4);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]! - ticks[i - 1]!).toBe(1);
    expect(moved).toBeGreaterThan(5);
  });

  it('1.000 komentar serentak diproses, pendaftar unik menjadi pemain, server tetap menanggapi', async () => {
    const t0 = Date.now();
    await post('/api/chat/burst', { count: 1000, kind: 'join' });
    const st = await until(async () => {
      const c = await get<{ queue: { size: number; accepted: number; processed: number } }>('/api/chat');
      return c.queue.size === 0 && c.queue.processed > 0 ? c : null;
    });
    const ms = Date.now() - t0;
    expect(st.queue.accepted).toBeGreaterThan(700);
    expect(ms).toBeLessThan(15_000);
    const p = await get<{ total: number; rows: { name: string }[] }>('/api/players?viewers=1&limit=200');
    expect(p.total).toBeGreaterThan(200);
    for (const r of p.rows) expect(r.name).not.toMatch(/[<>]/);
    const h = Date.now();
    await get('/api/health');
    expect(Date.now() - h).toBeLessThan(500);
  });

  it('daftar, daftar ulang, cooldown, dan teks berbahaya lewat simulator chat', async () => {
    const say = (username: string, text: string): Promise<Response> => post('/api/chat/send', { username, text });
    await say('Penguji Satu', '!join GK');
    await sleep(400);
    await say('Penguji Satu', '!join ST');
    await say('Penguji Dua', '<script>alert(1)</script>');
    await say('Penguji Satu', '!latihan refleks');
    await sleep(400);
    await say('Penguji Satu', '!latihan refleks');
    await sleep(500);
    const { log } = await get<{ log: { username: string; text: string; outcome: string; reply: string }[] }>('/api/chat');
    const mine = log.filter((l) => l.username === 'Penguji Satu');
    expect(mine.map((l) => l.outcome)).toEqual(['ok', expect.stringMatching(/rejected|cooldown/), 'ok', 'cooldown']);
    expect(log.find((l) => l.username === 'Penguji Dua')!.outcome).toBe('chat');
    const p = await get<{ total: number; rows: { id: string; position: string }[] }>('/api/players?q=Penguji%20Satu');
    expect(p.total).toBe(1);
    expect(p.rows[0]!.position).toBe('GK');
  });

  it('gift hanya hiasan: mati secara bawaan, dan saat dinyalakan pun atribut pemain tidak berubah', async () => {
    const find = async (): Promise<Record<string, unknown>> => {
      const { rows } = await get<{ rows: { id: string }[] }>('/api/players?q=Penguji%20Satu');
      const { attributes, overall, potential, xp } = await get(`/api/players/${rows[0]!.id}`);
      return { attributes, overall, potential, xp };
    };
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/broadcast`);
    const got: ServerMessage[] = [];
    ws.on('message', (d: Buffer, bin: boolean) => { if (!bin) got.push(JSON.parse(String(d)) as ServerMessage); });
    await until(async () => got.length > 0);
    await post('/api/match/pause', { paused: true });
    const before = await find();
    expect((await get<{ broadcast: { supporterFx: boolean; boards: string[] } }>('/api/settings')).broadcast).toMatchObject({ supporterFx: false, boards: [] });
    await post('/api/chat/send', { username: 'Penguji Satu', kind: 'gift', gift: 'Bola Emas', count: 999 });
    await until(async () => got.some((m) => m.t === 'toast'));
    await sleep(400);
    const spotlit = (): boolean => got.some((m) => m.t === 'patch' && (m.p.spotlight ?? []).includes('Penguji Satu'));
    expect(got.some((m) => (m.t === 'stage' && m.item.kind === 'thanks') || (m.t === 'fx' && m.kind === 'confetti'))).toBe(false);
    expect(spotlit()).toBe(false);

    await post('/api/settings', { supporterFx: true, boards: ['Warung <b>Bu Tini</b>', '', 'x'.repeat(90)] });
    await post('/api/chat/send', { username: 'Penguji Satu', kind: 'gift', gift: 'Mawar', count: 1 });
    await until(async () => spotlit() && got.some((m) => m.t === 'fx' && m.kind === 'confetti'));
    expect(await find()).toEqual(before);
    const { boards } = (await get<{ broadcast: { boards: string[] } }>('/api/settings')).broadcast;
    expect(boards).toHaveLength(2);
    for (const b of boards) expect(b.length <= 24 && !/[<>]/.test(b)).toBe(true);

    expect((await post('/api/announce', { title: ' ' })).status).toBe(400);
    expect((await post('/api/announce', { title: 'Final malam ini', text: 'Mulai pukul 20.00' })).status).toBe(200);
    await post('/api/match/pause', { paused: false });
    await until(async () => got.some((m) => m.t === 'stage' && m.item.kind === 'news' && m.item.tag === 'Pengumuman'));
    await post('/api/settings', { supporterFx: false, boards: [] });
    ws.close();
  });

  it('mati mendadak di tengah laga (kill -9) lalu hidup lagi: laga lanjut dari titik yang sama', async () => {
    await post('/api/match/speed', { mode: 'fast8' });
    const before = await until(async () => {
      const s = await status();
      return s.scene.type === 'live' && s.match && s.match.minute.minute >= 20 && s.match.minute.minute < 40 ? s : null;
    });
    await sleep(2300);
    proc!.kill('SIGKILL');
    await exited();
    await start();
    const after = await until(async () => {
      const s = await status();
      return s.match ? s : null;
    });
    // Posisi disimpan tiap 2 detik, jadi paling banyak beberapa detik permainan yang diulang.
    if (after.match!.id === before.match!.id) expect(after.match!.tick).toBeGreaterThan(before.match!.tick * 0.5);
    expect(out).toMatch(/Melanjutkan .* dari tick \d+/);
  });

  it('laga selesai, hasil tersimpan, laga berikutnya mulai sendiri, tanpa hasil ganda', async () => {
    await post('/api/match/speed', { mode: 'max' });
    const first = (await status()).match!.id;
    const later = await until(async () => {
      const s = await status();
      return s.match && s.match.id !== first && s.season.matchday >= 3 ? s : null;
    }, 90_000);
    await post('/api/match/speed', { mode: 'broadcast' });
    expect(later.match!.id).not.toBe(first);
    const m = await get<{ id: string; fixtureId: string | null }[]>('/api/matches?limit=200');
    expect(m.map((x) => x.id)).toContain(first);
    expect(new Set(m.map((x) => x.id)).size).toBe(m.length);
    const fx = m.map((x) => x.fixtureId).filter(Boolean);
    expect(new Set(fx).size).toBe(fx.length);
    const { rows } = await get<{ rows: { played: number }[] }>('/api/table');
    expect(Math.max(...rows.map((r) => r.played)) - Math.min(...rows.map((r) => r.played))).toBeLessThanOrEqual(1);
  });

  it('laga persahabatan pilihan admin memakai formasi yang diminta', async () => {
    await post('/api/match/exhibition', { home: 'papua-stars', away: 'bali-ocean', hf: '3-5-2', af: '4-4-2' });
    const s = await until(async () => {
      const x = await status();
      return x.match?.kind === 'exhibition' ? (x as Status & { match: { formations: string[] } }) : null;
    });
    expect(s.match.formations).toEqual(['3-5-2', '4-4-2']);
    expect((await post('/api/match/exhibition', { home: 'papua-stars', away: 'papua-stars' })).status).toBe(400);
  });

  it('simulasi satu matchday lalu satu musim penuh', async () => {
    const a = await status();
    expect((await post('/api/sim/matchday')).status).toBe(200);
    await until(async () => !(await status()).sim.active);
    const b = await status();
    expect(b.season.id * 100 + b.season.matchday).toBeGreaterThan(a.season.id * 100 + a.season.matchday);
    expect((await post('/api/sim/season')).status).toBe(200);
    await until(async () => !(await status()).sim.active, 90_000);
    const c = await status();
    expect(c.season.id).toBe(b.season.id + 1);
    const aw = await get<{ seasons: { id: number; champion: { id: string } | null }[] }>('/api/awards');
    expect(aw.seasons.find((s) => s.id === b.season.id)!.champion).not.toBeNull();
  });

  it('berhenti rapi lewat kunci di server.json, folder data bebas dipakai lagi', async () => {
    const f = JSON.parse(readFileSync(join(dir, 'server.json'), 'utf8')) as { key: string; pid: number };
    expect((await post('/api/system/shutdown', { key: f.key })).status).toBe(200);
    expect(await exited()).toBe(0);
    await start();
    expect((await get<{ ok: boolean }>('/api/health')).ok).toBe(true);
  });

  it('server kedua dengan folder data yang sama menolak jalan', async () => {
    const other = spawn(process.execPath, args, {
      cwd: root, env: { ...process.env, NFC_ROOT: root, NFC_DATA_DIR: dir, NFC_PORT: String(await freePort()) }, stdio: 'ignore',
    });
    expect(await new Promise((r) => other.once('exit', r))).toBe(3);
    expect((await get<{ ok: boolean }>('/api/health')).ok).toBe(true);
  });

  it('reset butuh kalimat konfirmasi, membuat cadangan dulu, lalu keluar dengan kode 75 untuk dimulai ulang', async () => {
    const r = await post('/api/reset', { confirm: 'HAPUS SEMUA DATA' });
    expect(r.status).toBe(200);
    expect(await exited()).toBe(75);
    await start();
    expect((await get<{ total: number }>('/api/players?viewers=1')).total).toBe(0);
    expect((await get<unknown[]>('/api/backups')).length).toBeGreaterThan(0);
  });
});
