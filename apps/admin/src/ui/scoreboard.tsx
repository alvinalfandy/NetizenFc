import type { ReactNode } from 'react';
import { type GoalView, PhaseCode, type Side, STYLE_LABELS } from '@nfc/shared';
import { duration, matchMinute } from '../format.ts';
import { useNow } from '../hooks.ts';
import { KIND_LABELS, PHASE_LABELS, SCENE_LABELS } from '../labels.ts';
import { useLive } from '../live.ts';
import type { DirectorStatus } from '../types.ts';
import { SimBar } from './feedback.tsx';
import { Crest, ViewerMark } from './football.tsx';

export interface BoardTeam {
  id: string;
  name: string;
  note?: string;
}

export interface BoardProps {
  title: string;
  state: string;
  /** Lampu siaran: menyala selagi laga berjalan. Kosong untuk laga yang sudah selesai. */
  lit?: boolean;
  home: BoardTeam;
  away: BoardTeam;
  score: readonly [number, number];
  clock: string;
  clockNote?: string;
  goals?: readonly GoalView[];
  children?: ReactNode;
}

function Scorers({ goals, side }: { goals: readonly GoalView[]; side: Side }): ReactNode {
  const by = new Map<string, { name: string; viewer: boolean; at: string[] }>();
  for (const g of goals) {
    if (g.side !== side) continue;
    const key = `${g.scorer}${g.own ? '#own' : ''}`;
    const e = by.get(key) ?? { name: g.scorer, viewer: g.isViewer, at: [] };
    e.at.push(`${g.minute}'${g.own ? ' bunuh diri' : g.penalty ? ' penalti' : ''}`);
    by.set(key, e);
  }
  if (by.size === 0) return null;
  return (
    <ul className="scorers">
      {[...by.values()].map((s) => <li key={s.name + s.at[0]} className={s.viewer ? 'is-viewer' : undefined}>{s.name}{s.viewer && <ViewerMark />} {s.at.join(', ')}</li>)}
    </ul>
  );
}

function Team({ t, side, goals }: { t: BoardTeam; side: Side; goals: readonly GoalView[] | undefined }): ReactNode {
  return (
    <div className={`board-team ${side === 0 ? 'is-home' : 'is-away'}`}>
      <Crest id={t.id} size={76} />
      <div>
        <strong>{t.name}</strong>
        {t.note && <span className="board-note">{t.note}</span>}
        {goals && <Scorers goals={goals} side={side} />}
      </div>
    </div>
  );
}

/** Papan skor: bentuk yang sama untuk laga yang tampil dan laga yang sudah selesai. */
export function Board({ title, state, lit, home, away, score, clock, clockNote, goals, children }: BoardProps): ReactNode {
  return (
    <section className="board" aria-label={`Papan skor ${home.name} lawan ${away.name}`}>
      <div className="board-top">
        <span>{title}</span>
        <span className={lit === undefined ? undefined : 'board-state'} data-lit={lit ? '' : undefined}>{state}</span>
      </div>
      <div className="board-main">
        <Team t={home} side={0} goals={goals} />
        <div className="board-score">
          <p role="img" aria-label={`Skor ${score[0]} lawan ${score[1]}`}><b>{score[0]}</b><i /><b>{score[1]}</b></p>
          <span className="board-clock">{clock}</span>
          {clockNote && <span className="board-note">{clockNote}</span>}
        </div>
        <Team t={away} side={1} goals={goals} />
      </div>
      {children && <div className="board-foot">{children}</div>}
    </section>
  );
}

/** Sisa waktu adegan yang dibatasi durasi, detik. null untuk adegan laga atau saat dijeda. */
function useSceneLeft(st: DirectorStatus | null): number | null {
  const skew = useLive((s) => s.skew);
  const online = useLive((s) => s.conn === 'online');
  const timed = !!st && online && st.scene.duration > 0 && !st.paused;
  const now = useNow(timed);
  return timed ? Math.max(0, Math.ceil((st.scene.startedAt + st.scene.duration - now - skew) / 1000)) : null;
}

const NEXT: Partial<Record<DirectorStatus['scene']['type'], string>> = { halftime: 'Babak kedua mulai', fulltime: 'Laga berikutnya', season: 'Musim baru mulai' };

/** Keterangan adegan dan lampu siaran. Saat server terputus, layar tidak boleh mengaku masih tayang. */
export function useOnAir(): { text: string; lit: boolean } {
  const st = useLive((s) => s.status);
  const online = useLive((s) => s.conn === 'online');
  if (!st) return { text: '', lit: false };
  const name = SCENE_LABELS[st.scene.type];
  return { text: online ? (st.paused ? `${name}, dijeda` : name) : `${name}, data terakhir`, lit: online && st.scene.type === 'live' && !st.paused };
}

/** Papan skor yang mengikuti layar siaran. */
export function LiveBoard({ goals, children }: { goals?: readonly GoalView[]; children?: ReactNode }): ReactNode {
  const st = useLive((s) => s.status);
  const matchday = useLive((s) => s.base?.season.matchday);
  const season = useLive((s) => s.base?.season.name);
  const left = useSceneLeft(st);
  const onAir = useOnAir();
  if (!st) return <section className="board board-empty"><p className="loading">Menunggu data dari server…</p></section>;
  const m = st.match;
  const soon = left !== null && NEXT[st.scene.type] ? `${NEXT[st.scene.type]} dalam ${duration(left)}` : null;
  if (!m) {
    return (
      <section className="board board-empty" aria-label="Papan skor">
        {st.sim.active ? <SimBar /> : <p>{st.scene.type === 'season' ? `Musim selesai. ${soon ?? ''}` : 'Tidak ada laga di layar. Tekan Mulai laga untuk menayangkan laga berikutnya.'}</p>}
        {children && <div className="board-foot">{children}</div>}
      </section>
    );
  }
  const live = st.scene.type === 'live';
  const before = st.scene.type === 'preview' || st.scene.type === 'lineup';
  // Sebelum kick-off belum ada menit, jadi tempat jam dipakai untuk hitung mundur.
  const clock = before ? (left === null ? (st.paused ? 'Dijeda' : 'Segera') : duration(left)) : m.phase === PhaseCode.FullTime ? 'Selesai' : matchMinute(m.minute);
  const note = before ? `menuju ${st.scene.type === 'lineup' ? 'kick-off' : 'susunan pemain'}` : (soon ?? (live ? `Babak ${m.half === 1 ? 'pertama' : 'kedua'}, ${PHASE_LABELS[m.phase].toLowerCase()}` : ''));
  return (
    <>
      <Board
        title={m.kind === 'league' ? `${season ?? 'Liga'}, matchday ${matchday ?? ''}` : `Laga ${KIND_LABELS[m.kind].toLowerCase()}`}
        state={onAir.text} lit={onAir.lit}
        home={{ id: m.homeId, name: m.home, note: `${m.formations[0]}, ${STYLE_LABELS[m.styles[0]].toLowerCase()}` }}
        away={{ id: m.awayId, name: m.away, note: `${m.formations[1]}, ${STYLE_LABELS[m.styles[1]].toLowerCase()}` }}
        score={m.score} clock={clock} clockNote={note} {...(goals ? { goals } : {})}
      >
        {children}
      </Board>
      <SimBar />
    </>
  );
}
