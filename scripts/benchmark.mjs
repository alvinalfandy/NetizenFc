/**
 * Benchmark siaran lengkap: server + browser. Mengukur FPS, waktu frame, CPU, dan RAM sungguhan.
 *   node scripts/benchmark.mjs --software     penggambaran CPU, meniru VPS tanpa GPU
 *   node scripts/benchmark.mjs --hardware     memakai GPU komputer ini
 *   tambahan: --detik=12  --cepat (hanya mode Rendah dan Canvas 720x1280)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem, type as osType } from 'node:os';
import { join } from 'node:path';
import { launch, treeUsage } from './lib/browser.mjs';
import { ROOT, sleep, startServer } from './lib/server.mjs';

const has = (f) => process.argv.includes(f);
const software = has('--software') || (process.platform === 'linux' && !has('--hardware'));
const seconds = Number(process.argv.find((a) => a.startsWith('--detik='))?.slice(8) ?? 12);
const cores = cpus().length;
const all = [
  { name: 'Tinggi', q: 'high', w: 1080, h: 1920 }, { name: 'Sedang', q: 'medium', w: 1080, h: 1920 }, { name: 'Rendah', q: 'low', w: 1080, h: 1920 },
  { name: 'Tinggi', q: 'high', w: 720, h: 1280 }, { name: 'Sedang', q: 'medium', w: 720, h: 1280 },
  { name: 'Rendah (target VPS)', q: 'low', w: 720, h: 1280, main: true }, { name: 'Rendah tanpa kunci 30 FPS', q: 'low', w: 720, h: 1280, fps: 120, main: true }, { name: 'Canvas 2D', q: 'canvas', w: 720, h: 1280, main: true },
];
const list = has('--cepat') ? all.filter((x) => x.main) : all;

const srv = await startServer({ NFC_SCENE_SCALE: '0.05' });
const rows = [];
let version = '';
let gpu = '';
try {
  await srv.post('/api/chat/burst', { count: 40, kind: 'join' });
  await srv.until(async () => (await srv.get('/api/status')).scene.type === 'live', 40_000, 'laga dimulai');
  for (const j of list) {
    const br = await launch({ mode: software ? 'software' : 'hardware', width: j.w, height: j.h });
    version = await br.version();
    const p = await br.newPage(j.w, j.h);
    await p.goto(`${srv.base}/broadcast/?debug=1&clean=1&mute=1&quality=${j.q}${j.fps ? `&fps=${j.fps}` : ''}`);
    await p.waitFor('window.nfc && window.nfc.getUi().s', 30_000);
    gpu ||= await p.evaluate('window.nfc.view.info().gpu.name');
    await p.evaluate(`(() => { const v = window.nfc.view; window.__s = []; const f = v.onPerf; v.onPerf = (x) => { window.__s.push(x); f(x); }; })()`);
    // Ukur hanya saat laga berjalan, bukan saat adegan jeda.
    await srv.until(async () => (await srv.get('/api/status')).scene.type === 'live', 60_000, 'laga berjalan');
    await sleep(4000);
    await p.evaluate('window.__s.length = 0');
    const b0 = treeUsage(br.pid);
    const s0 = treeUsage(srv.pid);
    const t0 = performance.now();
    await sleep(seconds * 1000);
    const sec = (performance.now() - t0) / 1000;
    const b1 = treeUsage(br.pid);
    const s1 = treeUsage(srv.pid);
    const samples = await p.evaluate('window.__s');
    const info = await p.evaluate('window.nfc.view.info()');
    const avg = (k) => samples.reduce((s, x) => s + x[k], 0) / Math.max(1, samples.length);
    const r = {
      name: j.name, quality: j.q, size: `${j.w}x${j.h}`, canvas: samples[0] ? `${samples[0].width}x${samples[0].height}` : '-', samples: samples.length, fps: +avg('fps').toFixed(1), frameMs: +avg('frameMs').toFixed(1), p95Ms: +avg('p95Ms').toFixed(1), drawCalls: info.drawCalls,
      browserCpu: +(((b1.cpuSec - b0.cpuSec) / sec) * 100).toFixed(0), browserMb: Math.round(b1.rssMb), serverCpu: +(((s1.cpuSec - s0.cpuSec) / sec) * 100).toFixed(1), serverMb: Math.round(s1.rssMb),
    };
    r.totalCpuPct = +((r.browserCpu + r.serverCpu) / cores).toFixed(0);
    rows.push(r);
    console.log(`${r.name.padEnd(28)} ${r.size.padEnd(10)} ${String(r.fps).padStart(5)} FPS  p50 ${r.frameMs} ms  p95 ${r.p95Ms} ms  CPU browser ${r.browserCpu}%  server ${r.serverCpu}%  RAM ${r.browserMb}+${r.serverMb} MB`);
    p.close();
    await br.close();
  }
} finally {
  await srv.stop();
}

const env = {
  at: new Date().toISOString(), mode: software ? 'CPU (tanpa GPU)' : 'GPU bila tersedia', os: `${osType()} ${release()}`, cpu: cpus()[0]?.model ?? '?', cores, ramGb: +(totalmem() / 1073741824).toFixed(1), browser: version, renderer: gpu, node: process.version, seconds,
};
const out = join(ROOT, 'test-results');
mkdirSync(out, { recursive: true });
const tag = software ? 'cpu' : 'gpu';
writeFileSync(join(out, `benchmark-${tag}.json`), JSON.stringify({ env, rows }, null, 2));
const md = [
  `Lingkungan: ${env.os}, ${env.cpu}, ${cores} inti, RAM ${env.ramGb} GB, ${env.browser}`, `Penggambar: ${env.renderer} (${env.mode})`, `Waktu: ${env.at}, ${seconds} detik per mode saat laga berjalan`, '',
  '| Mode | Layar | FPS | Frame p50 | Frame p95 | CPU browser | CPU server | CPU total mesin | RAM browser | RAM server |', '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...rows.map((r) => `| ${r.name} | ${r.size} | ${r.fps} | ${r.frameMs} ms | ${r.p95Ms} ms | ${r.browserCpu}% | ${r.serverCpu}% | ${r.totalCpuPct}% | ${r.browserMb} MB | ${r.serverMb} MB |`),
  '', 'CPU browser dan server memakai skala 100% = satu inti penuh.',
].join('\n');
writeFileSync(join(out, `benchmark-${tag}.md`), `${md}\n`);
console.log(`\n${md}`);
