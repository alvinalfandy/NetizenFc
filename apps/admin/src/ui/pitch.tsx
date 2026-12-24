import type { ReactNode } from 'react';
import { type FormationName, FORMATIONS, type FormationSlot, PITCH } from '@nfc/shared';

const L = PITCH.LENGTH;
const W = PITCH.WIDTH;

/** Jarak dari gawang sendiri, 0 sampai 1, untuk separuh lapangan milik tim itu. */
const depth = (s: FormationSlot): number => (s.pos === 'GK' ? 0.07 : 0.27 + s.depthAtt * 0.6);

function Lines(): ReactNode {
  const box = (x: number, dir: 1 | -1): ReactNode => (
    <>
      <path d={`M${x} ${W / 2 - PITCH.BOX_HALF_W}h${dir * PITCH.BOX_DEPTH}v${PITCH.BOX_HALF_W * 2}h${-dir * PITCH.BOX_DEPTH}`} />
      <path d={`M${x} ${W / 2 - PITCH.SIX_HALF_W}h${dir * PITCH.SIX_DEPTH}v${PITCH.SIX_HALF_W * 2}h${-dir * PITCH.SIX_DEPTH}`} />
    </>
  );
  return (
    <g className="pitch-lines">
      <rect x="0.4" y="0.4" width={L - 0.8} height={W - 0.8} />
      <path d={`M${L / 2} 0V${W}`} />
      <circle cx={L / 2} cy={W / 2} r={PITCH.CIRCLE_R} />
      {box(0, 1)}
      {box(L, -1)}
    </g>
  );
}

/** Dua formasi berhadapan: tuan rumah di kiri, tamu di kanan. */
export function PitchDuel({ home, away, label }: { home: FormationName; away: FormationName; label: string }): ReactNode {
  return (
    <svg className="pitch" viewBox={`0 0 ${L} ${W}`} role="img" aria-label={label}>
      <Lines />
      <g className="dots-home">{FORMATIONS[home].map((s) => <circle key={s.label} cx={depth(s) * (L / 2)} cy={W / 2 - s.y} r="2.1" />)}</g>
      <g className="dots-away">{FORMATIONS[away].map((s) => <circle key={s.label} cx={L - depth(s) * (L / 2)} cy={W / 2 + s.y} r="2.1" />)}</g>
    </svg>
  );
}

/** Satu formasi memenuhi seluruh lapangan, menyerang ke kanan, lengkap dengan nama posisinya. */
export function PitchTeam({ formation }: { formation: FormationName }): ReactNode {
  const x = (s: FormationSlot): number => (s.pos === 'GK' ? 7 : 24 + s.depthAtt * 66);
  return (
    <svg className="pitch" viewBox={`0 0 ${L} ${W}`} role="img" aria-label={`Formasi ${formation}`}>
      <Lines />
      {FORMATIONS[formation].map((s) => (
        <g key={s.label} className="slot" transform={`translate(${x(s)} ${W / 2 - s.y})`}>
          <circle r="4.3" />
          <text y="1.3">{s.pos}</text>
        </g>
      ))}
    </svg>
  );
}
