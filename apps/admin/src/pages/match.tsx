import { type ReactNode, useState } from 'react';
import { FORMATION_NAMES, type FormationName, PLAY_STYLES, type PlayStyle, type Side, STYLE_LABELS } from '@nfc/shared';
import { post } from '../api.ts';
import { num } from '../format.ts';
import { useRun } from '../hooks.ts';
import { finishMatch, refreshStatus, useLive } from '../live.ts';
import type { ClubSummary, LiveMatch } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { MatchControls } from '../ui/controls.tsx';
import { Confirm } from '../ui/dialog.tsx';
import { type Option, SelectField } from '../ui/fields.tsx';
import { Empty, SimBar } from '../ui/feedback.tsx';
import { PageHead, Section } from '../ui/page.tsx';
import { PitchDuel } from '../ui/pitch.tsx';
import { LiveBoard } from '../ui/scoreboard.tsx';

const FORMATION_OPTIONS: readonly Option<FormationName>[] = FORMATION_NAMES.map((f) => ({ value: f, label: f }));
const STYLE_OPTIONS: readonly Option<PlayStyle>[] = PLAY_STYLES.map((s) => ({ value: s, label: STYLE_LABELS[s] }));

// --- Taktik laga yang tampil ------------------------------------------------------------------------

function TacticsForm({ m }: { m: LiveMatch }): ReactNode {
  const [formations, setFormations] = useState(m.formations);
  const [styles, setStyles] = useState(m.styles);
  const [busy, run] = useRun();
  const put = <T,>(pair: [T, T], side: Side, v: T): [T, T] => (side === 0 ? [v, pair[1]] : [pair[0], v]);
  const names = [m.home, m.away] as const;

  const column = (side: Side): ReactNode => {
    const dirty = formations[side] !== m.formations[side] || styles[side] !== m.styles[side];
    return (
      <div className={`tactic ${side === 0 ? 'is-home' : 'is-away'}`}>
        <h3>{names[side]}</h3>
        <SelectField label="Formasi" value={formations[side]} options={FORMATION_OPTIONS} onChange={(v) => setFormations(put(formations, side, v))} />
        <SelectField label="Gaya bermain" value={styles[side]} options={STYLE_OPTIONS} onChange={(v) => setStyles(put(styles, side, v))} />
        <Button
          tone={dirty ? 'primary' : 'plain'} disabled={!dirty} busy={busy === `t${side}`}
          onClick={() => void run(`t${side}`, async () => {
            await post('/api/match/tactics', { side, formation: formations[side], style: styles[side] });
            await refreshStatus();
            return `Taktik ${names[side]} diganti`;
          }, `Gagal mengganti taktik ${names[side]}`)}
        >
          Terapkan taktik
        </Button>
      </div>
    );
  };
  return (
    <div className="duel">
      {column(0)}
      <PitchDuel home={formations[0]} away={formations[1]} label={`${m.home} ${formations[0]} di kiri, ${m.away} ${formations[1]} di kanan`} />
      {column(1)}
    </div>
  );
}

function LiveTactics(): ReactNode {
  const m = useLive((s) => s.status?.match ?? null);
  return (
    <Section title="Taktik laga ini" lead="Pemain menata ulang posisinya begitu taktik diterapkan. Laga berikutnya kembali memakai taktik bawaan klub.">
      {m ? <TacticsForm key={m.id} m={m} /> : <Empty>Tidak ada laga di layar. Mulai laga dulu untuk mengatur taktiknya.</Empty>}
    </Section>
  );
}

// --- Laga persahabatan --------------------------------------------------------------------------------

interface Pick {
  club: string;
  formation: FormationName | '';
  style: PlayStyle | '';
}

function PickTeam({ title, value, other, clubs, onChange }: { title: string; value: Pick; other: string; clubs: readonly ClubSummary[]; onChange: (v: Pick) => void }): ReactNode {
  const c = clubs.find((x) => x.id === value.club);
  return (
    <div className="tactic">
      <h3>{title}</h3>
      <SelectField label="Klub" value={value.club} options={clubs.filter((x) => x.id !== other).map((x) => ({ value: x.id, label: x.name }))} onChange={(club) => onChange({ ...value, club })} />
      <SelectField
        label="Formasi" value={value.formation} onChange={(formation) => onChange({ ...value, formation })}
        options={[{ value: '', label: c ? `${c.formation} (bawaan klub)` : 'Bawaan klub' }, ...FORMATION_OPTIONS]}
      />
      <SelectField
        label="Gaya bermain" value={value.style} onChange={(style) => onChange({ ...value, style })}
        options={[{ value: '', label: c ? `${STYLE_LABELS[c.style]} (bawaan klub)` : 'Bawaan klub' }, ...STYLE_OPTIONS]}
      />
    </div>
  );
}

function Exhibition(): ReactNode {
  const all = useLive((s) => s.clubs);
  const st = useLive((s) => s.status);
  const matchday = useLive((s) => s.base?.season.matchday);
  const [home, setHome] = useState<Pick>({ club: '', formation: '', style: '' });
  const [away, setAway] = useState<Pick>({ club: '', formation: '', style: '' });
  const [ask, setAsk] = useState<'start' | 'again' | null>(null);
  const [busy, run] = useRun();
  if (all.length < 2) return null;

  const clubs = [...all].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  const byRank = [...all].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  // Sebelum dipilih: dua klub teratas klasemen, tanpa pernah mempertemukan klub dengan dirinya sendiri.
  const h: Pick = { ...home, club: home.club || byRank.find((c) => c.id !== away.club)!.id };
  const a: Pick = { ...away, club: away.club || byRank.find((c) => c.id !== h.club)!.id };
  const club = (id: string): ClubSummary => all.find((c) => c.id === id)!;
  const off = !st || st.sim.active;
  // Laga liga yang masih berjalan ikut ditutup, jadi minta persetujuan dulu.
  const cutsLeague = st?.match?.kind === 'league' && st.scene.type !== 'fulltime';

  const go = (what: 'start' | 'again'): Promise<boolean> =>
    run(what, async () => {
      if (what === 'again') await post('/api/match/exhibition/restart');
      else await post('/api/match/exhibition', { home: h.club, away: a.club, hf: h.formation, af: a.formation, hs: h.style, as: a.style });
      await refreshStatus();
      return what === 'again' ? 'Laga persahabatan diulang dari awal' : `Laga persahabatan ${club(h.club).name} lawan ${club(a.club).name} dimulai`;
    }, what === 'again' ? 'Gagal mengulang laga persahabatan' : 'Gagal memulai laga persahabatan');
  const press = (what: 'start' | 'again'): void => {
    if (cutsLeague) setAsk(what);
    else void go(what);
  };

  return (
    <Section title="Laga persahabatan" lead="Skornya tidak masuk klasemen. Pemain tetap berkembang, tetapi lebih lambat daripada di laga liga.">
      <div className="duel">
        <PickTeam title="Tuan rumah" value={h} other={a.club} clubs={clubs} onChange={setHome} />
        <PitchDuel home={h.formation || club(h.club).formation} away={a.formation || club(a.club).formation} label="Pratinjau formasi kedua tim" />
        <PickTeam title="Tamu" value={a} other={h.club} clubs={clubs} onChange={setAway} />
      </div>
      <div className="actions">
        <Button tone="primary" disabled={off} busy={busy === 'start'} onClick={() => press('start')}>Mulai laga persahabatan</Button>
        <Button disabled={off} busy={busy === 'again'} onClick={() => press('again')}>Ulangi laga persahabatan terakhir</Button>
      </div>
      {ask && (
        <Confirm title="Hentikan laga liga yang sedang tayang?" action={ask === 'again' ? 'Ulangi laga persahabatan' : 'Mulai laga persahabatan'} onConfirm={() => go(ask)} onClose={() => setAsk(null)}>
          <p>Sisa laga {st?.match?.home} lawan {st?.match?.away} dihitung di belakang layar sampai selesai. Hasilnya masuk klasemen dan matchday {matchday} ditutup.</p>
          <p>Setelah laga persahabatan selesai, liga berlanjut ke matchday berikutnya.</p>
        </Confirm>
      )}
    </Section>
  );
}

// --- Simulasi -----------------------------------------------------------------------------------------

type SimKind = 'match' | 'matchday' | 'season';

function Simulation(): ReactNode {
  const st = useLive((s) => s.status);
  const season = useLive((s) => s.base?.season);
  const [ask, setAsk] = useState<SimKind | null>(null);
  const [, run] = useRun();
  if (!season) return null;
  const left = season.totalMatchdays - season.matchday + 1;
  const last = left === 1;
  const off = !st || st.sim.active;
  const m = st?.match;

  const rows: { kind: SimKind; title: string; text: string; button: string; disabled: boolean }[] = [
    { kind: 'match', title: 'Laga ini', text: m ? `${m.home} lawan ${m.away} dipercepat sampai peluit akhir.` : 'Tidak ada laga di layar.', button: 'Selesaikan laga', disabled: off || !m || st.scene.type === 'fulltime' },
    { kind: 'matchday', title: 'Satu matchday', text: last ? `Menutup matchday ${season.matchday}, sekaligus menutup ${season.name}.` : `Menutup matchday ${season.matchday} dan maju ke matchday ${season.matchday + 1}.`, button: 'Simulasikan matchday', disabled: off },
    { kind: 'season', title: 'Sisa musim', text: `${num(left)} matchday sampai juara ${season.name} ditetapkan.`, button: 'Simulasikan sisa musim', disabled: off },
  ];

  const go = (kind: SimKind): Promise<boolean> =>
    run(kind, async () => {
      if (kind === 'match') {
        await finishMatch();
        return 'Laga dipercepat sampai selesai';
      }
      await post(`/api/sim/${kind}`);
      // Matchday yang tinggal satu laga selesai seketika; kabar "dimulai" harus muncul lebih dulu.
      setTimeout(() => void refreshStatus(), 200);
      return kind === 'matchday' ? `Simulasi matchday ${season.matchday} dimulai` : `Simulasi sisa ${season.name} dimulai`;
    }, 'Gagal memulai simulasi');

  return (
    <Section title="Simulasi" lead="Memakai match engine yang sama dengan siaran, hanya tanpa ditayangkan.">
      <SimBar />
      <ul className="choices">
        {rows.map((r) => (
          <li key={r.kind}>
            <div>
              <h3>{r.title}</h3>
              <p>{r.text}</p>
            </div>
            <Button disabled={r.disabled} onClick={() => setAsk(r.kind)}>{r.button}</Button>
          </li>
        ))}
      </ul>
      {ask === 'match' && (
        <Confirm title="Selesaikan laga ini?" action="Selesaikan laga" onConfirm={() => go('match')} onClose={() => setAsk(null)}>
          <p>Penonton melihat laga berjalan sangat cepat. {m?.kind === 'league' ? 'Hasil akhirnya masuk klasemen dan karier pemain seperti laga biasa.' : 'Hasil akhirnya disimpan, tetapi tidak masuk klasemen.'}</p>
          <p>Kecepatan kembali seperti sekarang setelah peluit akhir, selama dashboard ini tetap terbuka.</p>
        </Confirm>
      )}
      {ask === 'matchday' && (
        <Confirm title={`Simulasikan matchday ${season.matchday}?`} action="Simulasikan matchday" onConfirm={() => go('matchday')} onClose={() => setAsk(null)} extra={<a href="#/sistem?tab=cadangan">Buat cadangan dulu</a>}>
          <p>{m ? `Laga ${m.home} lawan ${m.away} hilang dari layar dan diselesaikan di belakang layar. ` : ''}Semua laga matchday {season.matchday} dihitung{last ? `, juara ${season.name} ditetapkan, lalu musim baru dibuka` : ', lalu liga maju satu matchday'}.</p>
          <p>Ini mengubah liga yang sebenarnya: klasemen, cedera, transfer, dan perkembangan pemain tersimpan permanen. Tidak ada tombol batal.</p>
        </Confirm>
      )}
      {ask === 'season' && (
        <Confirm title={`Simulasikan sisa ${season.name}?`} action="Simulasikan sisa musim" onConfirm={() => go('season')} onClose={() => setAsk(null)} extra={<a href="#/sistem?tab=cadangan">Buat cadangan dulu</a>}>
          <p>{num(left)} matchday dijalankan berurutan, sekitar {num(left * (season.clubIds.length / 2))} laga. Layar siaran menampilkan layar jeda sampai selesai, bisa beberapa menit.</p>
          <p>Ini mengubah liga yang sebenarnya: juara dan penghargaan ditetapkan, kontrak dan transfer diproses, usia pemain bertambah, lalu musim baru dibuka. Semuanya permanen dan tidak bisa dihentikan di tengah jalan.</p>
        </Confirm>
      )}
    </Section>
  );
}

export function MatchPage(): ReactNode {
  return (
    <>
      <PageHead title="Pertandingan" />
      <LiveBoard><MatchControls explain /></LiveBoard>
      <LiveTactics />
      <Exhibition />
      <Simulation />
    </>
  );
}
