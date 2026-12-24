# Laporan uji

Hasil terakhir: 24 Desember 2026, Linux, Node.js 22.24, Chrome 159, tanpa GPU. Uji di Windows dicatat di bagian akhir.

## Ringkasan

| Uji | Hasil |
|---|---|
| Uji otomatis (`npm test`) | **96 dari 96 lulus**, 9 berkas, sekitar 80 detik |
| Pemeriksaan tipe (TypeScript strict) | Tanpa galat |
| Pemeriksaan browser (`npm run test:browser`) | **18 dari 18 lulus** |
| Simulasi 300 laga (`npm run sim -- 300`) | **29 dari 29 ukuran** dalam rentang wajar, 0 kemacetan |
| Pasang bersih dari Git (`npm ci`, build, uji) | Lulus |
| Uji ketahanan 23 menit pada 8x | 175 laga, 0 galat |
| Ekspor ke PostgreSQL 19 sungguhan | 19.972 baris masuk tanpa galat |

## Cakupan terhadap daftar yang diminta

| Yang diminta | Di mana diuji |
|---|---|
| Player registration | world: `!join` membuat pemain permanen; server: pendaftaran lewat simulator chat |
| Duplicate join | world: join kedua mengembalikan pemain yang sama; server: pendaftaran ulang ditolak |
| Command cooldown | chat: per pengguna dan global; server: `!latihan` kedua ditahan |
| Passing | ball: jarak umpan darat dan lambung; engine: jumlah dan akurasi umpan |
| Shooting | engine: hasil tembakan menjumlah ke total tembakan |
| Goal detection | ball: 6 uji garis, tiang, mistar, jaring, dan bola cepat |
| Goalkeeper actions | engine: penyelamatan tercatat pada kiper |
| Ball possession | engine: penguasaan berjumlah 100% |
| Out-of-bounds | engine: lemparan ke dalam, tendangan gawang, pojok |
| Kick-off, half time, full time | engine: titik tengah, dua babak, arah bertukar, waktu tambahan |
| League scheduling | league: 38 matchday, 380 laga, tiap pasangan bertemu dua kali |
| Standings calculation | league: poin, selisih gol, gol memasukkan |
| Player progression | career: naik karena bermain, tidak melewati potensi, turun di usia tua |
| Transfers | world: tidak menggandakan pemain, menguras kas, atau melampaui skuad |
| Database persistence | world: tutup lalu buka lagi; transaksi gagal dibatalkan utuh |
| Match recovery | engine dan server: proses dimatikan paksa di tengah laga lalu dilanjutkan |
| Replay consistency | client: replay sama byte demi byte dengan frame yang disiarkan |
| Simulated chat concurrency | chat dan server: 1.000 komentar serentak |

Uji tambahan: gift tidak mengubah atribut, reset butuh kalimat konfirmasi, server kedua ditolak, permintaan lintas situs ditolak, dan HTML dari komentar tidak pernah menjadi elemen halaman.

## Simulasi 300 laga

300 laga, 195,72 ms per laga, menang kandang 46%, seri 26,67%, menang tandang 27,33%, MOTM kiper atau bek 38,33%

| Ukuran | Hasil | Rentang wajar | Status |
|---|---:|---|---|
| Gol per laga | 2,37 | 1,8 sampai 3,2 | wajar |
| Tembakan per laga | 14,55 | 10 sampai 20 | wajar |
| Tepat sasaran per laga | 5,85 | 3,8 sampai 9 | wajar |
| Expected goals per laga | 2,32 | 1,7 sampai 3,4 | wajar |
| Konversi tembakan | 16,31% | 11 sampai 23% | wajar |
| Penyelamatan kiper | 57,69% | 48 sampai 76% | wajar |
| Tembakan diblok | 1,75 | 0,8 sampai 5 | wajar |
| Umpan per laga | 188,57 | 150 sampai 260 | wajar |
| Akurasi umpan | 77,89% | 70 sampai 88% | wajar |
| Tekel menang | 14,63 | 8 sampai 26 | wajar |
| Intersep | 18,29 | 9 sampai 28 | wajar |
| Gocekan dicoba | 13,63 | 6 sampai 24 | wajar |
| Umpan silang | 8,04 | 4 sampai 16 | wajar |
| Pelanggaran | 6,2 | 3 sampai 12 | wajar |
| Kartu kuning | 1,85 | 0,8 sampai 3,2 | wajar |
| Kartu merah | 0,1 | 0 sampai 0,36 | wajar |
| Sepak pojok | 3,33 | 2 sampai 8 | wajar |
| Offside | 1,39 | 0,6 sampai 4 | wajar |
| Lemparan ke dalam | 3,96 | 2 sampai 14 | wajar |
| Pergantian pemain | 5,44 | 3 sampai 10 | wajar |
| Hasil seri | 26,67% | 14 sampai 37% | wajar |
| Tim lebih kuat menang | 60,66% | 52 sampai 86% | wajar |
| Gol sundulan | 25,56% | 10 sampai 34% | wajar |
| Bola hidup | 79,29% | 68 sampai 92% | wajar |
| Pemain yang menyentuh bola | 25,33 | 21 sampai 32 | wajar |
| Rating rata-rata | 6,67 | 6,2 sampai 7,2 | wajar |
| Bola macet | 0 kali | 0 sampai 0 kali | wajar |
| Bola diam terlama | 0,73 detik | 0 sampai 3 detik | wajar |
| Bola tak bertuan terlama | 6,73 detik | 0 sampai 12 detik | wajar |

Skor tersering: 1-0 (39x), 1-1 (36x), 0-1 (33x), 2-0 (30x), 0-0 (27x), 2-1 (18x), 3-0 (15x), 1-2 (14x)

Skor tidak pernah diubah setelah laga. Bila sebuah ukuran keluar dari rentang, yang disetel adalah perilaku engine, lalu simulasi diulang.

## Yang ditemukan dan diperbaiki lewat uji

| Temuan | Perbaikan |
|---|---|
| Laga yang direkam dan yang tidak bisa berakhir berbeda, karena akhir animasi hanya diproses saat merekam | Diproses di kedua mode; ujinya kini memakai lima seed |
| Keuntungan kandang nyaris tidak ada (menang 35% banding 37% dari 459 laga liga) | Menang kandang sekitar 44%, tandang 27% untuk tim sama kuat |
| Gol sundulan 35 sampai 38% | Sundulan yang diperebutkan lebih sulit diarahkan, kini sekitar 26% |
| Sepak pojok hanya 1,9 per laga | Sapuan ke belakang dan pantulan blok, kini sekitar 3,3 |
| Komentar yang gagal membatalkan seluruh kelompoknya | Transaksi bersarang memakai savepoint |
| Dua server bisa memakai database yang sama | Server kedua menolak berjalan |
| Kartu berita menutupi upacara juara dan baris bawah | Bergantian dengan kartu pemain, upacara tidak disela |
| Layar yang dibuka saat laga dijeda kosong | Server mengirim posisi terakhir saat tersambung |

## Pemeriksaan browser

Berjalan di Chrome sungguhan, tanpa layar:

1. Siaran terbuka, tersambung, dan laga mulai sendiri.
2. 22 pemain dan wasit berpindah tempat dalam 2,5 detik.
3. Lapangan benar-benar tergambar, diperiksa dari pikselnya, pada 1080 x 1920, 1920 x 1080, dan Canvas 2D.
4. `!join ST` menjadi kartu di layar. Komentar berisi HTML tetap menjadi teks.
5. Laga selesai lalu laga berikutnya berjalan dengan pemain netizen di dalamnya.
6. Tujuh halaman terbuka tanpa galat konsol.

Selain itu ke-16 halaman dashboard dibuka pada 1440 x 900 dan 390 x 844: tidak ada galat dan tidak ada yang meluber ke samping.

## Belum diuji

- Komentar TikTok LIVE sungguhan. Sengaja belum disambungkan.
- VPS sungguhan, Docker, dan unit systemd.
- Berjalan 24 jam tanpa henti.
- Mode waktu nyata 45 menit per babak diuji untuk jam dan jalannya laga, tetapi keseimbangan statistiknya belum disetel.
- Server di atas PostgreSQL. Yang diuji baru ekspor datanya.
