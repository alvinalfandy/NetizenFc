import { type ReactNode, useState } from 'react';
import { AWARD_LABELS, type AwardType, formatMoney } from '@nfc/shared';
import { dateTime, num } from '../format.ts';
import { useApi } from '../hooks.ts';
import { useLive } from '../live.ts';
import type { AwardItem, AwardsPage as AwardsData, NewsItem } from '../types.ts';
import { Await, Empty } from '../ui/feedback.tsx';
import { SelectField } from '../ui/fields.tsx';
import { ClubLink, PlayerLink, Pos, Rating } from '../ui/football.tsx';
import { PageHead, Section, Table } from '../ui/page.tsx';

/** Id pemain komputer berawalan "npc-"; selain itu ia datang dari kolom komentar. */
const isViewer = (id: string | null): boolean => !!id && !id.startsWith('npc-');

/** Nilai penghargaan disimpan sebagai angka polos; satuannya tergantung jenisnya. */
function valueText(a: Pick<AwardItem, 'type' | 'value'>): string {
  const units: Partial<Record<AwardType, string>> = { golden_boot: 'gol', golden_glove: 'clean sheet', top_assist: 'assist', mvp: 'poin', hall_of_fame: 'poin' };
  if (a.type === 'record_transfer') return formatMoney(a.value);
  if (units[a.type]) return `${num(a.value)} ${units[a.type]}`;
  return `Rating ${num(a.value, 2)}`;
}

function Champions({ d }: { d: AwardsData }): ReactNode {
  const done = d.seasons.filter((s) => s.champion);
  return (
    <Section title="Juara liga">
      {done.length === 0 ? <Empty>Belum ada musim yang selesai. Juara pertama muncul setelah matchday terakhir.</Empty> : (
        <ol className="champions">
          {done.map((s) => <li key={s.id}><span>{s.name}</span><ClubLink club={s.champion} size={40} /></li>)}
        </ol>
      )}
    </Section>
  );
}

function SeasonAwards({ d }: { d: AwardsData }): ReactNode {
  const list = d.awards.filter((a) => a.type !== 'hall_of_fame');
  const seasons = [...new Set(list.map((a) => a.seasonId))].sort((a, b) => b - a);
  const [pick, setPick] = useState('');
  const season = Number(pick) || seasons[0];
  return (
    <Section title="Penghargaan musim" side={seasons.length > 1 && <SelectField label="Musim" value={String(season)} options={seasons.map((s) => ({ value: String(s), label: `Musim ${s}` }))} onChange={setPick} />}>
      {seasons.length === 0 ? <Empty>Sepatu Emas, Sarung Tangan Emas, dan penghargaan lain dibagikan saat musim ditutup.</Empty> : (
        <Table name={`Penghargaan musim ${season}`} head={<><th>Penghargaan</th><th>Pemain</th><th>Klub</th><th className="r">Catatan</th></>}>
          {list.filter((a) => a.seasonId === season).reverse().map((a) => (
            <tr key={a.id}>
              <th scope="row" className="gold">{a.label}</th>
              <td><PlayerLink id={a.playerId} name={a.playerName ?? '-'} viewer={isViewer(a.playerId)} /></td>
              <td><ClubLink club={a.club} short /></td>
              <td className="r">{valueText(a)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  );
}

function TeamOfWeek({ d }: { d: AwardsData }): ReactNode {
  const md = useLive((s) => s.base?.season.matchday ?? 1);
  return (
    <Section title={d.totw.length ? `${AWARD_LABELS.totw}, matchday ${md - 1}` : AWARD_LABELS.totw}>
      {d.totw.length === 0 ? <Empty>Sebelas pemain terbaik dipilih setelah satu matchday selesai di musim ini.</Empty> : (
        <Table name={AWARD_LABELS.totw} head={<><th>Posisi</th><th>Pemain</th><th>Klub</th><th className="r">Rating</th></>}>
          {d.totw.map((t) => (
            <tr key={t.playerId}>
              <td><Pos p={t.position} /></td>
              <td><PlayerLink id={t.playerId} name={t.name} viewer={isViewer(t.playerId)} /></td>
              <td><ClubLink club={t.club} /></td>
              <td className="r"><Rating v={t.rating} /></td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  );
}

function Record({ d }: { d: AwardsData }): ReactNode {
  const clubs = useLive((s) => s.clubs);
  const t = d.recordTransfer;
  const club = (id: string | null): ReactNode => <ClubLink club={clubs.find((c) => c.id === id) ?? null} />;
  return (
    <Section title="Rekor transfer">
      {!t ? <Empty>Belum ada transfer berbayar.</Empty> : (
        <div className="record">
          <b>{formatMoney(t.fee)}</b>
          <p><PlayerLink id={t.playerId} name={t.playerName} viewer={t.isViewer} />, Musim {t.seasonId}</p>
          <p className="record-clubs"><span>dari</span>{club(t.fromClubId)}<span>ke</span>{club(t.toClubId)}</p>
        </div>
      )}
    </Section>
  );
}

function HallOfFame({ d }: { d: AwardsData }): ReactNode {
  const list = d.awards.filter((a) => a.type === 'hall_of_fame');
  return (
    <Section title="Hall of Fame">
      {list.length === 0 ? <Empty>Masih kosong. Dinilai tiap akhir musim dari jumlah laga, gol, dan gelar. Pemain harus sudah tampil minimal 60 kali.</Empty> : (
        <ul className="honours">
          {list.map((a) => <li key={a.id}><PlayerLink id={a.playerId} name={a.playerName ?? '-'} viewer={isViewer(a.playerId)} /><span>Musim {a.seasonId}, {valueText(a)}</span></li>)}
        </ul>
      )}
    </Section>
  );
}

function News(): ReactNode {
  const from = useApi<NewsItem[]>('/api/news');
  return (
    <Section title="Berita">
      <Await from={from} what="berita">
        {(list) => list.length === 0
          ? <Empty>Belum ada berita. Transfer, pensiun, dan gelar juara akan tercatat di sini.</Empty>
          : <ol className="news">{list.map((n) => <li key={n.id}><time>{dateTime(n.createdAt)}</time><span>{n.text}</span></li>)}</ol>}
      </Await>
    </Section>
  );
}

export function AwardsPage(): ReactNode {
  const from = useApi<AwardsData>('/api/awards');
  return (
    <>
      <PageHead title="Penghargaan" />
      <Await from={from} what="penghargaan">
        {(d) => (
          <div className="split">
            <div>
              <Champions d={d} />
              <SeasonAwards d={d} />
              <TeamOfWeek d={d} />
            </div>
            <div>
              <Record d={d} />
              <HallOfFame d={d} />
              <News />
            </div>
          </div>
        )}
      </Await>
    </>
  );
}
