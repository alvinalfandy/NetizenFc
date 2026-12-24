# Layar siaran

Alamat: `http://localhost:4310/broadcast/`. Desain dasar 1080 x 1920 (9:16), diperkecil otomatis mengikuti jendela.

## Tata letak potret

```
   0 ┌──────────────────────────┐  area aman atas (bawaan 96)
  96 │ logo       kompetisi     │
     │ [lambang] KLUB  2-1 KLUB │  papan skor
     │        67:24  Babak 2    │  jam, waktu tambahan, pencetak gol
     │                          │
     │        LAPANGAN          │  kamera menempatkan bola di area ini
     │                          │
     │ (logo) Komentar langsung │  gelembung komentator
     │ ┌ panel bergantian ────┐ │  statistik, klasemen, top skor, sorotan,
     │ └──────────────────────┘ │  cara main, laga lain, jadwal
     │ Ketik !join │ berita     │
1620 ├──────────────────────────┤
     │  area aman bawah (300)   │  kolom komentar dan tombol TikTok
1920 └──────────────────────────┘
```

Area aman diatur dari dashboard, menu Siaran. Kamera ikut menyesuaikan sehingga bola tidak pernah tertutup grafis.

## Pilihan lewat alamat

| Tambahan | Kegunaan |
|---|---|
| `?obs=1` | Untuk OBS atau LIVE Studio: tanpa tombol, mengisi jendela, kursor disembunyikan |
| `?clean=1` | Tanpa tombol |
| `?landscape=1` | 16:9 untuk pengembangan |
| `?phone=1` | Bingkai HP dan garis zona antarmuka TikTok |
| `?quality=high` | Memaksa mode: high, medium, low, canvas |
| `?fps=30` | Membatasi gambar per detik |
| `?mute=1` | Tanpa suara |
| `?debug=1` | Menampilkan FPS dan membuka alat uji |

Tombol di pojok kanan bawah muncul saat tetikus digerakkan: potret atau lanskap, pratinjau HP, suara, layar penuh.

## Mode grafis

| Mode | Isi | Untuk |
|---|---|---|
| Tinggi | Antialias, dua bayangan, detail rumput, sampai 1080 x 1920 | Komputer dengan GPU |
| Sedang | Antialias, satu bayangan | GPU terintegrasi |
| Rendah | Rumput, garis, cahaya, dan penonton dipanggang menjadi tekstur, bayangan bulat, 720 x 1280, 30 FPS | Tanpa GPU |
| Canvas 2D | Kamera dan kerangka pemain sama, digambar tanpa WebGL | WebGL tidak tersedia atau CPU lemah |

Pilihan otomatis membaca nama GPU, lalu turun satu tingkat bila FPS rendah selama sekitar sembilan detik. Bila WebGL gagal atau konteksnya dicabut driver, layar pindah sendiri ke mode yang lebih ringan.

## Kamera

Potret memakai kamera di belakang gawang dengan lapangan memanjang ke atas. Kamera mengikuti bola dengan pegas teredam, sedikit mendahului arah bola, melebar saat membangun serangan, dan mendekat di dekat kotak penalti. Perpindahan adegan memakai potongan langsung, bukan terbang melintasi stadion, supaya tidak membuat pusing. Tampilan taktis seluruh lapangan tersedia dari dashboard.

## Urutan gol

| Detik | Yang terjadi |
|---|---|
| 0 | Engine mengesahkan gol, jaring bergerak, penonton bersorak, konfeti |
| 0,45 | Spanduk GOOOAL, papan skor berubah, kamera mengikuti pencetak gol |
| 1,3 | Kartu pencetak gol: nama, assist, menit, gol musim ini, kecepatan bola |
| 4,5 | Sapuan logo lalu tayangan ulang dari sudut rendah, melambat menjelang bola masuk |
| 10,8 | Kembali ke lapangan, kick-off 1 sampai 3 detik kemudian |

## Kartu dan berita

Kartu pemain baru dan profil tampil di panel bawah. Transfer, berita, ucapan terima kasih, dan pengumuman tampil sebagai kartu besar yang menunggu jeda permainan. Di luar laga keduanya memakai tempat yang sama, jadi tampil bergantian dengan pendaftar lebih dulu. Upacara juara tidak pernah disela.

## Papan LED

Sepuluh merek fiktif mengelilingi lapangan. Empat di antaranya bisa diganti tulisan sendiri dari dashboard, menu Siaran, dan tiga lainnya dipakai menyorot nama pendukung bila efek pendukung dinyalakan. Tulisan dibatasi 24 karakter.

## Suara

Gemuruh penonton, sorak, peluit, dan tendangan disintesis langsung di browser. Tidak ada berkas audio. Browser biasa baru mengizinkan suara setelah klik pertama, OBS langsung. Komentator bersuara (Web Speech) tersedia tetapi mati secara bawaan.

## OBS dan TikTok LIVE Studio

OBS: tambahkan sumber Browser, alamat `?obs=1`, 1080 x 1920, FPS 30 atau 60. TikTok LIVE Studio memiliki sumber tautan atau tangkapan jendela yang bisa memakai alamat yang sama. Proyek ini tidak masuk ke akun TikTok dan tidak memulai LIVE; langkah itu tetap di tanganmu.

## Menguji renderer

- `broadcast/sandbox.html?seed=a&t=40&q=high&w=1080&h=1920&run=1` menjalankan laga langsung di browser tanpa server.
- `broadcast/bench.html` mengukur semua mode di komputer ini.
