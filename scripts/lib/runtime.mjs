/** Fungsi bersama untuk skrip START, STOP, dan OPEN. Hanya memakai modul bawaan Node.js. */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SERVER_ENTRY = join(ROOT, 'dist', 'server', 'index.js');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function envFile() {
  const f = join(ROOT, '.env');
  const out = {};
  if (existsSync(f)) {
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return out;
}
const env = { ...envFile(), ...process.env };
const data = env.NFC_DATA_DIR || 'data';
export const DATA_DIR = isAbsolute(data) ? data : join(ROOT, data);
const INFO = join(DATA_DIR, 'server.json');

/** Catatan server terakhir: pid, port, instance, dan kunci berhenti. */
export function readInfo() {
  try {
    return JSON.parse(readFileSync(INFO, 'utf8'));
  } catch {
    return null;
  }
}

/** Server milik folder ini yang benar-benar hidup, dibuktikan lewat instance id, bukan hanya nomor port. */
export async function runningServer() {
  const i = readInfo();
  if (!i) return null;
  try {
    const h = await (await fetch(`http://127.0.0.1:${i.port}/api/health`, { signal: AbortSignal.timeout(1500) })).json();
    return h.app === 'netizen-fc' && h.instance === i.instance ? i : null;
  } catch {
    return null;
  }
}

export const pages = (port) => ({
  broadcast: `http://localhost:${port}/broadcast/`,
  admin: `http://localhost:${port}/admin/`,
  chat: `http://localhost:${port}/admin/#/chat`,
  statistik: `http://localhost:${port}/admin/#/statistik`,
  performa: `http://localhost:${port}/broadcast/bench.html`,
  obs: `http://localhost:${port}/broadcast/?obs=1`,
});

export function openUrl(url) {
  if (process.env.NFC_NO_OPEN) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url.replace(/&/g, '^&')]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: process.platform === 'win32' });
  c.on('error', () => console.log(`Buka sendiri alamat ini di browser: ${url}`));
  c.unref();
}

export function banner(port) {
  const p = pages(port);
  console.log(`
  ==============================================================
   NETIZEN FC sudah berjalan

   Layar siaran      ${p.broadcast}
   Dashboard admin   ${p.admin}
   Simulator chat    ${p.chat}
   Statistik laga    ${p.statistik}
   Uji performa      ${p.performa}
   Untuk OBS         ${p.obs}

   Biarkan jendela ini terbuka selama game berjalan.
   Untuk berhenti: STOP-NETIZEN-FC.bat, atau tekan Ctrl+C di sini.
  ==============================================================
`);
}

/** Baris perintah sebuah proses, untuk memastikan proses itu milik proyek ini sebelum dihentikan. */
export function commandLine(pid) {
  try {
    if (process.platform === 'win32') {
      return execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { windowsHide: true }).toString().trim();
    }
    if (process.platform === 'linux') return readFileSync(`/proc/${Number(pid)}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
    return execFileSync('ps', ['-o', 'command=', '-p', String(Number(pid))]).toString().trim();
  } catch {
    return '';
  }
}

export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}
