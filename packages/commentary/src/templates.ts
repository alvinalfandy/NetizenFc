/**
 * Kalimat komentator. Placeholder:
 *  {p} pemain utama, {P} nama kapital, {PPP} nama kapital diseru, {q} pemain kedua,
 *  {t} tim pemain utama, {o} tim lawan, {gk} kiper, {min} menit, {x} angka khusus,
 *  {skor} skor urut papan skor, {unggul} skor dengan gol {t} disebut lebih dulu.
 * Kalimat berawalan * hanya dipakai di laga liga, karena menyebut poin.
 */
export type TemplateKey =
  | 'kickoff' | 'second_half' | 'half_time' | 'half_time_goalless' | 'full_time_win' | 'full_time_draw' | 'added'
  | 'goal' | 'goal_header' | 'goal_long' | 'goal_penalty' | 'goal_freekick' | 'goal_own' | 'goal_late' | 'goal_viewer'
  | 'goal_open_score' | 'goal_equal' | 'goal_lead' | 'goal_extend' | 'goal_reply' | 'goal_hattrick' | 'goal_brace' | 'assist'
  | 'shot' | 'shot_long' | 'shot_header' | 'shot_volley' | 'shot_big' | 'shot_freekick' | 'penalty_run'
  | 'save_catch' | 'save_parry' | 'save_fingertip' | 'penalty_saved' | 'wide' | 'wide_big' | 'over' | 'post' | 'bar' | 'blocked' | 'cross_blocked'
  | 'build_own' | 'build_mid' | 'build_final' | 'through' | 'cross' | 'switch' | 'long_ball' | 'dribble' | 'dribble_viewer' | 'tackle' | 'tackle_slide' | 'interception' | 'press_win' | 'counter' | 'claim' | 'punch' | 'clearance' | 'bad_touch'
  | 'foul' | 'foul_slide' | 'yellow' | 'red' | 'red_second' | 'penalty' | 'freekick_direct' | 'corner' | 'offside' | 'injury' | 'sub' | 'sub_viewer'
  | 'idle_level' | 'idle_lead' | 'idle_late_chase' | 'idle_possession' | 'idle_goalless' | 'idle_title' | 'idle_derby' | 'idle_viewer' | 'elsewhere';

export const TEMPLATES: Record<TemplateKey, readonly string[]> = {
  kickoff: [
    'Peluit dibunyikan! {t} memulai laga melawan {o}!',
    '*Kick-off! {t} dan {o} siap berebut tiga poin!',
    'Bola bergulir! Selamat menyaksikan {t} kontra {o}!',
    'Dan dimulai! Sentuhan pertama milik {t}!',
  ],
  second_half: [
    'Babak kedua dimulai! Skor sementara {skor}.',
    'Kembali bergulir! 45 menit penentuan, {skor}!',
    'Kedua tim kembali ke lapangan. {t} memulai babak kedua!',
  ],
  half_time: [
    'Turun minum! Skor {skor} di babak pertama.',
    'Peluit panjang babak pertama! {skor} untuk sementara.',
    'Jeda dulu, pemirsa. {skor}, dan semuanya masih mungkin!',
  ],
  half_time_goalless: [
    'Turun minum tanpa gol. Siapa yang akan memecah kebuntuan?',
    'Babak pertama selesai 0-0. Pertahanan kedua tim masih kokoh!',
  ],
  full_time_win: [
    'Selesai! {t} menang {unggul} atas {o}!',
    '*Peluit akhir! Tiga poin untuk {t}! {skor}!',
    'Peluit akhir! {t} keluar sebagai pemenang, {unggul}!',
    'Tuntas! {t} pulang dengan senyum lebar, {unggul}!',
  ],
  full_time_draw: [
    '*Selesai! {skor}, kedua tim berbagi angka.',
    '*Peluit akhir! {skor}. Satu poin untuk masing-masing tim.',
    'Peluit akhir! {skor}, kedua tim sama kuat.',
    'Berakhir imbang {skor}! Tidak ada yang mau mengalah hari ini.',
  ],
  added: ['Tambahan waktu {x} menit!', 'Wasit menambah {x} menit. Masih ada waktu!', 'Papan elektronik menunjukkan {x} menit tambahan!'],

  goal: [
    'GOOOL! {PPP} TAK TERBENDUNG!',
    'MASUUUK! {P} menggetarkan jala {o}!',
    'GOOOL! {P} DINGIN SEKALI DI DEPAN GAWANG!',
    'GOL! Penyelesaian kelas atas dari {P}!',
    'GOOOL UNTUK {T}! {P} yang mencatatkan namanya!',
    'BOLA DI DALAM GAWANG! {P} MELAKUKANNYA!',
  ],
  goal_header: [
    'GOOOL! {P} TERBANG DAN MENYUNDULNYA MASUK!',
    'SUNDULAN MAUT! {P} menang di udara dan GOL!',
    'GOL LEWAT KEPALA! {P} melompat paling tinggi!',
  ],
  goal_long: [
    'GOOOL DARI JARAK JAUH! {P} MELEPAS ROKET {x} KM/JAM!',
    'ASTAGA! {P} DARI LUAR KOTAK PENALTI! GOOOL!',
    'TENDANGAN GELEDEK {P}! Kiper hanya bisa menatap!',
  ],
  goal_penalty: ['GOL PENALTI! {P} mengeksekusi dengan tenang!', 'MASUK! {P} tidak menyia-nyiakan titik putih!'],
  goal_freekick: ['GOOOL TENDANGAN BEBAS! {P} MELENGKUNGKANNYA DENGAN SEMPURNA!', 'INDAH SEKALI! Tendangan bebas {P} bersarang di gawang!'],
  goal_own: ['GOL BUNUH DIRI! Bola berbelok masuk dari {p}!', 'Oh tidak! {p} salah membuang bola ke gawang sendiri!'],
  goal_late: [
    'GOOOL DI MENIT {min}! {PPP} DI SAAT PALING GENTING!',
    'DRAMA! MENIT {min} DAN {P} MENCETAK GOL!',
    'TIDAK BISA DIPERCAYA! {P} DI MENIT {min}!',
  ],
  goal_viewer: [
    'GOOOL! {PPP}! DARI KOLOM KOMENTAR KE PAPAN SKOR!',
    '{PPP}! PENONTON KITA MENCETAK GOL!',
    'GOOOL {P}! Netizen beraksi, jala bergetar!',
  ],
  goal_open_score: ['Kebuntuan pecah! {t} unggul {unggul}.', 'Gol pembuka untuk {t}! {skor}.'],
  goal_equal: ['Skor kembali imbang, {skor}!', '{t} menyamakan kedudukan! {skor}!', 'Balas! Kini {skor}!'],
  goal_lead: ['{t} berbalik memimpin {unggul}!', '{t} kembali unggul, {unggul}!'],
  goal_extend: ['{t} menjauh, {unggul}!', 'Keunggulan {t} melebar menjadi {unggul}!'],
  goal_reply: ['{t} memperkecil jarak, {skor}. Belum selesai!', 'Harapan untuk {t}! Kini {skor}.'],
  goal_hattrick: ['HATTRICK! {P} MENCETAK GOL KETIGANYA!', 'TIGA GOL! Malam ini milik {P}!'],
  goal_brace: ['Gol kedua {p} di laga ini!', 'Dua gol untuk {p}! Sedang panas sekali!'],
  assist: ['Umpan matang dari {q}!', '{q} yang melayani dengan sempurna!', 'Assist cantik {q}!'],

  shot: [
    '{p} melepaskan tembakan!',
    'Dicoba langsung oleh {p}!',
    '{p} menembak...',
    'Sepakan dari {p}!',
    '{p} mencari sudut gawang!',
  ],
  shot_long: [
    '{PPP}! Tendangan dari luar kotak penalti!',
    '{p} mencoba peruntungan dari jauh!',
    'Dari jarak {x} meter, {p} menembak!',
    '{p} tidak ragu, langsung dihajar dari luar kotak!',
  ],
  shot_header: ['Sundulan {p}!', '{p} menanduk bola!', '{p} menang duel udara, disundul!'],
  shot_volley: ['Langsung disambar {p}!', '{p} menembak tanpa kontrol!', 'Sekali sentuh dari {p}!'],
  shot_big: [
    'PELUANG EMAS! {p} di depan gawang!',
    '{P} TINGGAL BERHADAPAN DENGAN KIPER!',
    'Kesempatan besar untuk {p}!',
  ],
  shot_freekick: ['{p} mengambil tendangan bebas... langsung ke gawang!', 'Tendangan bebas {p} melewati pagar betis!'],
  penalty_run: ['{p} berlari... menendang!', '{p} mengambil ancang-ancang di titik putih...'],

  save_catch: [
    'Aman di pelukan {gk}.',
    '{gk} menangkapnya dengan mantap.',
    'Tepat ke arah {gk}, tidak masalah.',
    '{gk} sudah membaca arah bola.',
  ],
  save_parry: [
    'DITEPIS! {gk} menggagalkan {q}!',
    'Kiper {t} terbang menyelamatkan timnya!',
    'PENYELAMATAN! {gk} luar biasa!',
    '{gk} berkata tidak kepada {q}!',
  ],
  save_fingertip: [
    'UJUNG JARI {gk}! Penyelamatan gemilang!',
    'LUAR BIASA {GK}! Bola masih sempat disentuh!',
    'Bagaimana bisa?! {gk} menyelamatkan gawang {t}!',
  ],
  penalty_saved: ['PENALTI DIGAGALKAN! {GK} PAHLAWANNYA!', '{gk} MEMBACA ARAHNYA! Penalti {q} ditepis!'],
  wide: ['Melebar tipis!', 'Bola ke luar, {p} memegang kepala.', 'Belum menemui sasaran.', 'Sepakan {p} masih melenceng.', 'Menyamping dari gawang {o}.'],
  wide_big: [
    'Sudah tinggal berhadapan dengan kiper, malah melebar!',
    'YA AMPUN {P}! Peluang seperti itu terbuang!',
    '{p} tidak percaya! Harusnya itu gol!',
  ],
  over: ['Melambung di atas mistar!', 'Terlalu tinggi dari {p}.', 'Bola terbang ke tribun penonton!'],
  post: ['KENA TIANG! {p} nyaris mencetak gol!', 'TIANG GAWANG menyelamatkan {o}!', 'TIAAANG! Sial sekali {p}!'],
  bar: ['MISTAR! Bola {p} membentur mistar gawang!', 'Dihalau mistar! {p} hanya kurang beruntung!'],
  blocked: ['Diblok oleh {p}!', '{p} pasang badan!', 'Dihadang {p}, pertahanan yang berani!'],
  cross_blocked: ['Umpan silang {q} diblok {p}.', '{p} menutup ruang {q} dengan baik.'],

  build_own: ['{t} membangun dari belakang lewat {p}.', '{p} tenang di area sendiri.', '{p} kepada {q}, masih di wilayah {t}.', '{t} memancing {o} keluar.'],
  build_mid: [
    '{p} kepada {q}.', '{q} menerima dari {p}.', '{p} mengatur tempo di tengah.', 'Dari {p}, ke {q}.', '{t} menyusun serangan lewat {p}.',
    '{p} mencari celah.', '{q} kini membawa bola untuk {t}.', '{t} mengalirkan bola dari kaki ke kaki.',
  ],
  build_final: ['{t} mengurung pertahanan {o}!', '{p} di sepertiga akhir, ada {q}.', '{q} mendapat bola di area berbahaya!', '{t} mencari jalan masuk.', '{p} mengutak-atik pertahanan {o}.'],
  through: ['Umpan terobosan {p}... {q} mengejar!', '{p} melihat lari {q}!', 'Bola terobosan cantik dari {p}!', '{p} membelah pertahanan {o}!'],
  cross: ['{p} mengirim umpan silang!', 'Bola melayang ke kotak penalti dari {p}!', '{p} mencari {q} di tengah!', 'Umpan silang {p}...'],
  switch: ['{p} memindahkan serangan ke sisi lain.', 'Pindah sisi dari {p}, {q} punya ruang.'],
  long_ball: ['Bola panjang dari {p}.', '{p} langsung ke depan, mencari {q}.'],
  dribble: ['{p} melewati {q}!', 'Gocekan {p}! {q} tertinggal!', '{p} meliuk, {q} terkecoh!', 'Satu lawan dilewati {p}!'],
  dribble_viewer: ['{P} melewati {q}! Keren sekali!', 'Lihat {P}! {q} dibuat terdiam!', 'Netizen {P} menari di depan {q}!'],
  tackle: ['Tekel bersih {p}!', '{p} merebut bola dari {q}.', '{q} kehilangan bola, direbut {p}!'],
  tackle_slide: ['Tekel luncur {p}! Tepat waktu!', '{p} meluncur dan bersih!'],
  interception: ['Dipotong {p}!', '{p} membaca umpan {q}.', 'Umpan {q} jatuh ke kaki {p}.'],
  press_win: ['{t} merebut bola di area berbahaya!', 'Tekanan tinggi {t} berhasil! {p} dapat bola!'],
  counter: ['Serangan balik {t}!', '{t} keluar cepat! {p} memimpin serangan balik!', 'Transisi kilat dari {t}!'],
  claim: ['{gk} keluar dan menangkap umpan silang.', '{gk} menguasai udara.'],
  punch: ['{gk} meninju bola!', 'Ditinju keluar oleh {gk}!'],
  clearance: ['Dibuang {p}.', '{p} menyapu bola jauh ke depan.', 'Bahaya dihalau {p}.'],
  bad_touch: ['Kontrol {p} kurang sempurna.', 'Bola terlepas dari kaki {p}!'],

  foul: ['Pelanggaran {p} terhadap {q}.', 'Wasit meniup peluit, {q} dijatuhkan {p}.', '{q} dilanggar {p}.'],
  foul_slide: ['Tekel keras {p} kepada {q}!', '{p} terlambat! {q} terkapar!'],
  yellow: ['Kartu kuning untuk {p}!', '{p} masuk buku catatan wasit.', 'Kuning! {p} harus hati-hati sekarang.'],
  red: ['KARTU MERAH! {P} DIUSIR! {t} bermain dengan {x} orang!', 'MERAH LANGSUNG untuk {p}! Bencana bagi {t}!'],
  red_second: ['KUNING KEDUA! {P} HARUS MENINGGALKAN LAPANGAN!', 'Kartu kuning kedua untuk {p}, dan itu berarti MERAH!'],
  penalty: ['PENALTI UNTUK {T}! Wasit menunjuk titik putih!', 'TITIK PUTIH! {t} mendapat hadiah penalti!'],
  freekick_direct: ['Tendangan bebas di posisi berbahaya untuk {t}. {p} bersiap.', '{p} berdiri di depan bola. Jarak tembak!'],
  corner: ['Sepak pojok untuk {t}.', '{t} mendapat sepak pojok. {p} yang akan mengambil.', 'Pojok untuk {t}, bek-bek jangkung maju!'],
  offside: ['Offside! {p} terlalu cepat berlari.', 'Bendera terangkat. {p} terjebak offside.', '{p} offside tipis.'],
  injury: ['{p} terkapar kesakitan. Tim medis masuk.', 'Kabar buruk untuk {t}, {p} tampaknya cedera.'],
  sub: ['Pergantian {t}: {p} masuk menggantikan {q}.', '{p} masuk, {q} ditarik keluar.'],
  sub_viewer: ['{P} MASUK LAPANGAN! Selamat berjuang, netizen!', 'Inilah saatnya! {P} masuk menggantikan {q}!'],

  idle_level: ['{skor}, laga masih terbuka lebar.', 'Kedua tim saling mengukur kekuatan.', 'Siapa yang akan mencetak gol berikutnya?', 'Imbang {skor}. Satu momen bisa mengubah segalanya.'],
  idle_lead: ['{t} memimpin {unggul}, {o} harus mencari jawaban.', '{t} memegang kendali dengan skor {unggul}.', '{o} masih tertinggal, {skor}.', 'Menit {min}, {t} di atas angin.'],
  idle_late_chase: ['Waktu semakin tipis untuk {o}!', '{o} mendorong semua pemain ke depan!', 'Menit {min}, {o} mengejar gol penyeimbang!'],
  idle_possession: ['{t} mendominasi penguasaan bola, {x} persen.', 'Bola lebih banyak di kaki {t}, {x} persen.'],
  idle_goalless: ['Belum ada gol. Ketik !join, siapa tahu kamu pemecah kebuntuannya!', 'Masih kacamata, tapi peluang terus berdatangan.', 'Pertahanan kedua tim belum tertembus.', 'Menit {min}, papan skor masih kosong.'],
  idle_title: ['{t} tinggal selangkah menuju gelar juara!', 'Kalau skor ini bertahan, {t} juara!'],
  idle_derby: ['Ini derby, pemirsa. Gengsi dipertaruhkan!', 'Tensi derby {t} kontra {o} terasa sampai tribun!'],
  idle_viewer: ['{P} sedang bermain untuk {t}. Dukung di kolom komentar!', 'Perhatikan {P}, netizen kita di lini {t}!'],
  elsewhere: ['Kabar dari laga lain: {x}', 'Gol di stadion lain! {x}'],
};
