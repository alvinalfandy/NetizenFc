import type { Rng } from '@nfc/shared';

/** Daftar nama umum untuk merangkai pemain fiktif. Bukan daftar pemain sungguhan. */
const FIRST_ID = [
  'Bagas', 'Raka', 'Dimas', 'Fajar', 'Galang', 'Yoga', 'Rizal', 'Andra', 'Satria', 'Bima', 'Arya', 'Damar', 'Ilham', 'Gilang',
  'Wahyu', 'Teguh', 'Surya', 'Panji', 'Rangga', 'Bayu', 'Candra', 'Hendra', 'Irfan', 'Joko', 'Krisna', 'Lutfi', 'Maulana', 'Nanda',
  'Okta', 'Rendi', 'Sandi', 'Taufik', 'Vino', 'Wisnu', 'Zaki', 'Made', 'Ketut', 'Wayan', 'Komang', 'Gede', 'Baso', 'Togar',
  'Binsar', 'Poltak', 'Marthen', 'Elias', 'Otniel', 'Yunus', 'Farel', 'Naufal', 'Rafli', 'Daffa', 'Haikal', 'Iqbal', 'Ardi',
  'Bintang', 'Cakra', 'Dirga', 'Elang', 'Guntur', 'Haris', 'Jaya', 'Kemal', 'Langit', 'Mahesa', 'Nugi', 'Prabu', 'Rimba', 'Samudra',
];
const LAST_ID = [
  'Pratama', 'Saputra', 'Wijaya', 'Nugroho', 'Santoso', 'Hidayat', 'Kurniawan', 'Setiawan', 'Ramadhan', 'Firmansyah', 'Prasetyo',
  'Gunawan', 'Siregar', 'Nasution', 'Simanjuntak', 'Harahap', 'Lubis', 'Sitompul', 'Tampubolon', 'Sinaga', 'Mahendra', 'Adiputra',
  'Suardana', 'Wirawan', 'Sudarsana', 'Hasanudin', 'Rahman', 'Wibowo', 'Purnomo', 'Susanto', 'Kusuma', 'Permana', 'Anggara',
  'Baskoro', 'Cahyono', 'Darmawan', 'Effendi', 'Hakim', 'Iskandar', 'Januar', 'Lesmana', 'Maheswara', 'Nirwana', 'Pamungkas',
  'Rusdianto', 'Sasongko', 'Triadi', 'Utama', 'Wardana', 'Yudhistira', 'Zulkarnain', 'Batubara', 'Manurung', 'Pangaribuan',
  'Rumbewas', 'Kambuaya', 'Wanggai', 'Tuharea', 'Latumeten', 'Manuputty', 'Lasut', 'Tombokan', 'Mokoginta', 'Palimbong', 'Tandiari',
  'Kalua', 'Mandagi', 'Sembiring', 'Ginting', 'Perangin', 'Arsyad', 'Baharudin', 'Syahputra', 'Alamsyah', 'Fadillah', 'Hermawan',
  'Irawan', 'Junaedi', 'Kartika', 'Laksana', 'Mulyana', 'Nurdin', 'Oktavian', 'Pradana', 'Sanjaya', 'Suryadi', 'Wicaksono', 'Yulianto',
];
const FOREIGN: Record<string, { first: string[]; last: string[] }> = {
  Brasil: {
    first: ['Caio', 'Renan', 'Murilo', 'Davi', 'Igor', 'Breno', 'Otavio', 'Nilton'],
    last: ['Tavares', 'Queiroz', 'Barreto', 'Peixoto', 'Galvao', 'Siqueira', 'Bastos', 'Furtado'],
  },
  Jepang: {
    first: ['Haruki', 'Sora', 'Ren', 'Kaito', 'Yuma', 'Riku', 'Daichi'],
    last: ['Morikawa', 'Aizawa', 'Tachibana', 'Kurosaki', 'Hayami', 'Nishioka', 'Fujimori'],
  },
  Argentina: {
    first: ['Bautista', 'Ignacio', 'Tomas', 'Ezequiel', 'Facundo', 'Lautaro'],
    last: ['Quiroga', 'Ledesma', 'Villalba', 'Ibarra', 'Montenegro', 'Arrieta', 'Bustos'],
  },
  Senegal: {
    first: ['Mamadou', 'Cheikh', 'Ousmane', 'Lamine', 'Babacar', 'Assane'],
    last: ['Ndoye', 'Fall', 'Sarr', 'Thiam', 'Cissokho', 'Dieng', 'Faye'],
  },
  Belanda: {
    first: ['Bram', 'Sven', 'Thijs', 'Ruben', 'Jesse', 'Niek'],
    last: ['Vermeer', 'Hoekstra', 'Brouwer', 'Kuipers', 'Postma', 'Dijkman', 'Verhoef'],
  },
  Korea: {
    first: ['Min-jun', 'Ji-ho', 'Seo-jun', 'Do-yun', 'Tae-min'],
    last: ['Hwang', 'Seong', 'Baek', 'Moon', 'Kwak', 'Shim'],
  },
};
const FOREIGN_KEYS = Object.keys(FOREIGN);

export interface GeneratedName {
  full: string;
  /** Nama pendek untuk layar. */
  display: string;
  nationality: string;
}

/** Rangkai nama NPC. `taken` mencegah nama tampilan ganda dalam satu klub. */
export function generateName(rng: Rng, taken: Set<string>, foreignRate = 0.14): GeneratedName {
  for (let i = 0; i < 40; i++) {
    let first: string;
    let last: string;
    let nationality = 'Indonesia';
    if (rng.chance(foreignRate)) {
      nationality = rng.pick(FOREIGN_KEYS);
      const f = FOREIGN[nationality]!;
      first = rng.pick(f.first);
      last = rng.pick(f.last);
    } else {
      first = rng.pick(FIRST_ID);
      last = rng.pick(LAST_ID);
    }
    const display = i < 25 ? last : `${first[0]}. ${last}`;
    if (taken.has(display)) continue;
    taken.add(display);
    return { full: `${first} ${last}`, display, nationality };
  }
  const n = `Pemain ${taken.size + 1}`;
  taken.add(n);
  return { full: n, display: n, nationality: 'Indonesia' };
}
