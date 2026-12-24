/** Menyalakan server, menunggu siap, membuka layar siaran dan dashboard, dan memulai ulang bila diminta. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { banner, DATA_DIR, openUrl, pages, ROOT, runningServer, SERVER_ENTRY, sleep } from './lib/runtime.mjs';

const RESTART = 75;
const noOpen = process.argv.includes('--no-open');

const old = await runningServer();
if (old) {
  console.log('Game sudah berjalan sebelumnya. Membuka halamannya.');
  banner(old.port);
  if (!noOpen) {
    openUrl(pages(old.port).broadcast);
    openUrl(pages(old.port).admin);
  }
  process.exit(0);
}
if (!existsSync(SERVER_ENTRY) || !existsSync(join(ROOT, 'dist', 'web', 'broadcast', 'index.html'))) {
  console.error('Berkas game di folder dist belum lengkap. Jalankan "npm install" lalu "npm run build", atau salin ulang folder proyek.');
  process.exit(1);
}

// Ctrl+C diterima juga oleh server; peluncur menunggu sampai server selesai menyimpan data.
process.on('SIGINT', () => undefined);
process.on('SIGTERM', () => undefined);
process.on('SIGHUP', () => undefined);

let first = true;
for (;;) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', SERVER_ENTRY], { cwd: ROOT, stdio: 'inherit' });
  const done = new Promise((r) => child.once('exit', (code, sig) => r(code ?? (sig ? 0 : 1))));
  let info = null;
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    info = await runningServer();
    if (info && info.pid === child.pid) break;
    info = null;
    await sleep(150);
  }
  if (info) {
    banner(info.port);
    if (first && !noOpen) {
      openUrl(pages(info.port).broadcast);
      openUrl(pages(info.port).admin);
    }
    first = false;
  }
  const code = await done;
  if (code === RESTART) {
    console.log('Memulai ulang dengan dunia baru...');
    await sleep(400);
    continue;
  }
  if (code !== 0) console.error(`\nServer berhenti dengan kode ${code}. Catatan lengkap ada di ${join(DATA_DIR, 'logs', 'server.log')}`);
  process.exit(code);
}
