import type { ReactNode } from 'react';
import type { MatchEvent } from '@nfc/shared';
import { num } from '../format.ts';

type Who = (id: string | undefined) => string;

/** Kalimat pendek untuk satu kejadian. Urutan pemain mengikuti emit() di match engine. */
function describe(e: MatchEvent, who: Who, team: string): string {
  const a = who(e.playerId);
  const b = who(e.player2Id);
  switch (e.type) {
    case 'kickoff': return `Kick-off, bola untuk ${team}`;
    case 'second_half': return 'Babak kedua dimulai';
    case 'half_time': return 'Turun minum';
    case 'full_time': return 'Peluit akhir';
    case 'added_time': return `Tambahan waktu ${num(e.value ?? 0)} menit`;
    case 'goal': {
      if (e.detail === 'own') return `Gol bunuh diri ${a}`;
      const how = { penalty: ' dari penalti', freekick: ' dari tendangan bebas', header: ' lewat sundulan', long: ' dari jarak jauh' }[e.detail ?? ''] ?? '';
      return `Gol ${a}${how}${e.player2Id ? `, umpan ${b}` : ''}`;
    }
    case 'shot_saved': return `Tembakan ${b} ditahan ${a}`;
    case 'shot_blocked': return e.detail === 'cross' ? `Umpan silang ${b} diblok ${a}` : `Tembakan ${b} diblok ${a}`;
    case 'shot_wide': return `Tembakan ${a} ${e.detail === 'over' ? 'melambung' : 'melebar'}`;
    case 'shot_post': return `Tembakan ${a} membentur ${e.detail === 'bar' ? 'mistar' : 'tiang'}`;
    case 'penalty': return `Penalti untuk ${team}`;
    case 'penalty_saved': return `Penalti ${b} ditahan ${a}`;
    case 'penalty_missed': return `Penalti ${a} gagal`;
    case 'foul': return `Pelanggaran ${a} terhadap ${b}`;
    case 'yellow': return `Kartu kuning untuk ${a}`;
    case 'red': return `Kartu merah untuk ${a}${e.detail === 'second' ? ', kuning kedua' : ''}`;
    case 'injury': return `${a} cedera`;
    case 'substitution': return `${a} masuk menggantikan ${b}`;
    case 'offside': return `${a} offside`;
    case 'corner': return `Sepak pojok untuk ${team}`;
    default: return e.type;
  }
}

const BIG = new Set<MatchEvent['type']>(['goal', 'red', 'penalty', 'penalty_saved', 'penalty_missed', 'half_time', 'full_time', 'second_half']);

export function EventFeed({ events, names, teams }: { events: readonly MatchEvent[]; names: Readonly<Record<string, string>>; teams: readonly [string, string] }): ReactNode {
  const who: Who = (id) => (id && names[id]) || 'pemain akademi';
  return (
    <ol className="feed">
      {events.map((e) => (
        <li key={e.id} data-big={BIG.has(e.type) ? '' : undefined} data-side={e.side ?? undefined}>
          <time>{e.added > 0 ? `${e.minute}+${e.added}'` : `${e.minute}'`}</time>
          <span>{describe(e, who, e.side === null ? '' : teams[e.side])}</span>
        </li>
      ))}
    </ol>
  );
}
