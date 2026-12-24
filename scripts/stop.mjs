/** Menghentikan server milik folder ini saja. Proses Node.js lain di komputer tidak pernah disentuh. */
import { commandLine, isAlive, readInfo, runningServer, SERVER_ENTRY, sleep } from './lib/runtime.mjs';

const info = readInfo();
if (!info) {
  console.log('NETIZEN FC tidak sedang berjalan.');
  process.exit(0);
}
const gone = async (ms) => {
  for (let t = 0; t < ms; t += 200) {
    if (!isAlive(info.pid)) return true;
    await sleep(200);
  }
  return !isAlive(info.pid);
};
if (await runningServer()) {
  console.log('Meminta server menyimpan data lalu berhenti...');
  await fetch(`http://127.0.0.1:${info.port}/api/system/shutdown`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: info.key }) }).catch(() => undefined);
  if (await gone(10_000)) {
    console.log('NETIZEN FC sudah berhenti. Semua data tersimpan.');
    process.exit(0);
  }
}
if (!isAlive(info.pid)) {
  console.log('NETIZEN FC tidak sedang berjalan.');
  process.exit(0);
}
// Server tidak menanggapi. Nomor proses bisa dipakai ulang oleh program lain, jadi pastikan pemiliknya.
const cmd = commandLine(info.pid).replace(/\\/g, '/').toLowerCase();
if (!cmd.includes(SERVER_ENTRY.replace(/\\/g, '/').toLowerCase())) {
  console.log('NETIZEN FC tidak sedang berjalan. Proses lain dibiarkan.');
  process.exit(0);
}
console.log('Server tidak menanggapi. Menghentikan proses NETIZEN FC (posisi laga terakhir sudah tersimpan)...');
process.kill(info.pid);
console.log((await gone(5000)) ? 'Selesai.' : `Proses ${info.pid} belum berhenti. Tutup jendela server secara manual.`);
