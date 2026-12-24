# Untuk sesi berikutnya

Dokumen ini cukup untuk melanjutkan tanpa membaca percakapan sebelumnya. Perbarui di akhir setiap sesi.

## Posisi terakhir

- Tanggal: 24 Desember 2026. Versi 0.1.0, tahap 1 selesai.
- Fase terakhir: 7 (Stability). Yang tersisa di fase ini hanya uji 24 jam dan VPS sungguhan.
- Aturan mutlak: tidak login TikTok, tidak memakai cookie atau token sesi, tidak menyiarkan, tidak membeli layanan, gift tidak memengaruhi laga.

## Selesai

Match engine, AI pemain, liga, karier, transfer, penghargaan, berita, layar siaran, dashboard, simulator chat, peluncur Windows, uji otomatis, benchmark CPU, dokumentasi. Rinciannya di [PROGRESS.md](PROGRESS.md).

## Belum selesai

1. Adapter TikTok LIVE. Kerangkanya ada, sengaja mati. Syaratnya di [ROADMAP](../ROADMAP.md).
2. VPS: `deploy/stream.sh` sudah menghasilkan video di Linux tanpa GPU, tetapi Docker dan systemd belum pernah dijalankan.
3. Uji ketahanan 24 jam. Yang terlama baru 23 menit pada 8x.
4. Server di atas PostgreSQL. Ekspor datanya sudah teruji (`scripts/export-postgres.ts`).
5. Suara komentator yang bagus. Sekarang memakai suara bawaan browser dan mati secara bawaan.

## Kelemahan yang diketahui

- Tim yang jauh lebih kuat menang lewat peluang, tetapi hampir tidak lebih menguasai bola.
- Tembakan 20 sampai 25 meter menjadi gol sekitar 12%, terlalu sering.
- Sepak pojok sekitar 3,3 per laga, masih sedikit.
- Statistik mode waktu nyata 45 menit belum disetel.
- Mode Rendah tepat di batas 30 FPS pada CPU 2 inti.

## Hasil uji terakhir

96 uji otomatis, 18 pemeriksaan browser, dan 29 ukuran simulasi 300 laga semuanya lulus. Lengkapnya di [TEST-REPORT.md](TEST-REPORT.md), angka performa di [PERFORMANCE.md](PERFORMANCE.md).

## Berkas penting

| Yang ingin diubah | Berkas |
|---|---|
| Aturan laga, kontak, gol | `packages/match-engine/src/engine.ts`, `contacts.ts`, `restarts.ts`, `kicks.ts` |
| Keputusan pemain | `packages/player-ai/src/on-ball.ts`, `off-ball.ts`, `team-brain.ts` |
| Urutan siaran, kartu, replay | `apps/server/src/live/director.ts` |
| Dunia, karier, penyimpanan hasil | `apps/server/src/world/world.ts` |
| Perintah komentar | `packages/chat-adapter/src/commands.ts`, `apps/server/src/live/chat-service.ts` |
| Kontrak server dan layar | `packages/shared/src/protocol.ts` |
| Gambar 3D | `apps/broadcast/src/render/` |
| Grafis TV | `apps/broadcast/src/ui/` dan `styles.css` |
| Dashboard | `apps/admin/src/pages/` |

## Cara melanjutkan

```
npm ci                    sekali saja
npm run dev               server dan dua aplikasi web dengan muat ulang otomatis
npm test                  setelah setiap perubahan
npm run sim -- 300        setelah mengubah engine atau AI, semua ukuran harus wajar
npm run test:browser      setelah mengubah tampilan
npm run build             sebelum memakai START-NETIZEN-FC.bat lagi
```

Hal yang mudah terlupa:

- START menjalankan isi `dist/`. Perubahan di `apps/` atau `packages/` baru terpakai setelah `npm run build`.
- Engine harus tetap deterministik: tanpa `Math.random`, tanpa jam sistem, dan tidak ada keadaan yang hanya berubah saat merekam.
- Data permainan ada di folder `data/`. Jangan dihapus saat memperbarui program.
- `sandbox.html` paling cepat untuk melihat perubahan gambar tanpa server.

## Langkah yang disarankan

1. Menonton beberapa laga penuh dan mencatat gerakan yang janggal.
2. Memeriksa kebijakan TikTok LIVE sebelum menulis adapter-nya.
3. Benchmark di VPS percobaan sebelum memutuskan spesifikasi.
