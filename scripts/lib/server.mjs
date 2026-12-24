/** Menyalakan server NETIZEN FC terpisah untuk uji: folder data sementara dan port bebas. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const freePort = () => new Promise((res) => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => res(port));
  });
});

export async function startServer(env = {}) {
  const entry = join(ROOT, 'dist', 'server', 'index.js');
  if (!existsSync(entry)) throw new Error('dist/ belum ada. Jalankan: npm run build');
  const dir = mkdtempSync(join(tmpdir(), 'nfc-check-'));
  const port = await freePort();
  let log = '';
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', entry], { cwd: ROOT, env: { ...process.env, NFC_DATA_DIR: dir, NFC_PORT: String(port), NFC_ADMIN_TOKEN: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [proc.stdout, proc.stderr]) s.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  const api = {
    base, port, pid: proc.pid, dir,
    log: () => log,
    get: async (p) => (await fetch(base + p)).json(),
    post: (p, b = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }),
    async until(f, ms = 60_000, what = 'kondisi') {
      const t = Date.now();
      for (;;) {
        const v = await Promise.resolve().then(f).catch(() => null);
        if (v) return v;
        if (Date.now() - t > ms) throw new Error(`Waktu habis menunggu ${what}`);
        await sleep(150);
      }
    },
    async stop() {
      proc.kill();
      await new Promise((r) => (proc.exitCode !== null || proc.signalCode ? r() : proc.once('exit', r)));
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
  await api.until(async () => (await api.get('/api/health')).ok, 20_000, 'server menyala');
  return api;
}
