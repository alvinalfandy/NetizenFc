# Roadmap

## Selesai: tahap 1, produk lokal

Match engine, liga 20 klub, karier permanen, transfer, penghargaan, layar siaran 3D, dashboard, simulator chat, uji otomatis, benchmark, dan peluncur Windows. Rinciannya di [docs/PROGRESS.md](docs/PROGRESS.md).

## Berikutnya: kualitas pertandingan

- Tim kuat lebih menguasai bola, bukan hanya lebih banyak peluang.
- Lebih banyak sepak pojok, lebih sedikit gol jarak jauh.
- Aturan advantage dan variasi tendangan bebas.
- Menyetel mode waktu nyata 45 menit.
- Animasi duel udara dan jatuh yang lebih kaya.

## Komentar TikTok LIVE

`TikTokChatProvider` sudah punya tempat di sistem, tetapi sengaja menolak berjalan. Syarat sebelum diaktifkan:

1. Menentukan jalur resmi yang diizinkan TikTok untuk membaca komentar LIVE.
2. Memeriksa kebijakan tentang permainan interaktif dan otomatisasi.
3. Tidak memakai cookie, token sesi, atau login akun di dalam proyek ini.
4. Uji beban dengan komentar sungguhan pada akun percobaan milik sendiri.

Yang perlu ditulis hanya satu kelas yang memenuhi antarmuka `ChatProvider` di `packages/chat-adapter/src/types.ts`. Moderasi, antrean, dan perintah tidak perlu diubah.

## Siaran 24 jam di VPS

- Menjalankan benchmark dan `deploy/stream.sh` di VPS yang akan dipakai.
- Uji ketahanan 24 jam: memori, ukuran database, dan pemulihan.
- Pemantauan dan pemberitahuan bila siaran berhenti.

## Suara dan narasi

- Komentator bersuara yang lebih baik lewat antarmuka `TtsProvider`, sebaiknya model lokal.
- Narasi opsional lewat `NarrationProvider`. Pertandingan tetap tidak boleh bergantung pada layanan berbayar.

## Skala

- Server di atas PostgreSQL (ekspor data sudah tersedia).
- Piala antar klub, divisi dua dengan promosi dan degradasi.
- Halaman profil publik per pemain.

## Monetisasi

Tetap mati sampai kebijakan platform diverifikasi. Batasnya sudah pasti: hanya kosmetik, tanpa pengaruh pada pertandingan, tanpa taruhan, deposit, atau penukaran menjadi uang.
