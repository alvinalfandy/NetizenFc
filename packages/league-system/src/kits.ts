import type { KitColors } from '@nfc/shared';
import type { ClubDef } from './clubs.ts';

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Jarak warna yang mendekati persepsi mata (redmean). 0..765. */
export function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

const twoTone = (k: KitColors): boolean => k.pattern === 'stripes' || k.pattern === 'halves' || k.pattern === 'hoops';

/** Kemiripan dua jersey: makin besar makin mudah dibedakan di layar kecil. */
export function kitContrast(a: KitColors, b: KitColors): number {
  let d = colorDistance(a.shirt, b.shirt);
  if (twoTone(a)) d = Math.min(d, colorDistance(a.shirt2, b.shirt) * 1.25);
  if (twoTone(b)) d = Math.min(d, colorDistance(a.shirt, b.shirt2) * 1.25);
  return d;
}

/** Warna rumput; jersey yang terlalu mirip rumput sulit dilihat. */
const GRASS = '#1F7A3A';
const GK_POOL: readonly KitColors[] = [
  { shirt: '#F472B6', shirt2: '#BE185D', pattern: 'solid', shorts: '#BE185D', socks: '#F472B6', number: '#FFFFFF' },
  { shirt: '#C6F432', shirt2: '#3F6212', pattern: 'solid', shorts: '#1A2E05', socks: '#C6F432', number: '#1A2E05' },
  { shirt: '#38BDF8', shirt2: '#075985', pattern: 'solid', shorts: '#075985', socks: '#38BDF8', number: '#FFFFFF' },
  { shirt: '#FB923C', shirt2: '#7C2D12', pattern: 'solid', shorts: '#7C2D12', socks: '#FB923C', number: '#FFFFFF' },
  { shirt: '#A78BFA', shirt2: '#4C1D95', pattern: 'solid', shorts: '#4C1D95', socks: '#A78BFA', number: '#FFFFFF' },
  { shirt: '#94A3B8', shirt2: '#1E293B', pattern: 'solid', shorts: '#1E293B', socks: '#94A3B8', number: '#FFFFFF' },
];

export interface MatchKits {
  home: KitColors;
  away: KitColors;
  homeGk: KitColors;
  awayGk: KitColors;
}

/** Pilih jersey yang kontras: tuan rumah selalu kandang, tamu berganti bila bentrok, kiper beda dari semuanya. */
export function resolveKits(home: ClubDef, away: ClubDef): MatchKits {
  const h = home.home;
  // Jersey ketiga netral dipakai hanya bila kandang dan tandang sama-sama bentrok.
  const { primary, secondary, accent } = away.colors;
  const plain = (shirt: string): KitColors => ({
    shirt, shirt2: primary, pattern: 'sleeves', shorts: primary, socks: shirt, number: colorDistance(shirt, '#FFFFFF') > 300 ? '#FFFFFF' : '#0F172A',
  });
  const thirds: KitColors[] = [
    plain(secondary),
    plain(accent),
    { shirt: '#F8FAFC', shirt2: primary, pattern: 'sleeves', shorts: '#F8FAFC', socks: '#F8FAFC', number: '#0F172A' },
    { shirt: '#0F172A', shirt2: primary, pattern: 'sleeves', shorts: '#0F172A', socks: '#0F172A', number: '#FFFFFF' },
  ];
  const options = [away.away, away.home, ...thirds].map((k, i) => ({
    k,
    s: Math.min(kitContrast(h, k), 340) + Math.min(colorDistance(k.shirt, GRASS), 160) * 0.4 + (i === 1 ? 70 : 0) - (i > 1 ? 90 : 0),
  }));
  options.sort((a, b) => b.s - a.s);
  const a = options[0]!.k;
  const pick = (used: KitColors[]): KitColors => {
    let best = GK_POOL[0]!;
    let bs = -1;
    for (const g of GK_POOL) {
      const s = Math.min(...used.map((u) => colorDistance(g.shirt, u.shirt)), ...used.map((u) => colorDistance(g.shirt, u.shirt2) * 1.6));
      if (s > bs) {
        bs = s;
        best = g;
      }
    }
    return best;
  };
  const homeGk = pick([h, a]);
  const awayGk = pick([h, a, homeGk]);
  return { home: h, away: a, homeGk, awayGk };
}
