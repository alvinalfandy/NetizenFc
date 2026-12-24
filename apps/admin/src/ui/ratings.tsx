import { type ReactNode, useState } from 'react';
import type { PlayerMatchStats, Position, Side } from '@nfc/shared';
import { num } from '../format.ts';
import type { LiveSnapshot, MatchPlayerRow } from '../types.ts';
import { Segmented } from './fields.tsx';
import { Crest, PlayerLink, Pos, Rating, useShortName } from './football.tsx';
import { Table } from './page.tsx';

/** Satu pemain di tabel rating, disamakan dari dua sumber: laga berjalan dan baris database. */
export interface RatingRow {
  id: string;
  name: string;
  viewer: boolean;
  side: Side;
  position: Position;
  rating: number;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  onTarget: number;
  passes: number;
  completed: number;
  tackles: number;
  interceptions: number;
  saves: number;
  yellow: number;
  red: number;
  meters: number;
}

interface ClubRef {
  id: string;
  name: string;
}

/** Id pemain komputer selalu berawalan "npc-" atau "tmp-", selain itu pemain dari kolom komentar. */
const fromChat = (id: string): boolean => !/^(npc|tmp)-/.test(id);

/** Engine baru mencatat menit bermain saat jeda atau diganti, jadi selama laga dihitung dari menit masuknya. */
function minutesNow({ match, live, events }: LiveSnapshot): (p: PlayerMatchStats) => number {
  const onPitch = new Set([...match.home.starters, ...match.away.starters].map((s) => s.id));
  const entered = new Map(events.filter((e) => e.type === 'substitution').map((e) => [e.playerId, e.minute]));
  return (p) => (events.length > 0 && onPitch.has(p.playerId) && p.red === 0 ? Math.max(p.minutes, live.minute - (entered.get(p.playerId) ?? 0)) : p.minutes);
}

export function liveRows(d: LiveSnapshot): RatingRow[] {
  const minutes = minutesNow(d);
  return d.players.map((p) => ({ ...liveRow(p), minutes: minutes(p) }));
}

const liveRow = (p: PlayerMatchStats): RatingRow => ({
  id: p.playerId, name: p.name, viewer: fromChat(p.playerId), side: p.side, position: p.position, rating: p.rating, minutes: p.minutes, goals: p.goals, assists: p.assists, shots: p.shots, onTarget: p.shotsOnTarget,
  passes: p.passes, completed: p.passesCompleted, tackles: p.tacklesWon, interceptions: p.interceptions, saves: p.saves, yellow: p.yellow, red: p.red, meters: p.distance,
});

export const savedRow = (p: MatchPlayerRow, homeId: string): RatingRow => ({
  id: p.player_id, name: p.display_name, viewer: p.is_viewer === 1, side: p.club_id === homeId ? 0 : 1, position: p.position, rating: p.rating, minutes: p.minutes, goals: p.goals, assists: p.assists, shots: p.shots,
  onTarget: p.shots_on_target, passes: p.passes, completed: p.passes_completed, tackles: p.tackles_won, interceptions: p.interceptions, saves: p.saves, yellow: p.yellow, red: p.red, meters: p.distance,
});

const zero = (v: number): ReactNode => (v === 0 ? <span className="muted">0</span> : num(v));
const cards = (p: RatingRow): string => [p.yellow > 0 ? `${p.yellow} kuning` : '', p.red > 0 ? 'merah' : ''].filter(Boolean).join(', ') || '-';

export function RatingsTable({ rows, teams, best }: { rows: readonly RatingRow[]; teams: readonly [ClubRef, ClubRef]; best?: string | null }): ReactNode {
  const short = useShortName();
  const [team, setTeam] = useState<'all' | '0' | '1'>('all');
  const list = rows.filter((r) => team === 'all' || String(r.side) === team);
  return (
    <>
      <Segmented label="Tim" value={team} options={[{ value: 'all', label: 'Kedua tim' }, { value: '0', label: teams[0].name }, { value: '1', label: teams[1].name }]} onChange={setTeam} />
      <Table
        name="Rating pemain" className="table-tight"
        head={<><th className="stick">Pemain</th><th>Tim</th><th>Posisi</th><th className="r">Rating</th><th className="r">Menit</th><th className="r">Gol</th><th className="r">Assist</th><th className="r">Tembakan (tepat)</th><th className="r">Umpan</th><th className="r">Tekel</th><th className="r">Intersep</th><th className="r">Penyelamatan</th><th>Kartu</th><th className="r">Jarak (km)</th></>}
      >
        {list.map((p) => (
          <tr key={p.id}>
            <td className="stick"><PlayerLink id={p.id} name={p.name} viewer={p.viewer} />{best === p.id && <span className="tag-award">Terbaik</span>}</td>
            <td><span className="club-link" title={teams[p.side].name}><Crest id={teams[p.side].id} size={20} /><span>{short(teams[p.side].id, teams[p.side].name)}</span></span></td>
            <td><Pos p={p.position} /></td>
            <td className="r"><Rating v={p.rating} /></td>
            <td className="r">{num(p.minutes)}</td>
            <td className="r">{zero(p.goals)}</td>
            <td className="r">{zero(p.assists)}</td>
            <td className="r">{p.shots ? `${p.shots} (${p.onTarget})` : <span className="muted">0</span>}</td>
            <td className="r">{p.passes ? `${p.completed}/${p.passes}` : <span className="muted">0</span>}</td>
            <td className="r">{zero(p.tackles)}</td>
            <td className="r">{zero(p.interceptions)}</td>
            <td className="r">{zero(p.saves)}</td>
            <td className="nowrap">{cards(p)}</td>
            <td className="r">{num(p.meters / 1000, 1)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
