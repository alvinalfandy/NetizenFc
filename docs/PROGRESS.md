# Status proyek

Terakhir diperbarui: 24 Desember 2026, versi 0.1.0.

## Milestone pertama

Dua belas syaratnya terpenuhi dan bisa didemonstrasikan.

| # | Syarat | Status | Cara melihatnya |
|---|---|---|---|
| 1 | Dibuka di browser lokal | Selesai | START-NETIZEN-FC.bat |
| 2 | Lapangan yang menarik | Selesai | Layar siaran |
| 3 | 22 pemain benar-benar bergerak | Selesai | Diperiksa otomatis di browser |
| 4 | Pertandingan berjalan otomatis | Selesai | Tanpa menekan apa pun |
| 5 | Umpan, tekel, tembakan, dan gol dari simulasi | Selesai | Statistik pertandingan, menu Kejadian |
| 6 | Skor dan jam pertandingan | Selesai | Papan skor |
| 7 | Dua babak | Selesai | Turun minum di tengah laga |
| 8 | Statistik hasil pertandingan | Selesai | Layar penutup dan dashboard |
| 9 | Pendaftaran lewat simulasi `!join` | Selesai | Dashboard, menu Chat simulator |
| 10 | Nama pemain penonton di pertandingan | Selesai | Gelembung hijau di lapangan |
| 11 | Progres tersimpan di database | Selesai | Tutup server, nyalakan lagi |
| 12 | Laga berikutnya otomatis | Selesai | Setelah layar penutup |

## Per fase

| Fase | Status | Catatan |
|---|---|---|
| 1. Foundation | Selesai | |
| 2. Playable match | Selesai | |
| 3. Broadcast quality | Selesai | Three.js, empat mode grafis, replay gerak lambat |
| 4. Multiplayer simulation | Selesai | TikTok masih berupa kerangka |
| 5. Football world | Selesai | 20 klub, 38 matchday, transfer, 12 jenis penghargaan |
| 6. Advanced football rules | Selesai | Tanpa VAR dan advantage |
| 7. Stability | Sebagian | Uji 24 jam dan VPS sungguhan belum dilakukan |

## Dashboard admin

Semua yang diminta sudah ada dan terhubung ke server: mulai, jeda, lanjut, ulangi laga persahabatan, kecepatan, pilih tim dan formasi, simulasi laga, matchday, dan musim, daftar dan detail pemain, riwayat karier, klub, transfer, klasemen, simulator chat, log, statistik server, FPS, memori, waktu tick, cadangan database, dan pratinjau siaran. Reset database meminta kalimat konfirmasi dan membuat cadangan lebih dulu.

## Yang berbeda dari rencana awal

- Rendering memakai Three.js, bukan Phaser atau PixiJS. Disetujui di tengah pengerjaan, dengan syarat benchmark dan cadangan Canvas 2D yang sudah dipenuhi.
- Akses database memakai `node:sqlite` bawaan, bukan Drizzle, supaya tidak ada modul yang harus dikompilasi di Windows.
- Uji browser memakai Chrome atau Edge yang sudah terpasang, bukan Playwright.
- Folder proyek di laptop adalah `C:\NETIZEN FC`, mengikuti folder yang dihubungkan.
