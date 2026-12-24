import { type ReactNode, useState } from 'react';
import { type FormMarkView, POSITION_LABELS, type Position } from '@nfc/shared';
import { num } from '../format.ts';
import { useLive } from '../live.ts';
import { clubHref, playerHref } from '../router.ts';
import type { ClubBrief } from '../types.ts';

export function Crest({ id, size }: { id: string | null | undefined; size: number }): ReactNode {
  const [missing, setMissing] = useState<string | null>(null);
  const box = { width: size, height: Math.round(size * (7 / 6)) };
  if (!id || missing === id) {
    return (
      <svg className="crest" {...box} viewBox="0 0 120 140" aria-hidden="true">
        <path d="M14 14H106V78C106 104 84 118 60 130C36 118 14 104 14 78Z" fill="#16294C" stroke="#9DB2D3" strokeWidth="7" strokeLinejoin="miter" />
      </svg>
    );
  }
  return <img className="crest" {...box} src={`/assets/clubs/${id}.svg`} alt="" loading="lazy" onError={() => setMissing(id)} />;
}

/** Singkatan klub. Tim dadakan tidak ada di daftar klub, jadi disingkat dari namanya. */
export function useShortName(): (id: string, name: string) => string {
  const clubs = useLive((s) => s.clubs);
  return (id, name) => clubs.find((c) => c.id === id)?.short ?? name.split(' ').map((w) => w[0]).join('').toUpperCase();
}

export function ClubLink({ club, short = false, size = 22 }: { club: ClubBrief | null; short?: boolean; size?: number }): ReactNode {
  if (!club) return <span className="muted">Tanpa klub</span>;
  return (
    <a className="club-link" href={clubHref(club.id)} title={short ? club.name : undefined}>
      <Crest id={club.id} size={size} />
      <span>{short ? club.short : club.name}</span>
    </a>
  );
}

/** Gelembung komentar emas: penanda yang sama dengan layar siaran bagi pemain dari kolom komentar. */
export function ViewerMark(): ReactNode {
  return (
    <svg className="viewer-mark" width="13" height="13" viewBox="0 0 13 13" role="img" aria-label="Pemain penonton">
      <path d="M1 1H12V9H6L3 12V9H1Z" fill="currentColor" />
    </svg>
  );
}

export function PlayerLink({ id, name, viewer }: { id: string | null; name: string; viewer: boolean }): ReactNode {
  const inside = (
    <>
      {name}
      {viewer && <ViewerMark />}
    </>
  );
  const cls = `player-link${viewer ? ' is-viewer' : ''}`;
  // Pemain pengisi laga rookie tidak tersimpan, jadi tidak punya halaman.
  return id && !id.startsWith('tmp-') ? <a className={cls} href={playerHref(id)}>{inside}</a> : <span className={cls}>{inside}</span>;
}

const MARKS: Record<FormMarkView, [letter: string, word: string]> = { W: ['M', 'Menang'], D: ['S', 'Seri'], L: ['K', 'Kalah'] };

export function FormMarks({ marks }: { marks: readonly FormMarkView[] }): ReactNode {
  if (marks.length === 0) return <span className="muted nowrap">Belum main</span>;
  return (
    <span className="form-marks">
      {marks.map((m, i) => <abbr key={i} data-mark={m} title={MARKS[m][1]}>{MARKS[m][0]}</abbr>)}
    </span>
  );
}

export function Pos({ p }: { p: Position }): ReactNode {
  return <abbr className="pos" title={POSITION_LABELS[p]}>{p}</abbr>;
}

export function Rating({ v }: { v: number }): ReactNode {
  return <span className="rating" data-high={v >= 8 ? '' : undefined}>{num(v, 1)}</span>;
}
