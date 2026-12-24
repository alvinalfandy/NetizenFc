# NETIZEN FC

Dari Kolom Komentar Menjadi Legenda.

NETIZEN FC adalah simulasi sepak bola yang dimainkan bersama lewat kolom komentar TikTok LIVE. Penonton mengetik `!join ST`, mendapat pemain permanen, lalu melihat pemain itu masuk lapangan, menerima umpan, mencetak gol, dan membangun karier dari musim ke musim. Setiap pertandingan dihitung sungguhan oleh match engine: 22 pemain mengambil keputusan sendiri, bola mengikuti fisika, dan tidak ada skor yang ditentukan lebih dulu.

| Laga | Kartu pemain baru | Gol |
|---|---|---|
| ![Laga berlangsung](docs/img/laga.jpg) | ![Kartu pemain baru](docs/img/kartu-pemain.jpg) | ![Grafis gol](docs/img/gol.jpg) |

## Menjalankan di Windows

1. Klik dua kali **START-NETIZEN-FC.bat**. Layar siaran dan dashboard terbuka sendiri di browser.
2. Biarkan jendela hitamnya terbuka selama game berjalan.
3. Untuk berhenti, klik dua kali **STOP-NETIZEN-FC.bat** atau tekan Ctrl+C di jendela itu.

Yang dibutuhkan hanya Windows 10/11, Chrome atau Edge, dan Node.js 22.13 atau lebih baru. Bila Node.js belum ada, START menawarkan unduhan resmi dari nodejs.org ke dalam folder ini saja, dengan pemeriksaan SHA-256.

| Berkas | Fungsi |
|---|---|
| START-NETIZEN-FC.bat | Menyalakan server dan membuka halaman |
| STOP-NETIZEN-FC.bat | Menyimpan data lalu menghentikan server milik folder ini saja |
| OPEN-BROADCAST.bat | Membuka layar siaran |
| OPEN-ADMIN.bat | Membuka dashboard admin |
| RUN-TESTS.bat | Menjalankan seluruh uji (perlu internet saat pertama kali) |

## Alamat lokal

| Halaman | Alamat |
|---|---|
| Layar siaran | http://localhost:4310/broadcast/ |
| Dashboard admin | http://localhost:4310/admin/ |
| Simulator chat | http://localhost:4310/admin/#/chat |
| Statistik laga | http://localhost:4310/admin/#/statistik |
| Uji performa grafis | http://localhost:4310/broadcast/bench.html |
| Untuk OBS atau TikTok LIVE Studio | http://localhost:4310/broadcast/?obs=1 |

Server hanya mendengarkan di komputer ini (127.0.0.1). Perangkat lain di jaringan tidak bisa membukanya kecuali kamu mengubahnya di `.env`.

## Mencoba pengalaman penonton

Buka simulator chat, isi nama, lalu kirim `!join ST`. Kartu pemain muncul di layar siaran. Bila klubnya sedang bertanding, pemain itu langsung disiapkan sebagai pengganti; bila tidak, ia menunggu giliran, dan bila antrean panjang dibuatkan Rookie Match.

| Komentar | Hasil |
|---|---|
| `!join ST` | Membuat pemain. Posisi: GK, CB, LB, RB, CDM, CM, CAM, LW, RW, ST, atau kata seperti kiper dan bek kiri |
| `!profil`, `!stat`, `!karier`, `!trofi` | Kartu pemain, statistik musim, riwayat karier, dan penghargaan |
| `!latihan finishing` | Latihan satu atribut (jeda 3 menit) |
| `!posisi LW` | Pindah posisi utama. Posisi baru terbuka seiring jumlah laga |
| `!klub`, `!kontrak` | Posisi klub dan kontrak |
| `!transfer jakarta` | Meminta pindah klub, dinilai saat bursa dibuka |
| `!klasemen`, `!topskor`, `!jadwal`, `!bantuan` | Menampilkan panel di layar siaran |

## Dashboard admin

| Menu | Isi |
|---|---|
| Ringkasan, Pertandingan | Mulai, jeda, kecepatan, taktik, laga persahabatan dengan tim dan formasi pilihan, simulasi laga, matchday, atau musim |
| Chat simulator | Mengirim komentar, follow, dan gift tiruan, satuan maupun 1.000 sekaligus |
| Statistik pertandingan | Angka, kejadian, dan rating laga yang tampil serta laga yang sudah selesai |
| Siaran | Pratinjau, alamat OBS, area aman, kualitas gambar, suara, papan LED, pengumuman |
| Pemain, Klub, Liga, Bursa transfer, Penghargaan | Seluruh isi dunia permainan dan riwayatnya |
| Sistem | FPS, memori, waktu tick, log, cadangan database, reset dengan konfirmasi |

## Memasukkan ke OBS

1. Tambahkan sumber **Browser** dengan alamat `http://localhost:4310/broadcast/?obs=1`.
2. Isi lebar 1080 dan tinggi 1920. Untuk komputer lebih ringan: 720 x 1280.
3. Centang **Control audio via OBS** bila suara ingin diatur dari OBS.

Area yang tertutup antarmuka TikTok diatur di dashboard, menu Siaran.

## Untuk pengembang

```
npm install          memasang alat pengembangan
npm run dev          server + dua aplikasi web dengan muat ulang otomatis
npm run build        membangun dist/
npm test             uji otomatis
npm run test:browser pemeriksaan di Chrome atau Edge
npm run sim -- 100   simulasi 100 laga tanpa gambar, lengkap dengan laporannya
npm run bench        mengukur FPS, CPU, dan RAM siaran
```

Folder `dist/` pada paket siap pakai sudah berisi hasil build. Folder itu tidak disimpan di Git, jadi bila mengambil proyek ini dari GitHub, jalankan sekali:

```
npm ci
npm run build
```

Setelah itu START-NETIZEN-FC.bat bisa dipakai seperti biasa.

```
apps/server       server siaran: dunia, sutradara, HTTP, WebSocket
apps/broadcast    layar siaran (Three.js, cadangan Canvas 2D, React untuk grafis TV)
apps/admin        dashboard admin (React)
packages/         match-engine, player-ai, ball-physics, career-system, league-system,
                  transfer-system, commentary, chat-adapter, database, shared
assets/           logo dan lambang klub orisinal (SVG)
tests/            uji otomatis
scripts/          build, uji browser, benchmark, simulasi, peluncur Windows
deploy/           berkas untuk VPS Linux tahap berikutnya
data/             database, cadangan, dan log (dibuat saat pertama kali berjalan)
```

## Yang perlu diketahui

- **TikTok LIVE belum tersambung.** Adapter-nya sudah disiapkan, tetapi sengaja tidak aktif. Semua komentar saat ini berasal dari simulator. Rencana dan syaratnya ada di [ROADMAP.md](ROADMAP.md).
- **Gift tidak pernah memengaruhi pertandingan.** Efek visualnya pun mati secara bawaan.
- **Tidak ada layanan berbayar.** AI pemain dan komentator berjalan lokal tanpa API.
- Semua nama klub, pemain, sponsor, dan nominal uang adalah fiksi.

## Dokumentasi

| Dokumen | Isi |
|---|---|
| [GAME-DESIGN-DOCUMENT](docs/GAME-DESIGN-DOCUMENT.md) | Pengalaman bermain dan aturannya |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Susunan sistem, alur data, keamanan |
| [MATCH-ENGINE](docs/MATCH-ENGINE.md) dan [PLAYER-AI](docs/PLAYER-AI.md) | Cara pertandingan dihitung |
| [DATABASE](docs/DATABASE.md) | Tabel, cadangan, pemulihan, PostgreSQL |
| [BROADCAST](docs/BROADCAST.md) | Tata letak siaran, OBS, area aman |
| [PERFORMANCE](docs/PERFORMANCE.md) | Hasil benchmark nyata |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | Rencana VPS Linux, belum dijalankan |
| [TEST-REPORT](docs/TEST-REPORT.md) | Apa yang diuji dan hasilnya |
| [PROGRESS](docs/PROGRESS.md), [NEXT-SESSION](docs/NEXT-SESSION.md), [ROADMAP](ROADMAP.md), [CHANGELOG](CHANGELOG.md) | Status proyek dan langkah berikutnya |
