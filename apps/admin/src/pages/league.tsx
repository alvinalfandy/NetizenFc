import type { ReactNode } from 'react';
import { num, signed } from '../format.ts';
import { useApi } from '../hooks.ts';
import { LEADER_LABELS } from '../labels.ts';
import { useLive } from '../live.ts';
import { clubHref, setQuery } from '../router.ts';
import type { FixtureList, LeaderKey, LeaderRow, Season, StandingRow } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { Segmented } from '../ui/fields.tsx';
import { FixtureTable } from '../ui/fixtures.tsx';
import { ClubLink, Crest, FormMarks, PlayerLink, Pos } from '../ui/football.tsx';
import { PageHead, Section, Table } from '../ui/page.tsx';

/** Batas zona mengikuti ukuran liga: 4 teratas dan 3 terbawah untuk 20 klub, lebih sedikit untuk liga kecil. */
function zone(rank: number, clubs: number): 'top' | 'bottom' | undefined {
  if (rank <= Math.min(4, Math.floor(clubs / 4))) return 'top';
  return rank > clubs - Math.min(3, Math.floor(clubs / 5)) ? 'bottom' : undefined;
}

function Standings(): ReactNode {
  // Laga latar selesai kapan saja selama matchday, jadi klasemen diperiksa berkala.
  const from = useApi<{ season: Season; rows: StandingRow[] }>('/api/table', { every: 10_000 });
  return (
    <Await from={from} what="klasemen">
      {({ season, rows }) => {
        const top = rows.filter((r) => zone(r.rank, rows.length) === 'top').length;
        const bottom = rows.filter((r) => zone(r.rank, rows.length) === 'bottom').length;
        return (
          <Section title={`Klasemen ${season.name}`}>
            <Table name={`Klasemen ${season.name}`} className="table-standings" head={<><th className="r">#</th><th>Klub</th><th className="r">Main</th><th className="r">Poin</th><th className="r">Selisih</th><th className="r">M</th><th className="r">S</th><th className="r">K</th><th className="r">Gol</th><th>5 terakhir</th></>}>
              {rows.map((r) => (
                <tr key={r.clubId} data-zone={zone(r.rank, rows.length)}>
                  <td className="r">{r.rank}</td>
                  <td><a className="club-link" href={clubHref(r.clubId)}><Crest id={r.clubId} size={22} /><span>{r.club?.name}</span></a></td>
                  <td className="r">{r.played}</td>
                  <td className="r strong">{r.points}</td>
                  <td className="r">{signed(r.gd)}</td>
                  <td className="r">{r.won}</td>
                  <td className="r">{r.drawn}</td>
                  <td className="r">{r.lost}</td>
                  <td className="r">{r.gf}-{r.ga}</td>
                  <td><FormMarks marks={r.form} /></td>
                </tr>
              ))}
            </Table>
            {(top > 0 || bottom > 0) && (
              <p className="zone-key">
                {top > 0 && <span data-zone="top">{num(top)} besar</span>}
                {bottom > 0 && <span data-zone="bottom">{num(bottom)} terbawah</span>}
                <span className="muted">Zona hanya penanda, liga ini tanpa degradasi.</span>
              </p>
            )}
          </Section>
        );
      }}
    </Await>
  );
}

function Fixtures({ asked }: { asked: number }): ReactNode {
  const season = useLive((s) => s.base?.season);
  const onAir = useLive((s) => s.status?.match?.id);
  const now = season?.matchday ?? 0;
  const total = season?.totalMatchdays ?? 0;
  const md = asked >= 1 && asked <= total ? asked : now;
  const from = useApi<FixtureList>(md ? `/api/fixtures?matchday=${md}` : null, { every: 10_000, keep: true });
  const show = (n: number): void => setQuery({ md: n === now ? null : String(n) });
  return (
    <Section title={`Jadwal matchday ${md || ''}`}>
      <nav className="pager pager-pick" aria-label="Pilih matchday">
        <Button disabled={md <= 1} onClick={() => show(md - 1)}>Sebelumnya</Button>
        <select aria-label="Matchday" value={md} onChange={(e) => show(Number(e.target.value))}>
          {Array.from({ length: total }, (_, i) => <option key={i} value={i + 1}>{i + 1 === now ? `${i + 1} (sekarang)` : i + 1}</option>)}
        </select>
        <Button disabled={md >= total} onClick={() => show(md + 1)}>Berikutnya</Button>
      </nav>
      <Await from={from} what="jadwal">{(d) => <FixtureTable rows={d.rows} onAir={onAir} />}</Await>
    </Section>
  );
}

const VALUE: Record<LeaderKey, (r: LeaderRow) => string> = {
  goals: (r) => num(r.goals), assists: (r) => num(r.assists), cleanSheets: (r) => num(r.cleanSheets), rating: (r) => num(r.avgRating, 2), motm: (r) => num(r.motm),
};

function Leaders({ by }: { by: LeaderKey }): ReactNode {
  const from = useApi<Record<LeaderKey, LeaderRow[]>>('/api/leaders');
  return (
    <Section title="Pemain teratas" side={<Segmented label="Urutkan menurut" value={by} options={(Object.keys(LEADER_LABELS) as LeaderKey[]).map((k) => ({ value: k, label: LEADER_LABELS[k] }))} onChange={(v) => setQuery({ urut: v === 'goals' ? null : v })} />}>
      <Await from={from} what="pemain teratas">
        {(d) => {
          const rows = d[by].filter((r) => by === 'rating' || Number(r[by]) > 0);
          if (rows.length === 0) return <Empty>Belum ada catatan musim ini. Daftar terisi setelah laga liga pertama selesai.</Empty>;
          return (
            <Table name={`Pemain teratas, ${LEADER_LABELS[by].toLowerCase()}`} className="table-leaders" head={<><th className="r">#</th><th>Pemain</th><th className="r">{LEADER_LABELS[by]}</th><th>Posisi</th><th>Klub</th><th className="r">Main</th><th className="r">Menit</th></>}>
              {rows.map((r, i) => (
                <tr key={r.playerId}>
                  <td className="r">{i + 1}</td>
                  <td><PlayerLink id={r.playerId} name={r.name} viewer={r.isViewer} /></td>
                  <td className="r strong">{VALUE[by](r)}</td>
                  <td>{r.position ? <Pos p={r.position} /> : '-'}</td>
                  <td><ClubLink club={r.club} /></td>
                  <td className="r">{num(r.apps)}</td>
                  <td className="r">{num(r.minutes)}</td>
                </tr>
              ))}
            </Table>
          );
        }}
      </Await>
    </Section>
  );
}

export function LeaguePage({ query }: { query: URLSearchParams }): ReactNode {
  const by = query.get('urut');
  return (
    <>
      <PageHead title="Liga" />
      <div className="split split-league">
        <Standings />
        <Fixtures asked={Number(query.get('md')) || 0} />
      </div>
      <Leaders by={by && by in LEADER_LABELS ? (by as LeaderKey) : 'goals'} />
    </>
  );
}
