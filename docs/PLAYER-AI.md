# AI pemain

`packages/player-ai` memutuskan apa yang dilakukan setiap pemain. Semuanya algoritma lokal, tanpa model bahasa atau API.

## Persepsi

Pemain tidak melihat keadaan sebenarnya. Posisi orang lain diterima dengan jeda reaksi (lebih pendek bila antisipasi tinggi), dengan sedikit ketidakpastian, dan dengan bidang pandang sekitar 240 derajat. Pemain di belakang punggung hanya diperkirakan. Karena itu umpan bisa terpotong oleh bek yang tidak terlihat, dan kiper bisa mati langkah.

## Keputusan saat menguasai bola

Setiap beberapa ratus milidetik pembawa bola menilai pilihan: umpan ke tiap rekan (darat, terobosan, lambung, silang, pindah sisi), menggiring ke beberapa arah, menembak, menahan bola, dan membuang bola.

Semua pilihan dinilai dengan satuan yang sama, yaitu perkiraan peluang gol:

```
nilai = peluang berhasil x nilai titik tujuan - peluang gagal x kerugian bila bola hilang di sana
```

`pitchValue` adalah nilai penguasaan bola di suatu titik, dicocokkan dengan data simulasi per zona. Peluang umpan terpotong dihitung dari waktu tempuh tiap lawan ke lintasan bola, termasuk percepatan mereka. Pemain dengan keputusan buruk atau sedang tertekan mendapat gangguan lebih besar pada penilaiannya, jadi kesalahan muncul secara alami.

## Pergerakan tanpa bola

| Situasi | Perilaku |
|---|---|
| Menyerang | Bentuk formasi, tiga titik dukungan membentuk segitiga di sekitar bola, lari ke belakang garis, bek sayap menyusul, penyerang berpencar di kotak saat umpan silang |
| Bertahan | Satu pemain menekan, satu melapis, sisanya menjaga lawan dan jalur umpan. Garis bek naik turun mengikuti bola |
| Bola lepas | Pemain dengan waktu tempuh tercepat mengejar, yang lain menjaga bentuk |
| Bola mati | Posisi khusus untuk pojok, tendangan bebas, dan penalti. Pagar betis melompat |
| Tertinggal di menit akhir | Tim makin berani, kiper ikut maju pada sepak pojok terakhir |

Hanya satu atau dua orang mengejar bola. Pengerumunan bola diperiksa lewat lembar gambar taktis selama pengembangan.

## Peran

Sepuluh posisi memakai 30 atribut dengan bobot berbeda (`OVERALL_WEIGHTS`). Posisi menentukan tempat dasar dalam formasi, seberapa jauh ikut menyerang, dan tugas bertahan. Bermain di posisi asing menurunkan kemampuan sesuai `positionFit`.

## Gaya tim

| Gaya | Ciri |
|---|---|
| Penguasaan bola | Umpan pendek, lebar, risiko rendah, dukungan rapat |
| Serangan balik | Garis lebih dalam, langsung ke depan setelah merebut bola |
| Tekanan tinggi | Garis bek naik, menekan di wilayah lawan |
| Blok rendah | Rapat di depan kotak, jarang menekan |
| Seimbang | Tengah-tengah |

## Kiper

Menempati garis antara bola dan gawang, maju saat lawan sendirian, bereaksi setelah jeda, melangkah lalu terbang, memilih menangkap atau menepis, memotong umpan silang, dan mengalirkan bola ke rekan yang bebas.

## Kelelahan dan mental

Stamina turun oleh sprint dan menurunkan kecepatan, akurasi, dan reaksi. Moral memberi pengaruh kecil. Setiap pemain sesekali kehilangan konsentrasi sesaat, lebih sering saat lelah.

## Memeriksa keputusan

`decisionTrace.on = true` mencatat semua pilihan beserta nilainya pada keputusan terakhir. Halaman `broadcast/sandbox.html?seed=apa-saja&run=1&names=1` menjalankan engine langsung di browser untuk diamati. Opsi "tampilkan semua nama" dan "tampilan taktis" tersedia di dashboard.
