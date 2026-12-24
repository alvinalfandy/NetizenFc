import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Folder proyek: naik dari dist/server atau apps/server/src sampai menemukan package.json utama. */
function findRoot(): string {
  if (process.env.NFC_ROOT) return resolve(process.env.NFC_ROOT);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const p = join(dir, 'package.json');
    if (existsSync(p) && (JSON.parse(readFileSync(p, 'utf8')) as { name?: string }).name === 'netizen-fc') return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}

/** Pembaca .env sederhana: KEY=VALUE, tanpa menimpa variabel yang sudah ada. */
function loadEnv(root: string): void {
  const f = join(root, '.env');
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^(['"])(.*)\1$/, '$2');
  }
}

const num = (k: string, d: number, lo: number, hi: number): number => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && process.env[k] !== undefined && process.env[k] !== '' ? Math.min(hi, Math.max(lo, v)) : d;
};

export interface AppConfig {
  root: string;
  dataDir: string;
  dbPath: string;
  backupDir: string;
  logDir: string;
  webDir: string;
  assetsDir: string;
  host: string;
  port: number;
  /** Token wajib bila server dibuka di luar localhost. */
  adminToken: string;
  workers: number;
  /** Jumlah klub liga (20 penuh, 6/8/10 untuk uji cepat). */
  leagueSize: number;
  worldSeed: string;
  /** Pengali durasi adegan non-pertandingan, untuk uji. */
  sceneScale: number;
  autoBackupHours: number;
}

export function loadConfig(): AppConfig {
  const root = findRoot();
  loadEnv(root);
  const path = (k: string, d: string): string => {
    const v = process.env[k] || d;
    return isAbsolute(v) ? v : join(root, v);
  };
  const dataDir = path('NFC_DATA_DIR', 'data');
  const size = num('NFC_LEAGUE_SIZE', 20, 4, 20);
  return {
    root,
    dataDir,
    dbPath: path('NFC_DB', join(dataDir, 'netizenfc.db')),
    backupDir: join(dataDir, 'backups'),
    logDir: join(dataDir, 'logs'),
    webDir: path('NFC_WEB_DIR', 'dist/web'),
    assetsDir: join(root, 'assets'),
    host: process.env.NFC_HOST || '127.0.0.1',
    port: num('NFC_PORT', 4310, 1, 65535),
    adminToken: process.env.NFC_ADMIN_TOKEN || '',
    workers: num('NFC_WORKERS', Math.max(1, Math.min(3, cpus().length - 1)), 1, 16),
    leagueSize: size - (size % 2),
    worldSeed: process.env.NFC_WORLD_SEED || 'netizen-fc',
    sceneScale: num('NFC_SCENE_SCALE', 1, 0.02, 5),
    autoBackupHours: num('NFC_BACKUP_HOURS', 6, 0, 168),
  };
}
