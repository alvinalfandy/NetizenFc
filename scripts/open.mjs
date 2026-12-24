/** Membuka satu halaman dari server yang sedang berjalan: broadcast, admin, chat, statistik, performa. */
import { openUrl, pages, runningServer } from './lib/runtime.mjs';

const what = process.argv[2] ?? 'broadcast';
const s = await runningServer();
if (!s) {
  console.log('Game belum berjalan. Klik dua kali START-NETIZEN-FC.bat dulu.');
  process.exit(1);
}
const url = pages(s.port)[what];
if (!url) {
  console.log(`Halaman "${what}" tidak dikenal.`);
  process.exit(1);
}
console.log(`Membuka ${url}`);
openUrl(url);
