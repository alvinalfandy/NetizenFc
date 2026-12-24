# Game design document

## Inti pengalaman

Seorang penonton mengetik `!join`, melihat namanya masuk ke lapangan, menerima umpan, melewati bek, mencetak gol di menit terakhir, lalu namanya muncul di selebrasi dan statistik. Semua keputusan desain melayani momen itu.

Tiga janji yang tidak boleh dilanggar:

1. **Hasil tidak pernah diatur.** Skor adalah akibat dari umpan, tembakan, dan penyelamatan yang dihitung satu per satu.
2. **Pemain penonton adalah milik penontonnya.** Karier tersimpan permanen, tidak hilang saat server mati.
3. **Uang tidak membeli kemenangan.** Gift dan follow hanya berujung ucapan terima kasih.

## Putaran bermain

| Lama | Yang terjadi |
|---|---|
| Detik | Komentar menjadi kartu pemain di layar |
| Menit | Pemain masuk sebagai pengganti atau tampil di Rookie Match |
| Satu laga (sekitar 8 menit) | Rating, gol, pengalaman, dan kenaikan atribut |
| Satu matchday | Klasemen, pemulihan cedera, bursa transfer berkala |
| Satu musim (38 matchday) | Juara, Sepatu Emas, Pemain Terbaik, pinjaman kembali, musim baru |
| Banyak musim | OVR naik menuju potensi, trofi, Hall of Fame, pensiun |

## Susunan siaran satu laga

| Adegan | Lama | Isi |
|---|---|---|
| Pratinjau | 15 detik | Lambang, peringkat, form, pemain netizen yang ikut |
| Susunan pemain | 15 detik | Dua tim bergantian, pemain berbaris di belakang grafis |
| Babak pertama | 180 detik | 45 menit pertandingan dipadatkan 15 kali |
| Turun minum | 15 detik | Statistik dan grafik tekanan |
| Babak kedua | 180 detik | Termasuk waktu tambahan |
| Penutup | 45 detik | Pemain terbaik, statistik, perkembangan netizen, klasemen |

Waktu berhenti saat selebrasi dan replay, jadi laga dengan banyak gol berlangsung lebih lama. Mode waktu nyata 45 menit per babak tersedia dari dashboard untuk laga berikutnya.

## Pemain penonton

- Mulai setara: usia 17, OVR 57 sampai 61, potensi 78 sampai 94. Yang berbeda hanya sebaran 30 atribut.
- Satu akun, satu pemain. `!join` kedua menampilkan pemain yang sudah ada.
- Klub dipilih otomatis supaya penonton tersebar rata, dengan sedikit prioritas untuk klub yang sedang tayang.
- Pemain penonton diutamakan masuk susunan berdasarkan lamanya menunggu, tetapi tetap harus cocok dengan posisinya.
- Berkembang dari bermain (rating, menit, dan apa yang dilakukan di lapangan) dan dari latihan. Kenaikan melambat mendekati potensi.
- `!posisi` mengganti posisi utama. Posisi alternatif bisa langsung dipakai, posisi tetangga terbuka satu per delapan laga (paling banyak tiga). Atributnya tidak berubah, hanya cara OVR dihitung. Kiper dan pemain lapangan tidak bisa bertukar.
- Usia berjalan 0,25 tahun per musim sehingga karier panjang. Pemain penonton tidak pensiun sebelum usia 35 dan 300 laga. Angka ini bisa diubah di dashboard.

## Memastikan penonton cepat terlihat

1. Klub sedang tayang dan masih punya jatah pergantian: pemain baru langsung masuk antrean pengganti.
2. Sepuluh pemain atau lebih menunggu debut: laga berikutnya menjadi Rookie Match yang menampung sekitar 30 orang.
3. Selain itu: laga liga berikutnya dipilih dari pertandingan yang paling banyak berisi penonton aktif dan yang paling lama menunggu.

Kartu pendaftaran selalu mencantumkan perkiraan waktu tampil. Bila ratusan orang mendaftar bersamaan, kartu digabung menjadi daftar.

## Liga dan klub

Satu liga berisi 20 klub fiksi, 38 matchday, 380 laga. Satu laga per matchday disiarkan, sembilan lainnya disimulasikan dengan engine yang sama di belakang layar dan golnya muncul sebagai kabar dari stadion lain pada menit yang sesuai. Laga siaran dipilih dari nilai: penonton di dalamnya, persaingan papan atas, derby, dan penentuan gelar. Tuan rumah sedikit lebih tenang dan yakin: dua tim sama kuat berakhir menang kandang sekitar 44%, seri 29%, menang tandang 27%.

## Transfer dan ekonomi

Semua nominal virtual. Klub menilai kebutuhan posisi, usia, harga, dan sisa kontrak. Bursa kecil dibuka tiap lima matchday, bursa besar di tengah dan akhir musim. `!transfer <klub>` mencatat keinginan pemain dan memperbesar peluangnya, tetapi klub tetap harus mampu dan membutuhkan.

## Penghargaan

Pemain terbaik laga, tim terbaik pekan ini, Sepatu Emas, Raja Assist, Sarung Tangan Emas, Player of the Season, Young Player, MVP, transfer termahal, World Player (tiap empat musim), dan Hall of Fame.

## Berita

Hattrick, gol perdana, kelipatan gol karier, dan kenaikan OVR ke 70, 75, 80, 85, atau 90 milik pemain penonton menjadi berita terkini. Berita dari laga lain ditahan sampai laga siaran selesai supaya hasilnya tidak bocor. Transfer dan cedera juga diberitakan.

## Monetisasi dan keadilan

Seluruh fitur terkait gift mati secara bawaan dan bersifat kosmetik. Efek yang sudah siap: ucapan terima kasih, konfeti, sorak stadion, dan nama pendukung di papan LED sampai laga selesai. Semuanya lewat satu tipe data, `CosmeticEvent`, yang tidak memiliki kolom pemain, atribut, atau laga. Papan LED juga bisa diisi tulisan sendiri dari dashboard, dan admin bisa menampilkan pengumuman. Tidak ada deposit, taruhan, penarikan uang, atau penukaran aset virtual menjadi uang. Kebijakan platform harus diperiksa sebelum fitur apa pun diaktifkan.

## Keamanan komentar

Komentar adalah data, tidak pernah dijalankan. Hanya kata perintah dalam daftar tetap yang dikenali. Nama disaring dari kata kasar, promosi, tautan, dan penyamaran sebagai admin; bila ditolak diganti nama netral. Ada batas laju per akun, pembisuan spam, dan penolakan komentar ganda.

## Identitas visual

Biru dongker, hijau elektrik, putih, dan emas untuk penghargaan. Huruf Big Shoulders untuk angka dan judul, Sofia Sans Semi Condensed untuk teks. Potongan miring dipakai di papan skor, panel, dan kartu.

Penanda khasnya adalah **gelembung komentar**: nama pemain penonton selalu tampil dalam gelembung hijau, komentator berbicara lewat gelembung, dan kartu pemain baru berawal dari gelembung `!join`. Penonton langsung tahu siapa yang datang dari kolom komentar.
