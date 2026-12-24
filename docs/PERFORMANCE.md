# Performa

Semua angka di sini hasil pengukuran, bukan perkiraan. Yang belum diukur ditulis apa adanya.

## Ringkasan

- Pada mesin 2 inti **tanpa GPU**, mode Rendah 720 x 1280 mencapai **28 FPS** dan Canvas 2D **30 FPS** stabil.
- Server memakai sekitar **2% satu inti** dan **80 sampai 145 MB** RAM.
- Browser adalah bagian terberat: 1,3 inti pada mode Rendah, 0,5 inti pada Canvas 2D.
- Siaran lengkap (server, Chrome, FFmpeg) menghabiskan hampir seluruh 2 inti dan berjalan di 28 FPS. **Belum pernah diuji di VPS sungguhan.**

## Lingkungan uji

| | Uji CPU |
|---|---|
| Mesin | Ruang kerja Linux di cloud, Intel Xeon 2,10 GHz, **2 inti**, RAM 7,8 GB |
| GPU | **Tidak ada.** Penggambaran seluruhnya di CPU lewat Mesa llvmpipe |
| Browser | Chrome 159 |
| Node.js | 22.24 |
| Tanggal | 24 Desember 2026 |

Angka GPU dari laptop pengguna ada di bagian [Dengan GPU](#dengan-gpu).

## Tanpa GPU

Diukur 12 detik per mode saat laga berjalan, lewat `npm run bench -- --software`. CPU memakai skala 100% = satu inti penuh.

| Mode | Layar | FPS | Frame p50 | Frame p95 | CPU browser | CPU server | RAM browser |
|---|---|---:|---:|---:|---:|---:|---:|
| Tinggi | 1080 x 1920 | 4,3 | 237,5 ms | 287,4 ms | 117% | 4,0% | 685 MB |
| Sedang | 1080 x 1920 | 5,2 | 191,6 ms | 229,2 ms | 123% | 2,9% | 692 MB |
| Rendah | 1080 x 1920 | 27,5 | 33,4 ms | 50,0 ms | 157% | 1,9% | 650 MB |
| Tinggi | 720 x 1280 | 7,8 | 125,0 ms | 170,9 ms | 120% | 2,4% | 609 MB |
| Sedang | 720 x 1280 | 10,8 | 91,7 ms | 112,6 ms | 116% | 2,6% | 597 MB |
| **Rendah (target VPS)** | **720 x 1280** | **28,2** | **33,3 ms** | **50,0 ms** | **132%** | **2,1%** | **648 MB** |
| Rendah tanpa kunci 30 FPS | 720 x 1280 | 32,6 | 33,3 ms | 45,8 ms | 130% | 2,0% | 629 MB |
| Canvas 2D | 720 x 1280 | 30,0 | 33,3 ms | 33,4 ms | 52% | 1,6% | 516 MB |

Cara membacanya:

- **Tinggi dan Sedang bukan untuk mesin tanpa GPU.** Antialias membuat CPU menghitung setiap piksel berkali-kali. Mode Otomatis tidak pernah memilih keduanya di mesin seperti ini.
- Mode Rendah berada tepat di batas pada 2 inti. Kelebihannya hanya sekitar 10% di atas 30 FPS, jadi beban lain di mesin yang sama langsung terasa.
- Canvas 2D jauh lebih ringan dan gerak pemainnya sama, tetapi pencahayaan dan teksturnya lebih sederhana.

## Siaran lengkap tanpa GPU

`deploy/stream.sh` di mesin 2 inti yang sama: Xvfb, Chrome, dan FFmpeg (H.264 720 x 1280, 30 FPS, 3 Mbps) menulis ke berkas lokal.

| Mode | FPS layar | Chrome | FFmpeg | Total |
|---|---:|---:|---:|---:|
| Rendah | 28,1 | 151% | 41% | 1,95 inti |
| Canvas 2D | 26,1 | 167% | 27% | 1,96 inti |

Dua inti habis terpakai. Lewat Xvfb, Canvas 2D kehilangan keunggulannya karena Chrome menyusun gambarnya dengan llvmpipe juga.

### Apakah cukup untuk VPS 4 sampai 8 vCPU?

Belum bisa dipastikan. Hitungan di atas menyisakan ruang pada 4 vCPU atau lebih, tetapi:

- vCPU berbagi bisa melambat saat tetangga sibuk, dan itu tidak bisa ditiru di sini.
- Pengujian terlama 23 menit, bukan 24 jam.
- Suara dan unggahan RTMP belum ikut diukur.

Langkah pastinya: jalankan `npm run bench -- --software` lalu `NFC_OUT=uji.mp4 NFC_SECONDS=60 deploy/stream.sh` di VPS yang akan dipakai, sebelum berlangganan jangka panjang.

## Dengan GPU

Belum diukur. Buka `http://localhost:4310/broadcast/bench.html` di laptop, tekan Mulai, dan hasilnya tersimpan di `data/benchmarks/`.

## Server

| Ukuran | Hasil |
|---|---|
| Satu tick simulasi (22 pemain, bola 4 sublangkah) | 0,2 ms rata-rata, 0,55 ms p95, dari batas 33 ms |
| Satu laga tanpa gambar | sekitar 0,2 detik di satu inti |
| Sisa musim (360 laga, 36 matchday, bursa transfer) | sekitar 65 detik di 2 inti |
| 1.000 komentar serentak | selesai diproses dalam sekitar 1,5 detik, tidak ada yang hilang |
| Data siaran | 276 byte per tick, sekitar 9,7 KB per detik per layar |
| Database setelah satu musim | sekitar 5 MB |

### Uji ketahanan

Server dijalankan 23 menit pada kecepatan 8x dengan 25 komentar tiap menit: 175 laga, 238 pemain penonton.

| | Awal | Menit 10 | Menit 23 |
|---|---:|---:|---:|
| RAM proses | 84 MB | 134 MB | 145 MB |
| Heap JavaScript | 10 MB | 17 MB | 24 MB |
| Jeda event loop p99 | 10,5 ms | 10,8 ms | 10,8 ms |

Tidak ada galat. RAM naik di awal lalu mendatar karena cache SQLite terisi. Uji 24 jam belum dilakukan.

## Yang membuat ringan

- **Instancing**: 23 tubuh bersendi digambar dengan 3 panggilan. Satu frame sekitar 40 panggilan pada mode Tinggi.
- **Cahaya jadi**: lampu stadion, genangan cahaya, dan bayangan dihitung di shader sederhana, tanpa shadow map waktu nyata. Bayangan pemain adalah proyeksi datar.
- **Panggang tekstur**: mode Rendah menggambar rumput, garis, dan penonton sekali ke tekstur saat laga dimulai.
- **Urutan gambar depan ke belakang**: piksel lapangan yang tertutup pemain dan tribun tidak dihitung dua kali.
- **Batas piksel**: mode Rendah tidak pernah menggambar lebih dari 720 piksel lebar.
- **Hemat jaringan**: posisi dikirim biner, statistik hanya bagian yang berubah.
- **Laga latar di worker thread**: sembilan laga lain tidak mengganggu siaran.

Turun mode terjadi sendiri bila FPS rendah selama sekitar sembilan detik.

## Mengukur di komputer sendiri

- Lewat browser: buka `http://localhost:4310/broadcast/bench.html`, tekan Mulai. Hasilnya tersimpan di `data/benchmarks/`.
- Lewat terminal: `npm run bench` (GPU) atau `npm run bench -- --software` (CPU). Hasilnya di `test-results/`.
