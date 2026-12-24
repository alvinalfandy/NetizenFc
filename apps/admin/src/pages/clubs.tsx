import { type ReactNode, useState } from 'react';
import { FORMATION_NAMES, type FormationName, formatMoney, PLAY_STYLES, type PlayStyle, STYLE_LABELS } from '@nfc/shared';
import { post } from '../api.ts';
import { dateTime, num } from '../format.ts';
import { useApi, useRun } from '../hooks.ts';
import { KIND_LABELS } from '../labels.ts';
import { refreshClubs, useLive } from '../live.ts';
import { clubHref, matchHref } from '../router.ts';
import type { ClubDetail, ClubSummary, MatchRow } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { SelectField } from '../ui/fields.tsx';
import { Crest, PlayerLink, Pos } from '../ui/football.tsx';
import { Facts, PageHead, Section, Table } from '../ui/page.tsx';
import { PitchTeam } from '../ui/pitch.tsx';
import { condition } from './players.tsx';

type SortKey = 'rank' | 'name' | 'level' | 'squad' | 'viewers' | 'balance' | 'reputation';
const COLUMNS: readonly { key: SortKey; label: string; right?: boolean }[] = [
  { key: 'rank', label: 'Peringkat', right: true }, { key: 'name', label: 'Klub' }, { key: 'level', label: 'Kekuatan', right: true }, { key: 'squad', label: 'Pemain', right: true },
  { key: 'viewers', label: 'Dari penonton', right: true }, { key: 'balance', label: 'Kas', right: true }, { key: 'reputation', label: 'Reputasi', right: true },
];

function compare(a: ClubSummary, b: ClubSummary, key: SortKey): number {
  if (key === 'name') return a.name.localeCompare(b.name, 'id');
  if (key === 'rank') return (a.rank ?? 99) - (b.rank ?? 99);
  return b[key] - a[key] || (a.rank ?? 99) - (b.rank ?? 99);
}

export function ClubsPage(): ReactNode {
  const clubs = useLive((s) => s.clubs);
  const [sort, setSort] = useState<{ key: SortKey; flip: boolean }>({ key: 'rank', flip: false });
  const rows = [...clubs].sort((a, b) => compare(a, b, sort.key) * (sort.flip ? -1 : 1));
  // Angka paling berguna dari besar ke kecil; peringkat dan nama sebaliknya.
  const direction = (key: SortKey): 'ascending' | 'descending' | undefined => (key !== sort.key ? undefined : (key === 'rank' || key === 'name') !== sort.flip ? 'ascending' : 'descending');
  return (
    <>
      <PageHead title="Klub" />
      {rows.length === 0 ? <p className="loading">Memuat daftar klub…</p> : (
        <Table
          name="Daftar klub"
          head={(
            <>
              {COLUMNS.map((c) => (
                <th key={c.key} className={c.right ? 'r' : ''} aria-sort={direction(c.key)}>
                  <button type="button" className="sort" onClick={() => setSort({ key: c.key, flip: sort.key === c.key && !sort.flip })}>{c.label}</button>
                </th>
              ))}
              <th>Formasi</th>
              <th>Gaya bermain</th>
            </>
          )}
        >
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="r">{c.rank ?? '-'}</td>
              <td><a className="club-link" href={clubHref(c.id)}><Crest id={c.id} size={26} /><span>{c.name}</span></a></td>
              <td className="r strong">{c.level}</td>
              <td className="r">{c.squad}</td>
              <td className="r">{c.viewers > 0 ? <span className="is-viewer">{num(c.viewers)}</span> : <span className="muted">0</span>}</td>
              <td className="r">{formatMoney(c.balance)}</td>
              <td className="r">{Math.round(c.reputation)}</td>
              <td className="nowrap">{c.formation}</td>
              <td className="nowrap">{STYLE_LABELS[c.style]}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

// --- Detail klub ----------------------------------------------------------------------------------------

function Tactics({ club, reload }: { club: ClubDetail; reload: () => void }): ReactNode {
  const [formation, setFormation] = useState<FormationName>(club.formation);
  const [style, setStyle] = useState<PlayStyle>(club.style);
  const [busy, run] = useRun();
  const dirty = formation !== club.formation || style !== club.style;
  const save = (): void => {
    void run('save', async () => {
      await post(`/api/clubs/${club.id}/tactics`, { formation, style });
      reload();
      void refreshClubs();
      return `Taktik ${club.name} disimpan`;
    }, 'Gagal menyimpan taktik');
  };
  return (
    <Section title="Taktik bawaan" lead="Dipakai mulai laga berikutnya. Laga yang sedang tayang diatur di halaman Pertandingan.">
      <div className="tactic-club">
        <PitchTeam formation={formation} />
        <div className="stack">
          <SelectField label="Formasi" value={formation} options={FORMATION_NAMES.map((f) => ({ value: f, label: f }))} onChange={setFormation} />
          <SelectField label="Gaya bermain" value={style} options={PLAY_STYLES.map((s) => ({ value: s, label: STYLE_LABELS[s] }))} onChange={setStyle} />
          <div className="actions"><Button tone={dirty ? 'primary' : 'plain'} disabled={!dirty} busy={busy === 'save'} onClick={save}>Simpan taktik</Button></div>
        </div>
      </div>
    </Section>
  );
}

function Results({ club, matches }: { club: ClubDetail; matches: readonly MatchRow[] }): ReactNode {
  return (
    <Section title="Hasil terakhir">
      {matches.length === 0 ? <Empty>Belum ada laga selesai.</Empty> : (
        <ul className="results">
          {matches.map((m) => {
            const home = m.homeId === club.id;
            const [us, them] = home ? [m.homeGoals, m.awayGoals] : [m.awayGoals, m.homeGoals];
            const mark = us > them ? 'W' : us === them ? 'D' : 'L';
            return (
              <li key={m.id}>
                <a href={matchHref(m.id)}>
                  <span className="form-marks"><span data-mark={mark}>{{ W: 'Menang', D: 'Seri', L: 'Kalah' }[mark]}</span></span>
                  <b>{us} - {them}</b>
                  <span className="club-link"><Crest id={home ? m.awayId : m.homeId} size={22} /><span>{home ? m.awayName : m.homeName}</span></span>
                  <small>{home ? 'Kandang' : 'Tandang'}, {m.kind === 'league' ? `matchday ${m.matchday}` : KIND_LABELS[m.kind].toLowerCase()}, {dateTime(m.finishedAt)}</small>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function Squad({ club }: { club: ClubDetail }): ReactNode {
  const viewers = club.players.filter((p) => p.isViewer).length;
  return (
    <Section title="Skuad" lead={`${club.players.length} pemain${viewers ? `, ${viewers} di antaranya penonton` : ', belum ada penonton'}.`}>
      <Table
        name={`Skuad ${club.name}`}
        head={<><th className="stick">Pemain</th><th className="r">No.</th><th>Posisi</th><th className="r">OVR</th><th className="r">Potensi</th><th className="r">Usia</th><th className="r">Main</th><th className="r">Kebugaran</th><th className="r">Moral</th><th className="r">Nilai pasar</th><th>Status</th></>}
      >
        {club.players.map((p) => (
          <tr key={p.id}>
            <td className="stick"><PlayerLink id={p.id} name={p.name} viewer={p.isViewer} /></td>
            <td className="r">{p.number}</td>
            <td><Pos p={p.position} /></td>
            <td className="r strong">{p.overall}</td>
            <td className="r">{p.potential}</td>
            <td className="r">{Math.floor(p.age)}</td>
            <td className="r">{num(p.appearances)}</td>
            <td className="r">{p.fitness}%</td>
            <td className="r">{p.morale}</td>
            <td className="r">{formatMoney(p.marketValue)}</td>
            <td className="nowrap">{condition(p)}</td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

function Detail({ club, reload }: { club: ClubDetail; reload: () => void }): ReactNode {
  const row = useLive((s) => s.clubs.find((c) => c.id === club.id));
  return (
    <>
      <div className="hero">
        <Crest id={club.id} size={84} />
        <div className="hero-text">
          <h1 tabIndex={-1}>{club.name}</h1>
          <p>{club.nickname}, {club.city}</p>
        </div>
        <dl className="hero-numbers">
          <div><dt>Peringkat</dt><dd>{row?.rank ?? '-'}</dd></div>
          <div><dt>Poin</dt><dd>{row?.points ?? 0}</dd></div>
        </dl>
      </div>
      <Facts
        items={[
          ['Kekuatan', row ? String(row.level) : '-'], ['Kas', formatMoney(club.balance)], ['Reputasi', `${Math.round(club.reputation)} dari 100`], ['Akademi', `${club.academy} dari 20`],
          ['Pelatih', club.coach], ['Stadion', `${club.stadium}, ${num(club.capacity)} kursi`],
        ]}
      />
      <div className="split">
        <Tactics key={`${club.formation}-${club.style}`} club={club} reload={reload} />
        <Results club={club} matches={club.matches} />
      </div>
      <Squad club={club} />
    </>
  );
}

export function ClubPage({ id }: { id: string }): ReactNode {
  const from = useApi<ClubDetail>(`/api/clubs/${encodeURIComponent(id)}`);
  return (
    <>
      <a className="back" href="#/klub">Kembali ke daftar klub</a>
      <Await from={from} what="klub ini">{(c) => <Detail club={c} reload={from.reload} />}</Await>
    </>
  );
}
