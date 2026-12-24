import { type ReactNode, useState } from 'react';
import {
  ATTRIBUTE_LABELS, type AttributeKey, AWARD_LABELS, formatMoney, GK_KEYS, MENTAL_KEYS, OVERALL_WEIGHTS, PHYSICAL_KEYS, POSITION_LABELS, TECHNICAL_KEYS,
} from '@nfc/shared';
import { errorText, post } from '../api.ts';
import { dateTime, num } from '../format.ts';
import { useApi, useRun } from '../hooks.ts';
import { moderationReason } from '../labels.ts';
import { useLive } from '../live.ts';
import { listHref, matchHref } from '../router.ts';
import type { ClubDetail, PlayerDetail } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { Confirm } from '../ui/dialog.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { TextField } from '../ui/fields.tsx';
import { ClubLink, Crest, Rating, ViewerMark } from '../ui/football.tsx';
import { Facts, Section, Table } from '../ui/page.tsx';
import { condition } from './players.tsx';

const GROUPS: readonly { title: string; keys: readonly AttributeKey[] }[] = [
  { title: 'Teknik', keys: TECHNICAL_KEYS }, { title: 'Mental', keys: MENTAL_KEYS }, { title: 'Fisik', keys: PHYSICAL_KEYS }, { title: 'Kiper', keys: GK_KEYS },
];

function Attributes({ p }: { p: PlayerDetail }): ReactNode {
  const weights = OVERALL_WEIGHTS[p.position];
  return (
    <Section title="Atribut" lead={`Batang terang ikut menentukan OVR di posisi ${POSITION_LABELS[p.position].toLowerCase()}. Skala 1 sampai 100.`}>
      <div className="attrs">
        {GROUPS.map((g) => (
          <table key={g.title}>
            <caption>{g.title}</caption>
            <tbody>
              {g.keys.map((k) => (
                <tr key={k} data-key={weights[k] ? '' : undefined}>
                  <th scope="row">{ATTRIBUTE_LABELS[k]}</th>
                  <td className="attr-bar"><i aria-hidden="true"><b style={{ width: `${p.attributes[k]}%` }} /></i></td>
                  <td className="r">{Math.round(p.attributes[k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </Section>
  );
}

function Contract({ p }: { p: PlayerDetail }): ReactNode {
  return (
    <Section title="Profil dan kontrak">
      <Facts
        className="facts-grid"
        items={[
          ['Nama lengkap', p.fullName], ['Kebangsaan', p.nationality], ['Tinggi', `${p.heightCm} cm`], ['Kaki dominan', `${p.foot === 'R' ? 'Kanan' : 'Kiri'}, kaki lemah ${p.weakFoot} dari 5`],
          ['Posisi lain', p.altPositions.length ? p.altPositions.map((x) => POSITION_LABELS[x]).join(', ') : 'Tidak ada'], ['Level', `${p.level} (${num(p.xp)} XP)`],
          ['Kebugaran', `${p.fitness}%`], ['Moral', `${p.morale} dari 100`],
          ['Kontrak sampai', p.club ? `Musim ${p.contractUntilSeason}` : 'Tanpa kontrak'], ['Gaji per musim', formatMoney(p.wage)], ['Nilai pasar', formatMoney(p.marketValue)],
          ...(p.parentClub ? [['Dipinjam dari', <ClubLink key="p" club={p.parentClub} />] as const] : []), ...(p.wishClub ? [['Ingin pindah ke', <ClubLink key="w" club={p.wishClub} />] as const] : []),
          ...(p.trainingFocus ? [['Fokus latihan', ATTRIBUTE_LABELS[p.trainingFocus]] as const] : []), ['Terdaftar', dateTime(p.createdAt)],
        ]}
      />
    </Section>
  );
}

function ThisSeason({ p }: { p: PlayerDetail }): ReactNode {
  const s = p.season;
  return (
    <Section title="Musim ini">
      {!s ? <Empty>Belum tampil di liga musim ini.</Empty> : (
        <Facts
          className="facts-flush"
          items={[
            ['Main', num(s.apps)], ['Menit', num(s.minutes)], ['Gol', num(s.goals)], ['Assist', num(s.assists)], ['Clean sheet', num(s.cleanSheets)], ...(p.position === 'GK' ? [['Penyelamatan', num(s.saves)] as const] : []),
            ['Terbaik laga', num(s.motm)], ['Rating rata-rata', num(s.avgRating, 2)], ['Kartu kuning', num(s.yellow)], ['Kartu merah', num(s.red)],
          ]}
        />
      )}
    </Section>
  );
}

function Career({ p }: { p: PlayerDetail }): ReactNode {
  const now = useLive((s) => s.base?.season.id);
  const t = p.totals;
  const cells = (r: PlayerDetail['totals']): ReactNode => (
    <>
      <td className="r">{num(r.apps)}</td>
      <td className="r">{num(r.goals)}</td>
      <td className="r">{num(r.assists)}</td>
      <td className="r">{num(r.cleanSheets)}</td>
      <td className="r">{num(r.motm)}</td>
      <td className="r">{r.apps > 0 ? <Rating v={r.avgRating} /> : '-'}</td>
    </>
  );
  return (
    <Section title="Riwayat karier" lead="Hanya laga liga. Laga persahabatan dan rookie tidak dihitung.">
      {p.career.length === 0 ? <Empty>Belum ada laga liga. Catatannya mulai terisi setelah debut.</Empty> : (
        <Table
          name="Riwayat karier per musim"
          head={<><th>Musim</th><th>Klub</th><th className="r">Main</th><th className="r">Gol</th><th className="r">Assist</th><th className="r">Clean sheet</th><th className="r">Terbaik laga</th><th className="r">Rating</th></>}
          foot={<tr><th scope="row">Total</th><td>{num(t.seasons)} musim</td>{cells(t)}</tr>}
        >
          {p.career.map((r) => <tr key={`${r.seasonId}-${r.clubId}`}><th scope="row">Musim {r.seasonId}{r.seasonId === now ? ', berjalan' : ''}</th><td><ClubLink club={r.club} size={20} /></td>{cells({ ...r, seasons: 1 })}</tr>)}
        </Table>
      )}
    </Section>
  );
}

function Recent({ p }: { p: PlayerDetail }): ReactNode {
  // API hanya memberi id laga; lawan dan skornya diambil dari laga terakhir klubnya.
  const club = useApi<ClubDetail>(p.club && p.recent.length ? `/api/clubs/${p.club.id}` : null).data;
  const clubs = useLive((s) => s.clubs);
  return (
    <Section title="Laga terakhir">
      {p.recent.length === 0 ? <Empty>Belum pernah tampil.</Empty> : (
        <Table name="Laga terakhir" head={<><th>Lawan</th><th className="c">Skor</th><th className="r">Menit</th><th className="r">Gol</th><th className="r">Assist</th><th className="r">Rating</th></>}>
          {p.recent.map((r) => {
            const m = club?.matches.find((x) => x.id === r.matchId);
            const home = m?.homeId === club?.id;
            const rival = m ? clubs.find((c) => c.id === (home ? m.awayId : m.homeId)) : undefined;
            return (
              <tr key={r.matchId}>
                <td>{rival ? <ClubLink club={rival} size={20} /> : (m && (home ? m.awayName : m.homeName)) || <span className="muted">Laga terdahulu</span>}</td>
                <td className="c"><a className="score-link" href={matchHref(r.matchId)}>{m ? (home ? `${m.homeGoals} - ${m.awayGoals}` : `${m.awayGoals} - ${m.homeGoals}`) : 'Lihat'}</a></td>
                <td className="r">{num(r.minutes)}</td>
                <td className="r">{r.goals}</td>
                <td className="r">{r.assists}</td>
                <td className="r"><Rating v={r.rating} /></td>
              </tr>
            );
          })}
        </Table>
      )}
    </Section>
  );
}

function Moves({ p }: { p: PlayerDetail }): ReactNode {
  return (
    <Section title="Riwayat transfer">
      {p.transfers.length === 0 ? <Empty>Belum pernah pindah klub.</Empty> : (
        <Table name="Riwayat transfer" head={<><th>Kapan</th><th>Jenis</th><th>Dari</th><th>Ke</th><th className="r">Biaya</th><th>Alasan</th></>}>
          {p.transfers.map((t) => (
            <tr key={t.id}>
              <td className="nowrap">Musim {t.seasonId}, matchday {t.matchday}</td>
              <td className="nowrap">{t.label}</td>
              <td>{t.from ? <ClubLink club={t.from} short size={20} /> : '-'}</td>
              <td>{t.to ? <ClubLink club={t.to} short size={20} /> : '-'}</td>
              <td className="r">{t.fee > 0 ? formatMoney(t.fee) : '-'}</td>
              <td className="wide">{t.reason}</td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  );
}

function Honours({ p }: { p: PlayerDetail }): ReactNode {
  const count = new Map<string, number[]>();
  for (const a of p.awards) count.set(a.label, [...(count.get(a.label) ?? []), a.seasonId]);
  return (
    <Section title="Penghargaan">
      {count.size === 0 ? <Empty>Belum ada penghargaan. {AWARD_LABELS.totw} dipilih tiap matchday, yang lain di akhir musim.</Empty> : (
        <ul className="honours">
          {[...count].map(([label, seasons]) => <li key={label}><strong>{label}</strong><span>{seasons.length} kali, Musim {[...new Set(seasons)].sort((a, b) => a - b).join(', ')}</span></li>)}
        </ul>
      )}
    </Section>
  );
}

function Moderation({ p, reload }: { p: PlayerDetail; reload: () => void }): ReactNode {
  const [name, setName] = useState(p.name);
  const [ask, setAsk] = useState<boolean | null>(null);
  // Server belum mengirim status blokir; setelah diubah di sini barulah keadaannya diketahui.
  const [banned, setBanned] = useState<boolean | null>(p.banned ?? null);
  const [busy, run] = useRun();
  const path = `/api/players/${encodeURIComponent(p.id)}/moderate`;

  const rename = (): void => {
    void run('name', async () => {
      try {
        const r = await post<{ name: string }>(path, { name: name.trim() });
        setName(r.name);
        reload();
        return `Nama diganti menjadi ${r.name}`;
      } catch (err) {
        const why = moderationReason(errorText(err));
        throw why ? new Error(`nama ${why}`) : err;
      }
    }, 'Gagal mengganti nama');
  };
  const setBan = (v: boolean): Promise<boolean> =>
    run('ban', async () => {
      await post(path, { banned: v });
      setBanned(v);
      return v ? `Akun ${p.name} diblokir` : `Blokir akun ${p.name} dibuka`;
    }, v ? 'Gagal memblokir akun' : 'Gagal membuka blokir');

  if (p.status === 'retired') return <Section title="Moderasi"><Empty>Pemain sudah pensiun, jadi nama dan akunnya tidak bisa diubah lagi.</Empty></Section>;
  return (
    <Section title="Moderasi" lead="Hanya untuk pemain penonton. Nama baru tetap disaring dari kata kasar dan promosi.">
      <form
        className="form-row"
        onSubmit={(e) => {
          e.preventDefault();
          rename();
        }}
      >
        <TextField label="Nama tampilan" value={name} onChange={setName} maxLength={16} required />
        <Button type="submit" busy={busy === 'name'} disabled={!name.trim() || name.trim() === p.name}>Ganti nama</Button>
      </form>
      <p className="hint">Paling banyak 16 karakter.</p>
      <div className="actions">
        {banned !== true && <Button tone="danger" onClick={() => setAsk(true)}>Blokir akun</Button>}
        {banned !== false && <Button onClick={() => setAsk(false)}>Buka blokir</Button>}
        <span className="muted">{banned === null ? '' : banned ? 'Akun ini sedang diblokir.' : 'Akun ini tidak diblokir.'}</span>
      </div>
      {ask !== null && (
        <Confirm title={ask ? `Blokir akun ${p.name}?` : `Buka blokir akun ${p.name}?`} action={ask ? 'Blokir akun' : 'Buka blokir'} danger={ask} onConfirm={() => setBan(ask)} onClose={() => setAsk(null)}>
          <p>{ask ? 'Server menolak pendaftaran !join dari akun ini. Pemain yang sudah ada tidak dihapus dan tetap bisa dimainkan klubnya.' : 'Akun ini bisa mendaftar lagi lewat !join.'}</p>
        </Confirm>
      )}
    </Section>
  );
}

function Detail({ p, reload }: { p: PlayerDetail; reload: () => void }): ReactNode {
  return (
    <>
      <div className="hero">
        <Crest id={p.club?.id} size={84} />
        <div className="hero-text">
          <h1 tabIndex={-1} className={p.isViewer ? 'is-viewer' : undefined}>{p.name}{p.isViewer && <ViewerMark />}</h1>
          <p>Nomor {p.number}, {POSITION_LABELS[p.position].toLowerCase()}, {Math.floor(p.age)} tahun</p>
          <p>{p.club ? <a href={`#/klub/${p.club.id}`}>{p.club.name}</a> : 'Tanpa klub'}, {condition(p).toLowerCase()}</p>
        </div>
        <dl className="hero-numbers">
          <div><dt>OVR</dt><dd>{p.overall}</dd></div>
          <div><dt>Potensi</dt><dd>{p.potential}</dd></div>
        </dl>
      </div>
      <Attributes p={p} />
      <Contract p={p} />
      <ThisSeason p={p} />
      <Career p={p} />
      <div className="split split-even">
        <Recent p={p} />
        <Honours p={p} />
      </div>
      <Moves p={p} />
      {p.isViewer && <Moderation p={p} reload={reload} />}
    </>
  );
}

export function PlayerPage({ id }: { id: string }): ReactNode {
  const from = useApi<PlayerDetail>(`/api/players/${encodeURIComponent(id)}`);
  return (
    <>
      <a className="back" href={listHref('pemain')}>Kembali ke daftar pemain</a>
      <Await from={from} what="pemain ini">{(p) => <Detail p={p} reload={from.reload} />}</Await>
    </>
  );
}
