// Bangun semuanya: server (esbuild) dan web (Vite) ke folder dist/.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (args) => {
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
if (!existsSync(vite)) {
  console.error('Dependency belum terpasang. Jalankan: npm install');
  process.exit(1);
}
run(['scripts/build-server.mjs']);
for (const app of ['broadcast', 'admin']) run([vite, 'build', '-c', `apps/${app}/vite.config.ts`, '--logLevel', 'warn']);
mkdirSync(join(root, 'dist', 'web'), { recursive: true });
cpSync(join(root, 'apps', 'home', 'index.html'), join(root, 'dist', 'web', 'index.html'));
console.log('Web dibangun ke dist/web');
