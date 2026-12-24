import type { ReactNode } from 'react';
import { matchHref } from '../router.ts';
import type { ClubBrief, FixtureItem } from '../types.ts';
import { Crest } from './football.tsx';

function Side({ club, home }: { club: ClubBrief | null; home: boolean }): ReactNode {
  return <span className={home ? 'fx-home' : 'fx-away'}><Crest id={club?.id} size={20} /><span>{club?.name ?? '-'}</span></span>;
}

/** Satu matchday. Laga yang sudah selesai menuju statistiknya. */
export function FixtureTable({ rows, onAir }: { rows: readonly FixtureItem[]; onAir?: string | undefined }): ReactNode {
  return (
    <ul className="fixtures">
      {rows.map((f) => {
        const inside = (
          <>
            <Side club={f.home} home />
            <span className="fx-mid">{f.result ? `${f.result.home} - ${f.result.away}` : onAir === `lg-${f.id}` ? 'tayang' : 'vs'}</span>
            <Side club={f.away} home={false} />
          </>
        );
        return <li key={f.id}>{f.result ? <a href={matchHref(f.result.matchId)}>{inside}</a> : <div>{inside}</div>}</li>;
      })}
    </ul>
  );
}
