# Database

SQLite bawaan Node.js (`node:sqlite`), satu berkas di `data/netizenfc.db`, mode WAL. Tidak ada layanan terpisah yang perlu dipasang.

## Tabel

| Tabel | Isi |
|---|---|
| users | Akun penonton per platform |
| clubs | 20 klub: reputasi, kas, akademi, formasi, gaya |
| players, player_attributes | Pemain dan 30 atributnya |
| seasons, fixtures | Musim dan jadwal |
| matches, match_events, player_match_stats | Hasil, kejadian penting, statistik per pemain |
| contracts, transfers, injuries | Riwayat kontrak, perpindahan, cedera |
| career_history | Ringkasan per musim per klub, tidak pernah dihapus |
| awards, news | Penghargaan dan berita |
| settings | Pengaturan siaran dan keseimbangan karier |
| live_session | Laga yang sedang berlangsung: konfigurasi, tick, perintah |
| processed_events | Id komentar yang sudah diproses |
| schema_migrations | Versi skema |

Skema ditulis sekali di `packages/database/src/schema.ts` dan menghasilkan DDL untuk SQLite dan PostgreSQL.

## Keandalan

- **Transaksi.** Hasil laga, pendaftaran, transfer, dan pergantian musim masing-masing satu transaksi. Transaksi bersarang memakai savepoint.
- **Tepat sekali.** Hasil dengan id laga yang sama tidak disimpan dua kali. Komentar dengan id yang sama tidak diproses dua kali, juga setelah server dimulai ulang.
- **Pemulihan.** Tick laga disimpan tiap 2 detik. Saat mati mendadak, paling banyak sekitar 2 detik permainan yang dihitung ulang, dengan hasil yang sama persis.
- **Berhenti rapi.** Server menyimpan posisi laga, menutup koneksi, dan memadatkan WAL.
- **Cadangan.** Otomatis tiap 6 jam dan kapan saja dari dashboard, disimpan di `data/backups`, 10 terakhir (20 saat reset). Cadangan dibuat selagi game berjalan.
- **Ukuran.** Satu musim penuh dengan 57 penonton menghasilkan sekitar 5 MB. Rincian statistik per laga disimpan dua musim terakhir, ringkasan karier selamanya.

## Mengembalikan cadangan

1. Jalankan STOP-NETIZEN-FC.bat.
2. Ganti nama `data/netizenfc.db` (dan berkas `-wal`, `-shm` bila ada) sebagai simpanan.
3. Salin cadangan pilihan dari `data/backups` menjadi `data/netizenfc.db`.
4. Jalankan START-NETIZEN-FC.bat.

## Reset

Hanya dari dashboard, menu Sistem, dengan mengetik `HAPUS SEMUA DATA`. Cadangan dibuat lebih dulu secara otomatis. Tidak ada skrip atau uji yang menyentuh folder `data/`; semua uji memakai folder sementara.

## Migrasi skema

Tambahkan entri baru di akhir `MIGRATIONS` (`connection.ts`). Entri yang sudah dirilis tidak boleh diubah. Tiap migrasi berjalan dalam transaksi sendiri saat server menyala.

## Pindah ke PostgreSQL

```
npx tsx scripts/export-postgres.ts data/netizenfc.db netizenfc-postgres.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f netizenfc-postgres.sql
```

Skrip ini sudah diuji dengan memuat 19.972 baris ke PostgreSQL 19 lokal: jumlah baris, gabungan tabel, dan penomoran otomatis benar. **Server sendiri masih berjalan di SQLite.** Menjalankannya langsung di PostgreSQL membutuhkan lapisan kueri asinkron, tercatat di ROADMAP.
