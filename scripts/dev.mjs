// Mode pengembangan: server dimuat ulang otomatis, broadcast di :4320 dan admin di :4321 dengan hot reload.
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bin = (...p) => join(root, 'node_modules', ...p);
const kids = [];
const start = (name, args) => {
  const c = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [c.stdout, c.stderr]) s.on('data', (d) => process.stdout.write(String(d).replace(/^(?=.)/gm, `[${name}] `)));
  c.on('exit', (code) => {
    console.log(`[${name}] berhenti (${code})`);
    stop();
  });
  kids.push(c);
};
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  // Hanya proses yang dimulai skrip ini yang dihentikan.
  for (const c of kids) c.kill();
  setTimeout(() => process.exit(0), 500);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
start('server', ['--disable-warning=ExperimentalWarning', bin('tsx', 'dist', 'cli.mjs'), 'watch', 'apps/server/src/index.ts']);
start('broadcast', [bin('vite', 'bin', 'vite.js'), '-c', 'apps/broadcast/vite.config.ts']);
start('admin', [bin('vite', 'bin', 'vite.js'), '-c', 'apps/admin/vite.config.ts']);
console.log('Broadcast http://localhost:4320/   Admin http://localhost:4321/');
