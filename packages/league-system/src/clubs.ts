import type { FormationName, KitColors, KitPattern, PlayStyle } from '@nfc/shared';

export interface ClubDef {
  id: string;
  name: string;
  short: string;
  city: string;
  nickname: string;
  colors: { primary: string; secondary: string; accent: string };
  home: KitColors;
  away: KitColors;
  stadium: string;
  capacity: number;
  coach: string;
  formation: FormationName;
  style: PlayStyle;
  /** 1..100 */
  reputation: number;
  /** Kas awal dalam euro virtual. */
  budget: number;
  /** Kualitas akademi 1..20. */
  academy: number;
  /** Rata-rata overall skuad inti saat dunia dibuat. */
  level: number;
  rivals: string[];
}

const kit = (shirt: string, shirt2: string, pattern: KitPattern, shorts: string, socks: string, number: string): KitColors => ({
  shirt, shirt2, pattern, shorts, socks, number,
});

const M = 1_000_000;

/** Dua puluh klub fiktif NETIZEN PREMIER LEAGUE. Semua identitas orisinal. */
export const CLUBS: readonly ClubDef[] = [
  {
    id: 'bekasi-united', name: 'Bekasi United', short: 'BKU', city: 'Bekasi', nickname: 'Laskar Bambu',
    colors: { primary: '#F97316', secondary: '#101828', accent: '#FFFFFF' },
    home: kit('#F97316', '#101828', 'sleeves', '#101828', '#F97316', '#FFFFFF'),
    away: kit('#F8FAFC', '#F97316', 'sash', '#F8FAFC', '#F8FAFC', '#101828'),
    stadium: 'Arena Industri Raya', capacity: 38000, coach: 'Hendro Wicaksana', formation: '4-3-3', style: 'high-press',
    reputation: 74, budget: 34 * M, academy: 15, level: 69, rivals: ['jakarta-garuda', 'bogor-rangers'],
  },
  {
    id: 'bandung-city', name: 'Bandung City', short: 'BDC', city: 'Bandung', nickname: 'Pangeran Gunung',
    colors: { primary: '#1D4ED8', secondary: '#FFFFFF', accent: '#93C5FD' },
    home: kit('#1D4ED8', '#FFFFFF', 'pinstripe', '#1D4ED8', '#1D4ED8', '#FFFFFF'),
    away: kit('#E2E8F0', '#1D4ED8', 'chevron', '#1E3A8A', '#E2E8F0', '#1E3A8A'),
    stadium: 'Stadion Parahyangan Baru', capacity: 45000, coach: 'Asep Rukmana', formation: '4-2-3-1', style: 'possession',
    reputation: 86, budget: 52 * M, academy: 17, level: 72, rivals: ['jakarta-garuda'],
  },
  {
    id: 'jakarta-garuda', name: 'Jakarta Garuda', short: 'JKG', city: 'Jakarta', nickname: 'Sang Garuda',
    colors: { primary: '#DC2626', secondary: '#FFFFFF', accent: '#F5C542' },
    home: kit('#DC2626', '#FFFFFF', 'chevron', '#FFFFFF', '#DC2626', '#FFFFFF'),
    away: kit('#111827', '#F5C542', 'sash', '#111827', '#111827', '#F5C542'),
    stadium: 'Garuda Colosseum', capacity: 62000, coach: 'Ridwan Halilintar', formation: '4-3-3', style: 'possession',
    reputation: 90, budget: 61 * M, academy: 16, level: 73, rivals: ['bandung-city', 'surabaya-mariners'],
  },
  {
    id: 'surabaya-mariners', name: 'Surabaya Mariners', short: 'SBM', city: 'Surabaya', nickname: 'Armada Perak',
    colors: { primary: '#0F766E', secondary: '#FFFFFF', accent: '#F5C542' },
    home: kit('#0F766E', '#FFFFFF', 'stripes', '#0B3B38', '#0F766E', '#FFFFFF'),
    away: kit('#FEF3C7', '#0F766E', 'center', '#0F766E', '#FEF3C7', '#0B3B38'),
    stadium: 'Dermaga Perak Arena', capacity: 50000, coach: 'Bagus Darmaji', formation: '4-4-2', style: 'counter',
    reputation: 84, budget: 47 * M, academy: 16, level: 71, rivals: ['malang-phoenix', 'jakarta-garuda'],
  },
  {
    id: 'malang-phoenix', name: 'Malang Phoenix', short: 'MLP', city: 'Malang', nickname: 'Api Abadi',
    colors: { primary: '#E11D48', secondary: '#FBBF24', accent: '#FFFFFF' },
    home: kit('#E11D48', '#FBBF24', 'halves', '#881337', '#E11D48', '#FFFFFF'),
    away: kit('#FBBF24', '#881337', 'hoops', '#881337', '#FBBF24', '#881337'),
    stadium: 'Kawah Api Stadium', capacity: 42000, coach: 'Wisnu Baskara', formation: '3-4-3', style: 'high-press',
    reputation: 79, budget: 36 * M, academy: 15, level: 70, rivals: ['surabaya-mariners'],
  },
  {
    id: 'bali-ocean', name: 'Bali Ocean', short: 'BLO', city: 'Denpasar', nickname: 'Ombak Dewata',
    colors: { primary: '#06B6D4', secondary: '#FFFFFF', accent: '#0E3A5B' },
    home: kit('#06B6D4', '#0E3A5B', 'hoops', '#0E3A5B', '#06B6D4', '#FFFFFF'),
    away: kit('#FB7185', '#FFFFFF', 'sleeves', '#FFFFFF', '#FB7185', '#FFFFFF'),
    stadium: 'Samudra Dewata Arena', capacity: 30000, coach: 'I Gede Arsana', formation: '4-2-3-1', style: 'possession',
    reputation: 82, budget: 44 * M, academy: 13, level: 71, rivals: ['makassar-warriors'],
  },
  {
    id: 'makassar-warriors', name: 'Makassar Warriors', short: 'MKW', city: 'Makassar', nickname: 'Prajurit Timur',
    colors: { primary: '#7F1D1D', secondary: '#F3E3C3', accent: '#D4A017' },
    home: kit('#7F1D1D', '#F3E3C3', 'solid', '#F3E3C3', '#7F1D1D', '#F3E3C3'),
    away: kit('#F3E3C3', '#7F1D1D', 'stripes', '#7F1D1D', '#F3E3C3', '#7F1D1D'),
    stadium: 'Benteng Layar Stadium', capacity: 36000, coach: 'Daeng Mappadeceng', formation: '4-4-2', style: 'counter',
    reputation: 80, budget: 38 * M, academy: 14, level: 70, rivals: ['bali-ocean', 'manado-sharks'],
  },
  {
    id: 'medan-titans', name: 'Medan Titans', short: 'MDT', city: 'Medan', nickname: 'Raksasa Deli',
    colors: { primary: '#6D28D9', secondary: '#FFFFFF', accent: '#C4B5FD' },
    home: kit('#6D28D9', '#FFFFFF', 'sash', '#4C1D95', '#6D28D9', '#FFFFFF'),
    away: kit('#F5F3FF', '#6D28D9', 'pinstripe', '#6D28D9', '#F5F3FF', '#4C1D95'),
    stadium: 'Titan Deli Arena', capacity: 40000, coach: 'Sahala Hutapea', formation: '5-3-2', style: 'low-block',
    reputation: 75, budget: 31 * M, academy: 13, level: 68, rivals: ['padang-lions', 'palembang-eagles'],
  },
  {
    id: 'semarang-royals', name: 'Semarang Royals', short: 'SMR', city: 'Semarang', nickname: 'Seribu Gerbang',
    colors: { primary: '#BE185D', secondary: '#F5C542', accent: '#FFFFFF' },
    home: kit('#BE185D', '#F5C542', 'center', '#BE185D', '#BE185D', '#FFFFFF'),
    away: kit('#FFFFFF', '#BE185D', 'hoops', '#BE185D', '#FFFFFF', '#BE185D'),
    stadium: 'Stadion Lawang Agung', capacity: 33000, coach: 'Bambang Sutedja', formation: '4-2-3-1', style: 'balanced',
    reputation: 73, budget: 29 * M, academy: 14, level: 68, rivals: ['solo-knights', 'yogyakarta-crown'],
  },
  {
    id: 'solo-knights', name: 'Solo Knights', short: 'SLK', city: 'Surakarta', nickname: 'Ksatria Bengawan',
    colors: { primary: '#111827', secondary: '#E5E7EB', accent: '#EF4444' },
    home: kit('#1F2937', '#E5E7EB', 'halves', '#111827', '#1F2937', '#EF4444'),
    away: kit('#E5E7EB', '#EF4444', 'sleeves', '#E5E7EB', '#E5E7EB', '#111827'),
    stadium: 'Balai Ksatria', capacity: 28000, coach: 'Panji Kusumadinata', formation: '4-4-2', style: 'low-block',
    reputation: 71, budget: 27 * M, academy: 13, level: 67, rivals: ['yogyakarta-crown', 'semarang-royals'],
  },
  {
    id: 'bogor-rangers', name: 'Bogor Rangers', short: 'BGR', city: 'Bogor', nickname: 'Rusa Hujan',
    colors: { primary: '#166534', secondary: '#FDE68A', accent: '#FFFFFF' },
    home: kit('#166534', '#FDE68A', 'chevron', '#FDE68A', '#166534', '#FDE68A'),
    away: kit('#FDE68A', '#166534', 'sash', '#166534', '#FDE68A', '#166534'),
    stadium: 'Rimba Raya Park', capacity: 25000, coach: 'Dadang Suhendra', formation: '4-3-3', style: 'balanced',
    reputation: 66, budget: 21 * M, academy: 15, level: 66, rivals: ['bekasi-united', 'depok-wolves'],
  },
  {
    id: 'tangerang-galaxy', name: 'Tangerang Galaxy', short: 'TGX', city: 'Tangerang', nickname: 'Bintang Barat',
    colors: { primary: '#4338CA', secondary: '#22D3EE', accent: '#FFFFFF' },
    home: kit('#4338CA', '#22D3EE', 'sleeves', '#312E81', '#4338CA', '#FFFFFF'),
    away: kit('#A5F3FC', '#4338CA', 'halves', '#312E81', '#A5F3FC', '#312E81'),
    stadium: 'Galaxy Dome', capacity: 32000, coach: 'Kevin Tanujaya', formation: '3-5-2', style: 'possession',
    reputation: 72, budget: 41 * M, academy: 12, level: 68, rivals: ['depok-wolves', 'jakarta-garuda'],
  },
  {
    id: 'depok-wolves', name: 'Depok Wolves', short: 'DPW', city: 'Depok', nickname: 'Serigala Malam',
    colors: { primary: '#475569', secondary: '#A3E635', accent: '#FFFFFF' },
    home: kit('#475569', '#A3E635', 'pinstripe', '#1E293B', '#475569', '#A3E635'),
    away: kit('#A3E635', '#1E293B', 'center', '#1E293B', '#A3E635', '#1E293B'),
    stadium: 'Kandang Serigala', capacity: 22000, coach: 'Yusril Hamdani', formation: '4-3-3', style: 'high-press',
    reputation: 63, budget: 18 * M, academy: 14, level: 65, rivals: ['bogor-rangers', 'tangerang-galaxy'],
  },
  {
    id: 'yogyakarta-crown', name: 'Yogyakarta Crown', short: 'YGC', city: 'Yogyakarta', nickname: 'Mahkota Selatan',
    colors: { primary: '#CA8A04', secondary: '#14321F', accent: '#FFFFFF' },
    home: kit('#14321F', '#CA8A04', 'stripes', '#14321F', '#14321F', '#FFFFFF'),
    away: kit('#EAB308', '#14321F', 'solid', '#14321F', '#EAB308', '#14321F'),
    stadium: 'Mahkota Stadium', capacity: 30000, coach: 'Ki Haryo Sasmito', formation: '4-2-3-1', style: 'balanced',
    reputation: 74, budget: 28 * M, academy: 16, level: 68, rivals: ['solo-knights', 'semarang-royals'],
  },
  {
    id: 'palembang-eagles', name: 'Palembang Eagles', short: 'PLE', city: 'Palembang', nickname: 'Elang Musi',
    colors: { primary: '#FACC15', secondary: '#111111', accent: '#FFFFFF' },
    home: kit('#FACC15', '#111111', 'sleeves', '#111111', '#FACC15', '#111111'),
    away: kit('#1F2937', '#FACC15', 'hoops', '#1F2937', '#1F2937', '#FACC15'),
    stadium: 'Sayap Musi Stadium', capacity: 35000, coach: 'Rahmat Syafei', formation: '4-3-3', style: 'counter',
    reputation: 76, budget: 32 * M, academy: 13, level: 69, rivals: ['medan-titans', 'padang-lions'],
  },
  {
    id: 'samarinda-thunder', name: 'Samarinda Thunder', short: 'SMT', city: 'Samarinda', nickname: 'Petir Mahakam',
    colors: { primary: '#1E3A8A', secondary: '#FDE047', accent: '#FFFFFF' },
    home: kit('#1E3A8A', '#FDE047', 'sash', '#1E3A8A', '#FDE047', '#FDE047'),
    away: kit('#FDE047', '#1E3A8A', 'sleeves', '#1E3A8A', '#FDE047', '#1E3A8A'),
    stadium: 'Petir Mahakam Arena', capacity: 34000, coach: 'Syarif Pangestu', formation: '3-4-3', style: 'counter',
    reputation: 77, budget: 39 * M, academy: 12, level: 69, rivals: ['batam-pirates'],
  },
  {
    id: 'batam-pirates', name: 'Batam Pirates', short: 'BTP', city: 'Batam', nickname: 'Bajak Laut Selat',
    colors: { primary: '#18181B', secondary: '#EF4444', accent: '#FFFFFF' },
    home: kit('#18181B', '#EF4444', 'hoops', '#18181B', '#EF4444', '#FFFFFF'),
    away: kit('#F4F4F5', '#18181B', 'halves', '#18181B', '#F4F4F5', '#EF4444'),
    stadium: 'Teluk Bajak Stadium', capacity: 20000, coach: 'Raja Fahmi', formation: '3-5-2', style: 'high-press',
    reputation: 61, budget: 24 * M, academy: 10, level: 65, rivals: ['samarinda-thunder', 'padang-lions'],
  },
  {
    id: 'padang-lions', name: 'Padang Lions', short: 'PDL', city: 'Padang', nickname: 'Singa Minang',
    colors: { primary: '#9F1239', secondary: '#FBBF24', accent: '#FFFFFF' },
    home: kit('#9F1239', '#FBBF24', 'pinstripe', '#111827', '#9F1239', '#FBBF24'),
    away: kit('#FFFFFF', '#9F1239', 'center', '#FFFFFF', '#FFFFFF', '#9F1239'),
    stadium: 'Gonjong Emas Arena', capacity: 27000, coach: 'Syahrul Chaniago', formation: '5-3-2', style: 'low-block',
    reputation: 69, budget: 23 * M, academy: 13, level: 66, rivals: ['medan-titans', 'palembang-eagles'],
  },
  {
    id: 'manado-sharks', name: 'Manado Sharks', short: 'MDS', city: 'Manado', nickname: 'Hiu Utara',
    colors: { primary: '#0369A1', secondary: '#FFFFFF', accent: '#7DD3FC' },
    home: kit('#0369A1', '#7DD3FC', 'center', '#FFFFFF', '#0369A1', '#FFFFFF'),
    away: kit('#F97373', '#FFFFFF', 'stripes', '#7F1D1D', '#F97373', '#FFFFFF'),
    stadium: 'Karang Utara Stadium', capacity: 24000, coach: 'Jantje Rompas', formation: '4-4-2', style: 'counter',
    reputation: 65, budget: 20 * M, academy: 12, level: 66, rivals: ['makassar-warriors', 'papua-stars'],
  },
  {
    id: 'papua-stars', name: 'Papua Stars', short: 'PPS', city: 'Jayapura', nickname: 'Mutiara Timur',
    colors: { primary: '#059669', secondary: '#F5C542', accent: '#FFFFFF' },
    home: kit('#059669', '#F5C542', 'chevron', '#064E3B', '#059669', '#FFFFFF'),
    away: kit('#FFFFFF', '#059669', 'sleeves', '#059669', '#FFFFFF', '#064E3B'),
    stadium: 'Lembah Mutiara Stadium', capacity: 30000, coach: 'Marthen Yoku', formation: '4-3-3', style: 'counter',
    reputation: 78, budget: 30 * M, academy: 18, level: 70, rivals: ['manado-sharks'],
  },
];

export const CLUB_BY_ID: ReadonlyMap<string, ClubDef> = new Map(CLUBS.map((c) => [c.id, c]));

export function isDerby(a: string, b: string): boolean {
  return (CLUB_BY_ID.get(a)?.rivals.includes(b) ?? false) || (CLUB_BY_ID.get(b)?.rivals.includes(a) ?? false);
}

/** Cari klub dari teks bebas penonton: nama, singkatan, atau kota. */
export function findClub(text: string): ClubDef | null {
  const q = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (q.length < 3) return null;
  const exact = CLUBS.find((c) => c.name.toLowerCase() === q || c.short.toLowerCase() === q || c.city.toLowerCase() === q || c.id === q);
  if (exact) return exact;
  return CLUBS.find((c) => c.name.toLowerCase().includes(q) || c.nickname.toLowerCase().includes(q)) ?? null;
}
