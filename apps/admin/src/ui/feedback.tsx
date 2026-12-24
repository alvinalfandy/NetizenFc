import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { duration, num } from '../format.ts';
import type { Loaded } from '../hooks.ts';
import { useNow } from '../hooks.ts';
import { useLive } from '../live.ts';
import { useStore } from '../store.ts';
import { dismiss, toasts } from '../toast.ts';
import { Button } from './button.tsx';

export function Toaster(): ReactNode {
  const list = useStore(toasts, (s) => s);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Dibuka ulang sebagai popover setiap ada kabar baru, supaya selalu berada di atas dialog.
    const box = ref.current!;
    if (box.matches(':popover-open')) box.hidePopover();
    if (list.length) box.showPopover();
  }, [list]);
  return (
    <div ref={ref} popover="manual" className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast" data-tone={t.tone}>
          <span>{t.text}</span>
          <button type="button" onClick={() => dismiss(t.id)}>Tutup</button>
        </div>
      ))}
    </div>
  );
}

export function Progress({ value, max, label }: { value: number; max: number; label: string }): ReactNode {
  const known = value > 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} {...(known ? { 'aria-valuenow': value } : {})} data-waiting={known ? undefined : ''}>
      <i style={known ? { width: `${Math.min(100, (value / max) * 100)}%` } : undefined} />
    </div>
  );
}

/** Kemajuan simulasi massal. Muncul hanya selama server mengerjakannya. */
export function SimBar(): ReactNode {
  const sim = useLive((s) => s.status?.sim);
  const skew = useLive((s) => s.skew);
  const now = useNow(sim?.active ?? false);
  if (!sim?.active) return null;
  const spent = Math.max(0, (now + skew - sim.startedAt) / 1000);
  const left = sim.done > 0 ? (spent / sim.done) * (sim.total - sim.done) : null;
  return (
    <div className="simbar">
      <div className="simbar-text">
        <strong>{sim.label}</strong>
        <span>{num(sim.done)} dari {num(sim.total)} matchday</span>
        <span>{left === null ? `Berjalan ${duration(spent)}` : `Sisa sekitar ${duration(left)}`}</span>
      </div>
      <Progress value={sim.done} max={sim.total} label={sim.label} />
    </div>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <div className="empty">
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Tampilkan isi bila datanya ada; bila tidak, kabari sedang memuat atau apa yang gagal. */
export function Await<T>({ from, what, children }: { from: Loaded<T>; what: string; children: (data: T) => ReactNode }): ReactNode {
  if (from.data !== null) return <div className={from.stale ? 'stale' : undefined}>{children(from.data)}</div>;
  if (from.error) return <Empty action={<Button onClick={from.reload}>Coba lagi</Button>}>Gagal memuat {what}: {from.error}.</Empty>;
  return <p className="loading">Memuat {what}…</p>;
}
