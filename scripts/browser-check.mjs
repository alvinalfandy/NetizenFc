/**
 * Pemeriksaan di browser sungguhan: halaman siaran potret dan lanskap, mode Canvas, dashboard admin,
 * pendaftaran lewat komentar simulasi, sampai laga berikutnya berjalan sendiri.
 * Hasil gambar disimpan di test-results/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './lib/browser.mjs';
import { describePng } from './lib/png.mjs';
import { ROOT, sleep, startServer } from './lib/server.mjs';

const OUT = join(ROOT, 'test-results');
mkdirSync(OUT, { recursive: true });
const results = [];
let failed = 0;
async function check(name, f) {
  const t = Date.now();
  try {
    const note = await f();
    results.push({ name, ok: true, ms: Date.now() - t, note: note ?? '' });
    console.log(`  LULUS  ${name}${note ? ` (${note})` : ''}`);
  } catch (err) {
    failed++;
    results.push({ name, ok: false, ms: Date.now() - t, note: String(err.message ?? err) });
    console.log(`  GAGAL  ${name}\n         ${String(err.message ?? err).split('\n').slice(0, 4).join('\n         ')}`);
  }
}
const must = (v, msg) => {
  if (!v) throw new Error(msg);
};

const software = process.argv.includes('--software') || (process.platform === 'linux' && !process.argv.includes('--hardware'));
console.log('Menyalakan server uji...');
const srv = await startServer({ NFC_SCENE_SCALE: '0.35' });
const br = await launch({ mode: software ? 'software' : 'hardware' });
console.log(`Browser: ${await br.version()} (${software ? 'penggambaran CPU' : 'GPU bila tersedia'})`);

const ui = '(window.nfc.getUi().s)';
try {
  const p = await br.newPage(1080, 1920);
  await p.goto(`${srv.base}/broadcast/?debug=1&clean=1`);
  await check('Halaman siaran terbuka dan tersambung ke server', async () => {
    await p.waitFor(`window.nfc && ${ui}`);
    return p.evaluate('window.nfc.view.info().gpu.name + ", mode " + window.nfc.view.quality');
  });
  await check('Pratinjau dan susunan pemain tampil sebelum laga', async () => {
    await p.waitFor('document.querySelector(".preview, .lineup, .sb")', 15_000);
  });
  await check('Laga dimulai sendiri dan papan skor lengkap', async () => {
    await p.waitFor('document.querySelector(".sb")', 40_000);
    await sleep(2500);
    const t = await p.evaluate('[...document.querySelectorAll(".sb-nick")].map(e => e.textContent).join(" lawan ") + " | " + document.querySelector(".sb-round, .sb-comp").textContent + " | " + document.querySelector(".clock-t").textContent');
    must(/ lawan \S/.test(t), t);
    return t;
  });
  await check('22 pemain dan bola bergerak di lapangan', async () => {
    const snap = 'window.nfc.view.view.entities.slice(0,22).map(e => [e.x, e.y]).concat([[window.nfc.view.view.ball.x, window.nfc.view.view.ball.y]])';
    const a = await p.evaluate(snap);
    await sleep(2500);
    const b = await p.evaluate(snap);
    const moved = a.filter((q, i) => Math.hypot(q[0] - b[i][0], q[1] - b[i][1]) > 0.5).length;
    must(moved >= 16, `hanya ${moved} yang bergerak`);
    return `${moved} dari 23 berpindah dalam 2,5 detik`;
  });
  await check('Jam pertandingan berjalan', async () => {
    const a = await p.evaluate('document.querySelector(".clock-t").textContent');
    await sleep(1500);
    const b = await p.evaluate('document.querySelector(".clock-t").textContent');
    must(a !== b, `jam berhenti di ${a}`);
    return `${a} ke ${b}`;
  });
  await check('Lapangan benar-benar tergambar (potret 1080x1920)', async () => {
    await p.screenshot(join(OUT, 'siaran-potret.png'));
    const d = describePng(join(OUT, 'siaran-potret.png'));
    must(d.width === 1080 && d.height === 1920, `${d.width}x${d.height}`);
    must(d.colors > 120, `hanya ${d.colors} warna`);
    must(d.green > 0.2, `rumput hanya ${Math.round(d.green * 100)}%`);
    return `${d.colors} warna, rumput ${Math.round(d.green * 100)}% layar`;
  });
  await check('Komentar !join ST menjadi kartu pemain di layar', async () => {
    await srv.post('/api/chat/send', { username: 'Uji Netizen', text: '!join ST' });
    await p.waitFor('document.querySelector(".card-name")?.textContent === "Uji Netizen"', 15_000);
    await sleep(1600);
    await p.screenshot(join(OUT, 'kartu-pemain-baru.png'));
    const r = await srv.get('/api/players?q=Uji%20Netizen');
    must(r.total === 1, 'pemain tidak tersimpan');
    return `${r.rows[0].position}, OVR ${r.rows[0].overall}, ${r.rows[0].club.name}`;
  });
  await check('Komentar berisi HTML tidak pernah menjadi elemen halaman', async () => {
    await srv.post('/api/chat/send', { username: '<img src=x onerror=alert(1)>', text: '!join GK' });
    await sleep(2500);
    must((await p.evaluate('document.querySelectorAll("img[src=x], script:not([src])").length')) === 0, 'elemen asing ditemukan');
  });
  await check('Laga selesai lalu laga berikutnya berjalan sendiri, ada pemain netizen di lapangan', async () => {
    await srv.post('/api/chat/burst', { count: 60, kind: 'join' });
    const id = await p.evaluate(`${ui}.match.id`);
    await srv.post('/api/match/speed', { mode: 'max' });
    await p.waitFor(`${ui}.scene.type === "fulltime"`, 60_000);
    await srv.post('/api/match/speed', { mode: 'broadcast' });
    await sleep(1500);
    await p.screenshot(join(OUT, 'akhir-laga.png'));
    await p.waitFor(`${ui}.match && ${ui}.match.id !== ${JSON.stringify(id)}`, 60_000);
    await p.waitFor(`${ui}.scene.type === "live"`, 60_000);
    const names = await p.evaluate(`[...${ui}.match.home.starters, ...${ui}.match.away.starters].filter(x => x.isViewer).map(x => x.name)`);
    must(names.length > 0, 'tidak ada pemain netizen di susunan');
    await sleep(3000);
    await p.screenshot(join(OUT, 'laga-berikutnya.png'));
    return `${names.length} pemain netizen, antara lain ${names.slice(0, 3).join(', ')}`;
  });
  await check('Halaman siaran bebas galat konsol', async () => must(p.errors.length === 0, p.errors.slice(0, 3).join(' | ')));
  p.close();

  const l = await br.newPage(1920, 1080);
  await l.goto(`${srv.base}/broadcast/?debug=1&clean=1&landscape=1`);
  await check('Lanskap 1920x1080', async () => {
    await l.waitFor('document.querySelector(".sb")', 60_000);
    await sleep(3000);
    await l.screenshot(join(OUT, 'siaran-lanskap.png'));
    const d = describePng(join(OUT, 'siaran-lanskap.png'));
    must(d.width === 1920 && d.colors > 120 && d.green > 0.2, JSON.stringify(d));
    must(l.errors.length === 0, l.errors.slice(0, 3).join(' | '));
    return `rumput ${Math.round(d.green * 100)}% layar`;
  });
  l.close();

  const c = await br.newPage(720, 1280);
  await c.goto(`${srv.base}/broadcast/?debug=1&clean=1&quality=canvas`);
  await check('Cadangan Canvas 2D 720x1280', async () => {
    await c.waitFor('document.querySelector(".sb") && window.nfc.view.quality === "canvas"', 60_000);
    await sleep(3000);
    await c.screenshot(join(OUT, 'siaran-canvas.png'));
    const d = describePng(join(OUT, 'siaran-canvas.png'));
    must(d.colors > 60 && d.green > 0.2, JSON.stringify(d));
    must(c.errors.length === 0, c.errors.slice(0, 3).join(' | '));
  });
  c.close();

  const a = await br.newPage(1440, 900);
  await a.goto(`${srv.base}/admin/`);
  for (const [name, hash, file] of [['Dashboard admin', '#/', 'admin-ringkasan'], ['Simulator chat', '#/chat', 'admin-chat'], ['Statistik laga', '#/statistik', 'admin-statistik'], ['Daftar pemain', '#/pemain', 'admin-pemain'], ['Liga', '#/liga', 'admin-liga'], ['Sistem', '#/sistem', 'admin-sistem']]) {
    await check(`${name} terbuka tanpa galat`, async () => {
      await a.evaluate(`location.hash = ${JSON.stringify(hash)}`);
      await sleep(1800);
      await a.screenshot(join(OUT, `${file}.png`));
      const len = await a.evaluate('document.body.innerText.length');
      must(len > 150, `halaman hampir kosong (${len} huruf)`);
      must(a.errors.length === 0, a.errors.slice(0, 3).join(' | '));
    });
  }
  a.close();
} finally {
  await br.close();
  await srv.stop();
}
writeFileSync(join(OUT, 'browser-check.json'), JSON.stringify({ at: new Date().toISOString(), platform: process.platform, software, results }, null, 2));
console.log(failed ? `\n${failed} pemeriksaan gagal.` : `\nSemua ${results.length} pemeriksaan browser lulus. Gambar ada di folder test-results.`);
process.exit(failed ? 1 : 0);
