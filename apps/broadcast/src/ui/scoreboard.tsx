import { type ReactNode, useEffect, useRef } from 'react';
import { type GoalView, type LiveInfo, type MatchInfo, PhaseCode, type Side, type TeamInfo } from '@nfc/shared';
import { useUi } from '../store.ts';
import { Crest, Fit, splitName, vars } from './parts.tsx';

/** Elemen jam diperbarui langsung oleh loop gambar, tanpa menggambar ulang React setiap detik. */
const clocks = new Set<HTMLElement>();
let clockText = '00:00';
export function setClock(matchSeconds: number, half: number): void {
  const cap = half === 1 ? 2700 : 5400;
  const s = Math.min(cap, matchSeconds);
  clockText = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  for (const e of clocks) e.textContent = clockText;
}
export function Clock(): ReactNode {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const e = ref.current!;
    e.textContent = clockText;
    clocks.add(e);
    return () => {
      clocks.delete(e);
    };
  }, []);
  return <span ref={ref} className="clock-t" />;
}

/** "Alvin 23', 67'": gol satu pemain digabung dalam satu baris. */
export function goalLines(goals: readonly GoalView[], side: Side): { name: string; mins: string; isViewer: boolean }[] {
  const out: { name: string; mins: string; isViewer: boolean }[] = [];
  for (const g of goals) {
    if (g.side !== side) continue;
    const m = `${g.minute}'${g.penalty ? ' (P)' : ''}${g.own ? ' (BD)' : ''}`;
    const e = out.find((x) => x.name === g.scorer && !g.own);
    if (e) e.mins += `, ${m}`;
    else out.push({ name: g.scorer, mins: m, isViewer: g.isViewer });
  }
  return out;
}

function Team({ t, side, reds }: { t: TeamInfo; side: Side; reds: number }): ReactNode {
  const [city, nick] = splitName(t.name);
  return (
    <div className={`sb-team ${side === 0 ? 'home' : 'away'}`} style={vars({ '--c': t.colors.primary })}>
      <div className="sb-crest"><Crest id={t.clubId} size={96} /></div>
      <div className="sb-name">
        <span className="sb-city">{city}{reds > 0 && <span className="sb-reds">{Array.from({ length: Math.min(3, reds) }, (_, i) => <i key={i} />)}</span>}</span>
        <Fit className="sb-nick" align={side === 0 ? 'left' : 'right'}>{nick}</Fit>
      </div>
    </div>
  );
}

const phaseLabel = (l: LiveInfo): string => {
  if (l.phase === PhaseCode.HalfTime) return 'Turun minum';
  if (l.phase === PhaseCode.FullTime) return 'Selesai';
  return `Babak ${l.half}`;
};

export function Scoreboard({ m, live }: { m: MatchInfo; live: LiveInfo }): ReactNode {
  const paused = live.paused;
  const h = goalLines(live.goals, 0);
  const a = goalLines(live.goals, 1);
  // Animasi angka dipicu lewat key agar berjalan tepat sekali per gol.
  return (
    <header className="sb">
      <div className="sb-top">
        <img src="/assets/ui/logo-full.svg" className="sb-logo" alt="NETIZEN FC" />
        <span className="sb-comp"><b>{m.competition}</b><span>{m.round}</span></span>
      </div>
      <div className="sb-main">
        <Team t={m.home} side={0} reds={live.reds[0]} />
        <div className="sb-score" aria-label={`Skor ${live.score[0]} lawan ${live.score[1]}`}>
          <b key={`h${live.score[0]}`} className={live.score[0] > 0 ? 'pop' : ''}>{live.score[0]}</b>
          <i />
          <b key={`a${live.score[1]}`} className={live.score[1] > 0 ? 'pop' : ''}>{live.score[1]}</b>
        </div>
        <Team t={m.away} side={1} reds={live.reds[1]} />
      </div>
      <div className="sb-foot">
        <div className="sb-goals">{h.slice(-3).map((g) => <span key={g.name}><b className={g.isViewer ? 'v' : ''}>{g.name}</b> {g.mins}</span>)}</div>
        <div className="sb-clock">
          <Clock />
          {live.addedShown > 0 && <em>+{live.addedShown}</em>}
          <span>{paused ? 'Jeda siaran' : phaseLabel(live)}</span>
        </div>
        <div className="sb-goals away">{a.slice(-3).map((g) => <span key={g.name}><b className={g.isViewer ? 'v' : ''}>{g.name}</b> {g.mins}</span>)}</div>
      </div>
    </header>
  );
}

export function ScoreboardLive(): ReactNode {
  const m = useUi((u) => u.s?.match ?? null);
  const live = useUi((u) => u.s?.live ?? null);
  return m && live ? <Scoreboard m={m} live={live} /> : null;
}
