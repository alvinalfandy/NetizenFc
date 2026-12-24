# Match engine

`packages/match-engine` menghitung pertandingan 11 lawan 11 tanpa grafis. Tidak ada skor yang ditentukan lebih dulu dan tidak ada animasi yang mendikte hasil: gol terjadi hanya bila seluruh bola melewati garis di antara tiang dan di bawah mistar.

## Dunia

- Lapangan 105 x 68 meter, titik (0,0) di tengah, x memanjang, y melebar, z tinggi. Koordinat render terpisah sepenuhnya.
- Tick tetap 30 Hz. Bola diintegrasikan empat kali per tick (120 Hz) dengan deteksi tabrakan kontinu, sehingga tembakan 150 km/jam pun tidak menembus tiang atau garis.
- Satu babak siaran berisi 210 detik fisika yang diputar 1,17 kali lebih cepat menjadi 180 detik tayang. Jam pertandingan berjalan 12,9 detik per detik fisika. Kecepatan lari dan bola tetap ukuran nyata.
- `halfSeconds: 2700` menghasilkan laga waktu nyata penuh. Tempo keputusan ikut melambat.

## Fase

`PreKickoff → Play ⇄ DeadBall → Goal → PreKickoff … → HalfTime → … → FullTime`

Bola mati: kick-off, lemparan ke dalam, tendangan gawang, sepak pojok, tendangan bebas, penalti. Masing-masing punya lama minimum dan maksimum. Pengambilnya dipilih dari atribut (crossing, tendangan bebas, penalti) dan jarak. Jam berhenti saat selebrasi, dan waktu yang terbuang karena pelanggaran, cedera, gol, dan pergantian menjadi waktu tambahan.

## Fisika bola

Hambatan udara, gravitasi, pantulan, gesekan gulir, putaran samping (melengkung) dan putaran atas atau bawah. Tiang dan mistar memantulkan bola sesuai titik benturnya. Jaring menahan bola dari dalam maupun dari luar. Umpan darat dan lambung dihitung mundur dari tujuan lewat pemecah di `ball-physics/solver.ts`, lalu diberi galat manusiawi.

## Dari niat menjadi hasil

1. AI memilih tindakan, misalnya umpan ke titik tertentu.
2. Engine menambah galat sudut dan tenaga. Besarnya bergantung pada atribut, tekanan lawan, kelelahan, kaki lemah, dan apakah ditendang langsung.
3. Bola meluncur. Siapa pun yang menjangkaunya lebih dulu boleh menyentuhnya, sesuai jarak, ketinggian, dan kemampuan kontrol.
4. Statistik ditulis dari yang terjadi, bukan dari niat.

| Kejadian | Cara dihitung |
|---|---|
| Kontrol bola | Peluang dari first touch, kecepatan bola, tekanan. Sentuhan buruk membuat bola lepas |
| Tekel | Jarak, sudut, kecepatan relatif, atribut. Bisa bersih, meleset, atau pelanggaran |
| Gocekan | Duel percepatan dan arah melawan bek terdekat |
| Blok | Badan bek yang dilewati lintasan tembakan. Pantulannya bisa menjadi gol, bola liar, atau sepak pojok |
| Kiper | Waktu reaksi, langkah, lalu terbang dengan kecepatan dari atribut diving. Tangkap, tepis, atau ujung jari ditentukan oleh kerasnya bola dan jauhnya jangkauan |
| Offside | Dinilai saat bola ditendang. Ada jebakan offside dari garis bek |
| Kartu | Tingkat bahaya tekel, posisi (pelanggaran profesional), dan akumulasi |
| Cedera | Benturan dan kelelahan. Pemain diganti atau tim bermain dengan sepuluh orang |

## Pergantian dan tim

Lima pergantian per tim (tujuh di Rookie Match). Prioritas: cedera, kiper, pemain penonton yang baru mendaftar, lalu pergantian taktis. Dua jatah disimpan sampai menit 78 untuk penonton baru. Tim yang kehilangan kiper memakai pemain lapangan bila jatah habis.

## Statistik dan rating

Statistik tim dan pemain dihitung dari kejadian: penguasaan bola, tembakan (tepat, melenceng, diblok), xG, umpan, tekel, intersep, sapuan, duel udara, jarak tempuh, dan lainnya.

Rating 1 sampai 10 punya sumber nilai berbeda per posisi. Kiper mendapat nilai dari penyelamatan dan nirbobol, bek dari tekel, intersep, dan gawang bersih. Dalam 300 laga simulasi, 38% Pemain Terbaik adalah kiper atau bek.

xG memakai regresi logistik dari jarak dan sudut yang dicocokkan dengan sekitar 2.900 tembakan hasil engine ini sendiri (`scripts/xg-fit.ts`). Angka xG hanya statistik dan bahan pertimbangan AI, tidak pernah menentukan gol.

## Replay

Frame yang sudah disiarkan disimpan di ring buffer 15 detik (sekitar 125 KB). Replay gol adalah potongan frame itu, bukan simulasi ulang, jadi tidak mungkin berbeda dari kejadian aslinya. Ujinya membandingkan setiap byte.

## Determinisme

`checksum()` merangkum seluruh frame, skor, dan keadaan RNG. Engine tidak memakai `Math.random`, waktu sistem, atau urutan objek yang tidak tentu. Input dari luar (pergantian, taktik) dicatat bersama nomor tick sehingga bisa diputar ulang. Laga yang direkam untuk siaran dan laga latar tanpa rekaman harus menghasilkan checksum yang sama; ujinya membandingkan keduanya pada lima seed.

## Menjalankan tanpa gambar

```ts
import { MatchEngine } from '@nfc/match-engine';
const e = new MatchEngine(config, { record: false });
const hasil = e.runToEnd(); // sekitar 0,18 detik per laga di satu inti
```

`npm run sim -- 300 --md laporan.md` memainkan 300 laga dan memeriksa 29 ukuran terhadap rentang wajar. Hasil terakhir ada di [TEST-REPORT.md](TEST-REPORT.md).

## Yang masih kurang

- Penguasaan bola ditentukan gaya bermain (penguasaan bola lawan blok rendah berakhir sekitar 58 banding 42), hampir tidak oleh kekuatan tim. Tim yang jauh lebih kuat menang lewat peluang (13 tembakan banding 3), bukan lewat penguasaan.
- Sepak pojok sekitar 3,3 per laga. Lebih baik dari versi awal (1,9) tetapi masih di bawah kesan siaran nyata.
- Tembakan dari luar kotak lebih sering menjadi gol daripada sepak bola nyata (sekitar 12% dari jarak 20 sampai 25 meter). Disengaja sebagian karena laga dipadatkan, tetapi layak ditinjau lagi.
- Tidak ada VAR, advantage, atau perpanjangan waktu.
- Mode waktu nyata 45 menit hanya diuji sebagian (jam dan stabilitas), belum disetel seperti mode siaran.
