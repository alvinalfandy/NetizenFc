// Bundel server menjadi satu berkas JavaScript biasa. Pemakaian: node scripts/build-server.mjs [folder-keluaran]
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(root, 'dist', 'server'));
const common = {
  absWorkingDir: root, bundle: true, platform: 'node', format: 'esm', target: 'node22', sourcemap: true, logLevel: 'warning', external: ['bufferutil', 'utf-8-validate'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
};
await build({ ...common, entryPoints: ['apps/server/src/index.ts'], outfile: join(out, 'index.js') });
await build({ ...common, entryPoints: ['apps/server/src/match/worker.ts'], outfile: join(out, 'match-worker.js') });
console.log(`Server dibangun ke ${out}`);
