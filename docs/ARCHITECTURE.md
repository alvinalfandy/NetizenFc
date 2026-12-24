# Arsitektur

## Gambaran

```
 Penyedia chat          Server Node.js (satu proses)                    Browser
 ┌───────────┐   ┌───────────────────────────────────────────┐   ┌──────────────────────┐
 │ Simulator │──▶│ Antrean, moderasi, perintah               │   │ Layar siaran          │
 │ TikTok *  │   │        │                                  │   │  penyangga frame      │
 └───────────┘   │        ▼                                  │   │  Three.js / Canvas 2D │
                 │ World (klub, pemain, liga, transfer)      │   │  grafis TV (React)    │
                 │   ▲            │                          │   └──────────▲───────────┘
                 │   │            ▼                          │   WebSocket: │ JSON + biner
                 │ SQLite      Director ── MatchEngine ──────┼──────────────┘
                 │   ▲            │                          │   ┌──────────────────────┐
                 │   │            ▼                          │   │ Dashboard admin       │
                 │   └── hasil ── MatchPool (worker thread)  │◀──│  HTTP JSON + WebSocket│
                 └───────────────────────────────────────────┘   └──────────────────────┘
 * belum aktif
```

Server memegang seluruh keadaan. Layar siaran hanya menampilkan, sehingga boleh ditutup, dimuat ulang, atau dibuka di beberapa jendela tanpa memengaruhi pertandingan.

## Paket

| Paket | Tanggung jawab | Bergantung pada |
|---|---|---|
| shared | Tipe, atribut, formasi, RNG, frame biner, protokol | tidak ada |
| ball-physics | Integrasi bola, tiang, jaring, garis gawang, pemecah lintasan | shared |
| player-ai | Persepsi, keputusan, pergerakan, taktik tim, kiper, bola mati | ball-physics |
| match-engine | Aturan, kontak, statistik, rating, replay, determinisme | player-ai |
| career-system | Pembuatan pemain, perkembangan, usia, pemilihan skuad | shared |
| league-system | Klub, jersey, jadwal, klasemen, laga unggulan | shared |
| transfer-system | Kebutuhan klub, harga, bursa, kontrak | career-system |
| commentary | Kalimat komentator dari kejadian nyata, antarmuka TTS dan narasi | shared |
| chat-adapter | Penyedia chat, moderasi, antrean, perintah | shared |
| database | Skema, migrasi, transaksi, kueri, cadangan | shared |

Match engine tidak mengenal browser, jaringan, atau database. Ia bisa dijalankan sendiri (`npm run sim`), di worker, di server, atau langsung di browser (halaman sandbox).

## Alur satu laga siaran

1. `Director` memilih laga lewat `pickFeatured`, `World` menyusun `MatchConfig` (dua susunan pemain, seed, durasi).
2. Konfigurasi disimpan ke tabel `live_session` sebelum bola bergulir.
3. Tiap 14 ms loop menghitung berapa tick yang jatuh tempo, menjalankan engine, lalu mengirim frame 276 byte per tick lewat WebSocket.
4. Kejadian dari engine memicu komentator, grafis, dan suara. Statistik dikirim tiap 0,9 detik sebagai patch JSON.
5. Posisi tick dan perintah yang masuk disimpan tiap 2 detik.
6. Saat selesai, `commitMatch` menulis hasil, statistik, perkembangan pemain, dan jadwal dalam satu transaksi, lalu sesi langsung dihapus.
7. Setelah penutup, matchday ditutup dan laga berikutnya dimulai sendiri.

## Determinisme dan pemulihan

Engine memakai RNG sfc32 berbenih dan tick tetap 30 Hz. Seed, konfigurasi, dan catatan perintah yang sama selalu menghasilkan laga yang sama sampai angka terakhir. Pemulihan setelah server mati tidak menyimpan ribuan variabel: server memuat konfigurasi, memutar ulang sampai tick terakhir (sekitar 150 ms untuk separuh laga), lalu melanjutkan siaran. Uji otomatis mematikan server dengan paksa di tengah laga untuk membuktikannya.

Hasil laga disimpan tepat sekali. Id laga menjadi kunci utama, dan penyimpanan kedua dengan id yang sama tidak mengubah apa pun.

## Protokol siaran

`packages/shared/src/protocol.ts` adalah satu-satunya kontrak antara server dan layar.

- `state`: seluruh keadaan, dikirim saat tersambung.
- `patch`: bagian yang berubah.
- `sub`, `say`, `card`, `stage`, `toast`, `panel`, `fx`, `replay`: kejadian sesaat.
- Biner jenis 1: satu frame (bola, 22 pemain, wasit). Biner jenis 2: klip replay.

Klien yang lambat dilewati framenya, bukan ditumpuk di memori server. Layar menyangga beberapa tick dan menginterpolasi sehingga gerak tetap mulus pada 30 maupun 60 FPS.

## Keamanan

- Terikat ke 127.0.0.1. Server menolak berjalan di alamat publik tanpa `NFC_ADMIN_TOKEN`.
- Header Host dan Origin diperiksa untuk HTTP dan WebSocket, sehingga situs lain di browser yang sama tidak bisa mengendalikan game.
- Permintaan yang mengubah data wajib JSON, sehingga formulir lintas situs ditolak.
- Content Security Policy melarang skrip dari luar dan skrip sebaris.
- Teks penonton hanya masuk halaman sebagai teks, tidak pernah sebagai HTML.
- Skrip STOP memakai kunci acak yang dibuat ulang tiap server menyala.

## Keputusan teknis

| Keputusan | Alasan |
|---|---|
| Three.js, bukan Phaser atau PixiJS | Kamera perspektif, tubuh pemain bersendi, dan replay sudut rendah jauh lebih menarik ditonton. Digambar dengan instancing dan cahaya jadi, dan tetap mencapai 30 FPS tanpa GPU (lihat PERFORMANCE.md) |
| `node:sqlite` bawaan, bukan Drizzle | Tidak ada modul native yang harus dikompilasi di Windows. Skema ditulis sekali dan menghasilkan DDL SQLite maupun PostgreSQL |
| Pengendali browser sendiri lewat DevTools Protocol, bukan Playwright | Uji memakai Chrome atau Edge yang sudah ada, tanpa unduhan ratusan megabyte |
| Satu proses server dengan worker thread | Cukup untuk satu siaran, mudah dipulihkan, tidak butuh Redis atau antrean terpisah |
| Hasil build ikut dibawa di `dist/` | Pengguna cukup memiliki Node.js |
