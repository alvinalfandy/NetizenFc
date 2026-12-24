import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { SimulatedChatProvider, TikTokChatProvider } from '@nfc/chat-adapter';
import { Db, Repo } from '@nfc/database';
import { loadConfig } from './config.ts';
import { ChatService } from './live/chat-service.ts';
import { Director } from './live/director.ts';
import { Logger } from './logger.ts';
import { MatchPool } from './match/pool.ts';
import { Metrics } from './metrics.ts';
import { registerApi } from './net/api.ts';
import { Http, isLoopback } from './net/http.ts';
import { Hubs } from './net/ws.ts';
import { World } from './world/world.ts';

/** Port bebas? Diperiksa sebelum database dibuka, supaya server kedua tidak pernah menyentuh data. */
function portFree(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const s = createServer();
    s.once('error', () => resolve(false));
    s.listen(port, host, () => s.close(() => resolve(true)));
  });
}

/** Port server lain yang masih hidup dan memakai folder data yang sama, atau null. */
async function otherInstance(pidFile: string): Promise<number | null> {
  try {
    const r = JSON.parse(readFileSync(pidFile, 'utf8')) as { port: number; instance: string };
    const h = (await (await fetch(`http://127.0.0.1:${r.port}/api/health`, { signal: AbortSignal.timeout(1500) })).json()) as { instance?: string };
    return h.instance === r.instance ? r.port : null;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  mkdirSync(cfg.dataDir, { recursive: true });
  const log = new Logger(cfg.logDir);
  if (!isLoopback(cfg.host) && !cfg.adminToken) {
    log.error('boot', 'NFC_HOST dibuka ke jaringan tanpa NFC_ADMIN_TOKEN. Isi token di .env lalu coba lagi.');
    log.close();
    process.exit(2);
  }

  const pidFile = join(cfg.dataDir, 'server.json');
  const busy = await otherInstance(pidFile);
  const taken = busy === null && !(await portFree(cfg.port, cfg.host));
  if (busy !== null || taken) {
    log.error('boot', busy !== null ? `Folder data ini sedang dipakai server lain di port ${busy}.` : `Port ${cfg.port} sudah dipakai. Jalankan STOP-NETIZEN-FC.bat atau ganti NFC_PORT di file .env.`);
    log.close();
    process.exit(3);
  }

  let db = new Db(cfg.dbPath);
  let repo = new Repo(db);
  let world = new World(repo, log, cfg);
  world.boot();

  const pool = new MatchPool(cfg.workers, log);
  const http = new Http(cfg, log);
  const hubs = new Hubs(http.server, (req) => http.allowSocket(req));
  const director = new Director(world, pool, log, cfg, hubs);
  const sim = new SimulatedChatProvider();
  const chat = new ChatService(world, director, [sim, new TikTokChatProvider()], log);
  const metrics = new Metrics(() => director.tickTimes, () => hubs.clients, cfg.dbPath);

  const shutdownKey = randomBytes(16).toString('hex');
  let stopping = false;
  let backupTimer: NodeJS.Timeout | null = null;

  const shutdown = async (why: string, code = 0): Promise<void> => {
    if (stopping) return;
    stopping = true;
    log.info('boot', `Berhenti: ${why}`);
    const force = setTimeout(() => process.exit(1), 8000);
    force.unref();
    if (backupTimer) clearInterval(backupTimer);
    await chat.stop();
    director.stop();
    metrics.stop();
    hubs.close();
    await pool.close();
    http.server.closeAllConnections();
    await new Promise<void>((r) => http.server.close(() => r()));
    db.close();
    rmSync(pidFile, { force: true });
    log.info('boot', 'Semua data tersimpan. Sampai jumpa!');
    log.close();
    process.exit(code);
  };

  /** Reset hanya lewat konfirmasi eksplisit di dashboard; cadangan selalu dibuat lebih dulu. */
  const reset = async (): Promise<void> => {
    const f = await db.backupTo(cfg.backupDir, 20);
    log.warn('admin', `Reset database. Cadangan: ${f}`);
    director.stop();
    db.close();
    for (const s of ['', '-wal', '-shm']) rmSync(`${cfg.dbPath}${s}`, { force: true });
    log.warn('admin', 'Server dimulai ulang dengan dunia baru');
    db = new Db(cfg.dbPath);
    repo = new Repo(db);
    world = new World(repo, log, cfg);
    world.boot();
    db.close();
    // Proses baru dimulai oleh skrip START; keluar dengan kode khusus.
    setTimeout(() => {
      rmSync(pidFile, { force: true });
      log.close();
      process.exit(75);
    }, 300);
  };

  registerApi({ http, world, director, chat, sim, metrics, pool, log, backupDir: cfg.backupDir, shutdownKey, shutdown: (w) => void shutdown(w), reset });
  http.mount('/assets/', cfg.assetsDir);
  http.mount('/', cfg.webDir, false);
  http.mount('/admin/', join(cfg.webDir, 'admin'), true);
  http.mount('/broadcast/', join(cfg.webDir, 'broadcast'), true);

  hubs.onHello = () => ({ t: 'state', s: director.snapshot() });
  hubs.onHelloFrame = () => director.lastFrame();
  hubs.onAdminHello = () => ({ t: 'hello', status: director.status(), logs: log.recent(120), chat: chat.log.slice(-100), metrics: metrics.history.slice(-120) });
  hubs.onPerf = (id, p) => metrics.perf.set(id, p);
  log.onEntry = (e) => hubs.sendAdmin({ t: 'log', e });
  chat.onLog = (e) => hubs.sendAdmin({ t: 'chat', e });
  metrics.onSample = (s) => hubs.sendAdmin({ t: 'metrics', s, perf: [...metrics.perf.values()], status: director.status(), queue: chat.queue.stats() });

  await new Promise<void>((resolve, reject) => {
    http.server.once('error', reject);
    http.server.listen(cfg.port, cfg.host, () => resolve());
  }).catch((err: NodeJS.ErrnoException) => {
    log.error('boot', `Tidak bisa membuka port ${cfg.port}: ${err.message}`);
    db.close();
    log.close();
    process.exit(3);
  });
  writeFileSync(pidFile, JSON.stringify({ pid: process.pid, port: cfg.port, instance: director.instanceId, key: shutdownKey, startedAt: Date.now() }, null, 2));

  metrics.start();
  director.start();
  await chat.start();
  if (cfg.autoBackupHours > 0) {
    backupTimer = setInterval(() => {
      db.backupTo(cfg.backupDir).then((f) => log.info('backup', f)).catch((e) => log.error('backup', 'Gagal membuat cadangan', e));
    }, cfg.autoBackupHours * 3600_000);
    backupTimer.unref();
  }

  const base = `http://localhost:${cfg.port}`;
  log.info('boot', `Broadcast       ${base}/broadcast/`);
  log.info('boot', `Admin           ${base}/admin/`);
  log.info('boot', `Chat simulator  ${base}/admin/#/chat`);
  log.info('boot', `Statistik laga  ${base}/admin/#/statistik`);
  if (!existsSync(join(cfg.webDir, 'broadcast', 'index.html'))) log.warn('boot', 'Berkas web belum dibangun. Jalankan: npm run build');

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGHUP', () => void shutdown('SIGHUP'));
  process.on('uncaughtException', (err) => {
    log.error('fatal', 'Galat tak tertangani', err);
    void shutdown('Galat fatal', 1);
  });
  process.on('unhandledRejection', (err) => log.error('promise', 'Promise ditolak tanpa penanganan', err));
}

void main();
