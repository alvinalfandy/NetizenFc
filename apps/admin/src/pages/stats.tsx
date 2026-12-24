import { type ReactNode, useState } from 'react';
import type { GoalView, MatchKindView } from '@nfc/shared';
import { dateTime } from '../format.ts';
import { useApi } from '../hooks.ts';
import { KIND_LABELS } from '../labels.ts';
import { matchHref } from '../router.ts';
import type { LiveSnapshot, MatchDetail, MatchRow } from '../types.ts';
import { CompareStats } from '../ui/compare.tsx';
import { EventFeed } from '../ui/events.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { CheckField, type Option, Segmented } from '../ui/fields.tsx';
import { Crest } from '../ui/football.tsx';
import { PageHead, Section, Table } from '../ui/page.tsx';
import { liveRows, RatingsTable, savedRow } from '../ui/ratings.tsx';
import { Board, LiveBoard, useOnAir } from '../ui/scoreboard.tsx';

// --- Laga yang tampil -----------------------------------------------------------------------------------

function LiveStats(): ReactNode {
  const from = useApi<LiveSnapshot | { match: null }>('/api/live', { every: 1500 });
  const onAir = useOnAir();
  const d = from.data;
  if (d && d.match) {
    const { match, live, events, names } = d;
    const teams = [match.home.name, match.away.name] as const;
    return (
      <>
        <LiveBoard goals={live.goals} />
        <div className="split split-stats">
          <Section title="Perbandingan tim"><CompareStats stats={live.stats} home={teams[0]} away={teams[1]} /></Section>
          <Section title="Kejadian" className="section-feed">
            {events.length ? <EventFeed events={events} names={names} teams={teams} /> : <Empty>Belum ada kejadian. {onAir.text}.</Empty>}
          </Section>
        </div>
        <Section title="Rating pemain" lead="Dihitung ulang terus selama laga, dari 1 sampai 10, menurut posisi dan kontribusi.">
          <RatingsTable rows={liveRows(d)} teams={[{ id: match.home.clubId, name: match.home.name }, { id: match.away.clubId, name: match.away.name }]} />
        </Section>
      </>
    );
  }
  return (
    <>
      <LiveBoard />
      <Await from={from} what="statistik laga">{() => <Empty>Statistik muncul begitu ada laga di layar. Laga yang sudah selesai ada di daftar berikut.</Empty>}</Await>
    </>
  );
}

// --- Laga selesai ---------------------------------------------------------------------------------------

type KindFilter = 'all' | MatchKindView;
const KINDS: readonly Option<KindFilter>[] = [{ value: 'all', label: 'Semua' }, { value: 'league', label: 'Liga' }, { value: 'exhibition', label: 'Persahabatan' }, { value: 'rookie', label: 'Rookie' }];

function FinishedList(): ReactNode {
  const [kind, setKind] = useState<KindFilter>('all');
  const [featured, setFeatured] = useState(false);
  const list = useApi<MatchRow[]>(`/api/matches?limit=60${kind === 'all' ? '' : `&kind=${kind}`}${featured ? '&featured=1' : ''}`, { keep: true });
  return (
    <Section title="Laga selesai" lead="Enam puluh laga terakhir. Pilih laga untuk melihat statistik, kejadian, dan rating lengkapnya.">
      <div className="filters">
        <Segmented label="Jenis laga" value={kind} options={KINDS} onChange={setKind} />
        <CheckField label="Hanya yang tampil di siaran" checked={featured} onChange={setFeatured} />
      </div>
      <Await from={list} what="daftar laga">
        {(rows) => rows.length === 0
          ? <Empty>Belum ada laga selesai dengan filter ini.</Empty>
          : (
            <Table name="Laga selesai" head={<><th>Selesai</th><th>Jenis</th><th className="r">Tuan rumah</th><th className="c">Skor</th><th>Tamu</th><th className="r">Tembakan</th><th className="r">Penguasaan bola</th></>}>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="nowrap">{dateTime(m.finishedAt)}</td>
                  <td className="nowrap">{m.kind === 'league' ? `Matchday ${m.matchday}` : KIND_LABELS[m.kind]}</td>
                  <td className="r"><span className="club-link"><span>{m.homeName}</span><Crest id={m.homeId} size={22} /></span></td>
                  <td className="c"><a className="score-link" href={matchHref(m.id)} aria-label={`Statistik ${m.homeName} ${m.homeGoals} lawan ${m.awayGoals} ${m.awayName}`}>{m.homeGoals} - {m.awayGoals}</a></td>
                  <td><span className="club-link"><Crest id={m.awayId} size={22} /><span>{m.awayName}</span></span></td>
                  <td className="r">{m.teamStats[0].shots} - {m.teamStats[1].shots}</td>
                  <td className="r">{m.teamStats[0].possession}% - {m.teamStats[1].possession}%</td>
                </tr>
              ))}
            </Table>
          )}
      </Await>
    </Section>
  );
}

function Finished({ m }: { m: MatchDetail }): ReactNode {
  const teams = [m.homeName, m.awayName] as const;
  const names: Record<string, string> = {};
  for (const g of m.goals) {
    names[g.scorerId] = g.scorerName;
    if (g.assistId && g.assistName) names[g.assistId] = g.assistName;
  }
  for (const p of m.players) names[p.player_id] = p.display_name;
  const viewers = new Set(m.players.filter((p) => p.is_viewer === 1).map((p) => p.player_id));
  const goals: GoalView[] = m.goals.map((g) => ({
    side: g.side, scorer: g.scorerName, assist: g.assistName, minute: g.added > 0 ? `${g.minute}+${g.added}` : `${g.minute}`, penalty: g.penalty, own: g.ownGoal, isViewer: viewers.has(g.scorerId),
  }));
  return (
    <>
      <Board
        title={m.kind === 'league' ? `Musim ${m.seasonId}, matchday ${m.matchday}` : `Laga ${KIND_LABELS[m.kind].toLowerCase()}`} state={dateTime(m.finishedAt)}
        home={{ id: m.homeId, name: m.homeName }} away={{ id: m.awayId, name: m.awayName }} score={[m.homeGoals, m.awayGoals]} goals={goals} clock="Selesai" clockNote={`Babak pertama ${m.htHome} - ${m.htAway}`}
      />
      <div className="split split-stats">
        <Section title="Perbandingan tim"><CompareStats stats={m.teamStats} home={teams[0]} away={teams[1]} /></Section>
        <Section title="Kejadian" className="section-feed">
          {m.events.length
            ? <EventFeed events={[...m.events].reverse()} names={names} teams={teams} />
            : <Empty>{m.goals.length ? 'Rincian kejadian musim lama sudah dibersihkan untuk menghemat ruang.' : 'Tidak ada kejadian penting yang dicatat.'}</Empty>}
        </Section>
      </div>
      <Section title="Rating pemain" lead={m.kind === 'rookie' ? 'Pemain pengisi dari akademi tidak disimpan, jadi hanya pemain terdaftar yang tampil di sini.' : undefined}>
        {m.players.length
          ? <RatingsTable rows={m.players.map((p) => savedRow(p, m.homeId))} teams={[{ id: m.homeId, name: m.homeName }, { id: m.awayId, name: m.awayName }]} best={m.motmId} />
          : <Empty>Rating pemain musim lama sudah dibersihkan. Ringkasannya tetap ada di riwayat karier tiap pemain.</Empty>}
      </Section>
    </>
  );
}

export function StatsPage({ query }: { query: URLSearchParams }): ReactNode {
  const id = query.get('laga');
  const one = useApi<MatchDetail>(id ? `/api/matches/${encodeURIComponent(id)}` : null);
  if (id) {
    return (
      <>
        <PageHead title="Statistik laga selesai" back={{ href: '#/statistik', label: 'Kembali ke laga yang tampil' }} />
        <Await from={one} what="laga ini">{(m) => <Finished m={m} />}</Await>
      </>
    );
  }
  return (
    <>
      <PageHead title="Statistik pertandingan" />
      <LiveStats />
      <FinishedList />
    </>
  );
}
