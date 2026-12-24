import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import type { FormMarkView, KitColors, PlayerLook } from '@nfc/shared';
import { HAIR, SKIN } from '../render/view.ts';

export function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
/** Warna teks yang terbaca di atas warna klub. */
export const inkOn = (hex: string): string => (lum(hex) > 0.56 ? '#070F1F' : '#FFFFFF');

export function vars(v: Record<string, string | number>): CSSProperties {
  return v as CSSProperties;
}

export function Crest({ id, size, className }: { id: string | null; size: number; className?: string }): ReactNode {
  const [bad, setBad] = useState(false);
  if (!id || bad) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path d="M8 8h48v26c0 14-12 20-24 26C20 54 8 48 8 34z" fill="#1E3358" stroke="#9DB2D3" strokeWidth="3" />
      </svg>
    );
  }
  return <img src={`/assets/clubs/${id}.svg`} width={size} height={size} className={className} alt="" onError={() => setBad(true)} />;
}

/** Teks satu baris yang dikecilkan sampai muat, supaya nama panjang tidak terpotong. */
export function Fit({ children, className, min = 0.5, align = 'left' }: { children: string; className?: string; min?: number; align?: 'left' | 'center' | 'right' }): ReactNode {
  const box = useRef<HTMLSpanElement>(null);
  const txt = useRef<HTMLSpanElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const fit = (): void => {
      const w = box.current?.clientWidth ?? 0;
      const t = txt.current?.scrollWidth ?? 0;
      setK(t > w && t > 0 ? Math.max(min, w / t) : 1);
    };
    fit();
    // Ukur ulang setelah huruf siaran selesai dimuat.
    let on = true;
    void document.fonts.ready.then(() => on && fit());
    return () => {
      on = false;
    };
  }, [children, min]);
  return (
    <span ref={box} className={`fit ${className ?? ''}`} style={{ textAlign: align }}>
      {/* Isi yang kepanjangan selalu rata awal menurut CSS, jadi titik skalanya di kiri untuk semua perataan. */}
      <span ref={txt} style={{ transform: k < 1 ? `scale(${k})` : undefined, transformOrigin: '0 60%' }}>{children}</span>
    </span>
  );
}

export function Form({ marks, size = 34 }: { marks: readonly FormMarkView[]; size?: number }): ReactNode {
  if (marks.length === 0) return null;
  return (
    <span className="form">
      {marks.slice(-5).map((m, i) => (
        <i key={i} data-m={m} style={{ width: size, height: size, fontSize: size * 0.68, lineHeight: `${size}px` }}>{m === 'W' ? 'M' : m === 'D' ? 'S' : 'K'}</i>
      ))}
    </span>
  );
}

let uid = 0;
const useUid = (): string => useState(() => `u${++uid}`)[0];

function KitPattern({ kit, id }: { kit: KitColors; id: string }): ReactNode {
  const c = kit.shirt2;
  switch (kit.pattern) {
    case 'stripes': return <g clipPath={`url(#${id})`} fill={c}>{[22, 46, 70].map((x) => <rect key={x} x={x} y="0" width="11" height="100" />)}</g>;
    case 'pinstripe': return <g clipPath={`url(#${id})`} fill={c}>{[20, 34, 48, 62, 76].map((x) => <rect key={x} x={x} y="0" width="3" height="100" />)}</g>;
    case 'hoops': return <g clipPath={`url(#${id})`} fill={c}>{[24, 48, 72].map((y) => <rect key={y} x="0" y={y} width="100" height="12" />)}</g>;
    case 'halves': return <g clipPath={`url(#${id})`} fill={c}><rect x="50" y="0" width="50" height="100" /></g>;
    case 'sash': return <g clipPath={`url(#${id})`} fill={c}><path d="M12 14L30 6L88 82L74 96Z" /></g>;
    case 'center': return <g clipPath={`url(#${id})`} fill={c}><rect x="41" y="0" width="18" height="100" /></g>;
    case 'chevron': return <g clipPath={`url(#${id})`} fill={c}><path d="M0 34L50 52L100 34V48L50 66L0 48Z" /></g>;
    case 'sleeves': return <g clipPath={`url(#${id})`} fill={c}><path d="M0 0H26L20 46H0ZM100 0H74L80 46H100Z" /></g>;
    default: return null;
  }
}

/** Ikon jersey dengan motif dan nomor asli pemain. */
export function Shirt({ kit, number, size }: { kit: KitColors; number: number; size: number }): ReactNode {
  const id = useUid();
  const d = 'M31 8L42 13Q50 18 58 13L69 8L95 24L86 45L76 40V93H24V40L14 45L5 24Z';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs><clipPath id={id}><path d={d} /></clipPath></defs>
      <path d={d} fill={kit.shirt} />
      <KitPattern kit={kit} id={id} />
      <path d={d} fill="none" stroke="#070F1F" strokeOpacity="0.55" strokeWidth="3" strokeLinejoin="round" />
      <path d="M41 12Q50 20 59 12" fill="none" stroke={kit.shirt2} strokeWidth="4" />
      <text x="50" y="70" textAnchor="middle" fontFamily="Big Shoulders Variable" fontWeight="900" fontSize="44" fill={kit.number} stroke={kit.pattern === 'solid' || kit.pattern === 'sleeves' ? 'none' : lum(kit.number) > 0.5 ? '#0B1730' : '#FFFFFF'} strokeWidth="9" strokeLinejoin="round" paintOrder="stroke">{number}</text>
    </svg>
  );
}

/** Potret pemain dari data penampilannya: warna kulit, gaya rambut, dan jersey. */
export function Avatar({ look, kit, size, className }: { look: PlayerLook; kit: Pick<KitColors, 'shirt' | 'shirt2'>; size: number; className?: string }): ReactNode {
  const skin = SKIN[look.skin % SKIN.length]!;
  const hair = HAIR[look.hairColor % HAIR.length]!;
  const h = look.hair % 8;
  const top = 'M61 78C58 46 78 32 100 32C122 32 142 46 139 78C134 62 124 58 100 58C76 58 66 62 61 78Z';
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} aria-hidden="true">
      {h === 2 && <circle cx="100" cy="66" r="50" fill={hair} />}
      {h === 6 && <path d="M56 74C52 34 78 26 100 26C122 26 148 34 144 74L150 128H128L132 80H68L72 128H50Z" fill={hair} />}
      {h === 5 && <circle cx="100" cy="27" r="16" fill={hair} />}
      <path d="M82 118H118V146C118 156 82 156 82 146Z" fill={skin} />
      <path d="M82 124C90 134 110 134 118 124V136C108 143 92 143 82 136Z" fill="#000" opacity="0.16" />
      <path d="M14 200C16 164 40 154 80 144C86 154 114 154 120 144C160 154 184 164 186 200Z" fill={kit.shirt} />
      <path d="M80 144C86 158 114 158 120 144L127 147C118 168 82 168 73 147Z" fill={kit.shirt2} />
      <path d="M14 200C16 164 40 154 80 144L62 200Z" fill="#000" opacity="0.12" />
      <ellipse cx="63" cy="90" rx="7" ry="11" fill={skin} />
      <ellipse cx="137" cy="90" rx="7" ry="11" fill={skin} />
      <path d="M64 78C64 50 80 42 100 42C120 42 136 50 136 78C136 106 122 130 100 130C78 130 64 106 64 78Z" fill={skin} />
      <path d="M100 42C120 42 136 50 136 78C136 106 122 130 100 130C112 118 116 100 114 78C112 58 108 48 100 42Z" fill="#000" opacity="0.07" />
      {h !== 3 && (h === 4 ? <path d="M88 22H112L118 58H82ZM64 74C64 60 72 50 82 47V58C74 62 70 68 64 74ZM136 74C136 60 128 50 118 47V58C126 62 130 68 136 74Z" fill={hair} /> : <path d={h === 1 ? 'M63 76C62 50 80 38 100 38C120 38 138 50 137 76C131 60 122 55 100 55C78 55 69 60 63 76Z' : top} fill={hair} />)}
      {h === 7 && <path d="M66 92C70 118 84 132 100 132C116 132 130 118 134 92C130 104 120 106 100 106C80 106 70 104 66 92Z" fill={hair} opacity="0.9" />}
      <path d="M78 80Q85 75 92 79M108 79Q115 75 122 80" stroke={hair} strokeWidth="4" strokeLinecap="round" fill="none" />
      <circle cx="85" cy="89" r="4.2" fill="#0B1222" />
      <circle cx="115" cy="89" r="4.2" fill="#0B1222" />
      <path d="M88 111Q100 119 112 111" stroke={h === 7 ? '#FFFFFF' : '#0B1222'} strokeOpacity={h === 7 ? 0.8 : 0.55} strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Nama penonton selalu tampil sebagai gelembung komentar: tanda ia datang dari kolom komentar. */
export function Name({ children, viewer, className }: { children: string; viewer: boolean; className?: string }): ReactNode {
  return <span className={`${viewer ? 'netizen' : 'plain'} ${className ?? ''}`}>{children}</span>;
}

/** "Bekasi United" menjadi dua baris: kota dan julukan. */
export function splitName(n: string): [string, string] {
  const i = n.indexOf(' ');
  return i < 0 ? ['', n] : [n.slice(0, i), n.slice(i + 1)];
}

export const num = (v: number, d = 0): string => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
