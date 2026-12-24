import type { ReactNode } from 'react';
import { PhaseCode } from '@nfc/shared';
import { duration, matchMinute } from '../format.ts';
import { useNow, useRun } from '../hooks.ts';
import { useLive } from '../live.ts';
import type { LiveMatch } from '../types.ts';
import { Button } from './button.tsx';
import { setPaused, skipScene } from './controls.tsx';
import { Crest, useShortName } from './football.tsx';
import { Progress } from './feedback.tsx';
import { useOnAir } from './scoreboard.tsx';

const clock = (m: LiveMatch): string => (m.phase === PhaseCode.FullTime ? 'Selesai' : m.tick > 0 ? matchMinute(m.minute) : 'Segera');

function PauseButton(): ReactNode {
  const st = useLive((s) => s.status);
  const online = useLive((s) => s.conn === 'online');
  const [busy, run] = useRun();
  if (!st) return null;
  return (
    <Button
      tone={st.paused ? 'primary' : 'plain'} busy={busy !== null} disabled={!online || st.sim.active}
      onClick={() => void run('pause', () => setPaused(!st.paused), st.paused ? 'Gagal melanjutkan laga' : 'Gagal menjeda laga')}
    >
      {st.paused ? 'Lanjutkan laga' : 'Jeda laga'}
    </Button>
  );
}

function useSimText(): string | null {
  const sim = useLive((s) => s.status?.sim);
  const skew = useLive((s) => s.skew);
  const now = useNow(sim?.active ?? false);
  if (!sim?.active) return null;
  return sim.total > 1 ? `${sim.label}: ${sim.done} dari ${sim.total}` : `${sim.label}, ${duration((now + skew - sim.startedAt) / 1000)}`;
}

/** Laga yang tampil, selalu terlihat di halaman mana pun. */
export function OnAirStrip(): ReactNode {
  const st = useLive((s) => s.status);
  const [busy, run] = useRun();
  const sim = useSimText();
  const onAir = useOnAir();
  if (!st) return <div className="strip"><span className="muted">Menunggu data dari server…</span></div>;
  const m = st.match;
  return (
    <div className="strip">
      {m
        ? (
          <a className="strip-match" href="#/pertandingan" aria-label={`${m.home} ${m.score[0]} lawan ${m.score[1]} ${m.away}, buka halaman pertandingan`}>
            <Crest id={m.homeId} size={26} /><span>{m.home}</span>
            <b>{m.score[0]}</b><i /><b>{m.score[1]}</b>
            <span>{m.away}</span><Crest id={m.awayId} size={26} />
          </a>
        )
        : <span className="strip-idle">{sim ?? 'Tidak ada laga di layar'}</span>}
      {st.sim.active && <Progress value={st.sim.done} max={st.sim.total} label={st.sim.label} />}
      {m && <span className="strip-clock">{clock(m)}</span>}
      <span className="board-state" data-lit={onAir.lit ? '' : undefined}>{onAir.text}</span>
      <span className="actions">
        {m && <PauseButton />}
        {m && st.scene.type !== 'live' && (
          <Button busy={busy !== null} disabled={st.sim.active} onClick={() => void run('skip', skipScene, 'Gagal melewati adegan')}>Lewati adegan</Button>
        )}
      </span>
    </div>
  );
}

/** Versi satu baris untuk bilah atas di ponsel. */
export function OnAirMini(): ReactNode {
  const st = useLive((s) => s.status);
  const short = useShortName();
  const sim = useSimText();
  if (!st) return null;
  const m = st.match;
  return (
    <div className="mini">
      {m
        ? <a href="#/pertandingan" aria-label={`${m.home} ${m.score[0]} lawan ${m.score[1]} ${m.away}`}><span>{short(m.homeId, m.home)}</span> <b>{m.score[0]}-{m.score[1]}</b> <span>{short(m.awayId, m.away)}</span> <small>{clock(m)}</small></a>
        : <span className="mini-idle">{sim ?? 'Tidak ada laga'}</span>}
      {m && <PauseButton />}
    </div>
  );
}
