import { type ReactNode, useState } from 'react';
import type { SceneType } from '@nfc/shared';
import { post } from '../api.ts';
import { duration } from '../format.ts';
import { useRun } from '../hooks.ts';
import { speedLabel, SPEEDS } from '../labels.ts';
import { kickOff, refreshStatus, useLive } from '../live.ts';
import type { DirectorStatus, SpeedMode } from '../types.ts';
import { Button } from './button.tsx';
import { Segmented } from './fields.tsx';

export async function setPaused(paused: boolean): Promise<string> {
  await post('/api/match/pause', { paused });
  await refreshStatus();
  return paused ? 'Laga dijeda' : 'Laga dilanjutkan';
}

export async function skipScene(): Promise<string> {
  await post('/api/match/skip');
  await refreshStatus();
  return 'Adegan dilewati';
}

/** Tombol mulai menyebut apa yang benar-benar dimulai, tergantung adegan yang tampil. */
const START: Partial<Record<SceneType, readonly [label: string, done: string]>> = {
  halftime: ['Mulai babak kedua', 'Babak kedua dimulai'], fulltime: ['Mulai laga berikutnya', 'Laga berikutnya dimulai'], season: ['Mulai musim baru', 'Musim baru dimulai'],
};

/** Mulai, jeda atau lanjutkan, dan lewati adegan. */
export function MatchButtons(): ReactNode {
  const st = useLive((s) => s.status);
  const online = useLive((s) => s.conn === 'online');
  const [busy, run] = useRun();
  const off = !online || !st || st.sim.active;
  const scene = st?.scene.type ?? 'idle';
  const live = scene === 'live';
  const canStart = !live && !st?.paused;
  const [startLabel, started] = START[scene] ?? ['Mulai laga', 'Laga dimulai'];
  return (
    <>
      <Button
        tone={canStart ? 'primary' : 'plain'} busy={busy === 'start'} disabled={off || live}
        onClick={() => void run('start', async () => { await kickOff(); return started; }, 'Gagal memulai laga')}
      >
        {startLabel}
      </Button>
      {st?.paused
        ? <Button tone="primary" busy={busy === 'pause'} disabled={off} onClick={() => void run('pause', () => setPaused(false), 'Gagal melanjutkan laga')}>Lanjutkan laga</Button>
        : <Button busy={busy === 'pause'} disabled={off || !st.match} onClick={() => void run('pause', () => setPaused(true), 'Gagal menjeda laga')}>Jeda laga</Button>}
      <Button busy={busy === 'skip'} disabled={off || live || scene === 'idle' || scene === 'season'} onClick={() => void run('skip', skipScene, 'Gagal melewati adegan')}>Lewati adegan</Button>
    </>
  );
}

const FACTOR: Record<Exclude<SpeedMode, 'max'>, number> = { broadcast: 1, realtime: 1, fast2: 2, fast4: 4, fast8: 8 };

export const chosenSpeed = (st: DirectorStatus): SpeedMode => (st.speed === 'broadcast' && st.realtimeNext ? 'realtime' : st.speed);

/** Penjelasan jujur tentang apa yang sedang dan akan terjadi pada kecepatan terpilih. */
function speedHint(st: DirectorStatus): string {
  if (st.speed === 'max') return 'Laga selesai dalam hitungan detik. Berlaku terus sampai kecepatan diganti.';
  const next = st.realtimeNext ? 'Laga berikutnya memakai babak 45 menit.' : '';
  if (!st.match) return next || 'Berlaku untuk laga berikutnya.';
  // Laga waktu nyata dibuat dengan 2.700 detik per babak, laga siaran 210 detik fisika.
  const real = Math.abs(st.rate / FACTOR[st.speed] - 1) < 0.01;
  const half = `Laga ini sekitar ${duration((real ? 2700 : 210) / st.rate)} per babak.`;
  if (real && !st.realtimeNext) return `${half} Laga berikutnya kembali ke babak siaran 3 menit.`;
  return real ? half : `${half} ${next}`.trim();
}

export function SpeedControl({ explain = false }: { explain?: boolean }): ReactNode {
  const st = useLive((s) => s.status);
  const online = useLive((s) => s.conn === 'online');
  const [, run] = useRun();
  // Pilihan langsung terlihat; bila server menolak, kembali ke keadaan sebenarnya.
  const [asked, setAsked] = useState<SpeedMode | null>(null);
  const change = (mode: SpeedMode): void => {
    setAsked(mode);
    void run('speed', async () => {
      await post('/api/match/speed', { mode });
      await refreshStatus();
      return mode === 'realtime' ? 'Waktu nyata berlaku mulai laga berikutnya' : `Kecepatan diubah ke ${speedLabel(mode).toLowerCase()}`;
    }, 'Gagal mengubah kecepatan').finally(() => setAsked(null));
  };
  return (
    <Segmented
      label="Kecepatan laga" showLabel={explain} value={asked ?? (st ? chosenSpeed(st) : 'broadcast')} disabled={!online || !st} onChange={change}
      options={SPEEDS.map((s) => ({ value: s.mode, label: s.label }))} hint={explain && st ? speedHint(st) : undefined}
    />
  );
}

export function MatchControls({ explain = false }: { explain?: boolean }): ReactNode {
  return (
    <div className="controls">
      <div className="actions"><MatchButtons /></div>
      <SpeedControl explain={explain} />
    </div>
  );
}
