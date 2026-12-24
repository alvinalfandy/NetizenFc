import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { errorText, get } from './api.ts';
import { useLive } from './live.ts';
import { toast } from './toast.ts';

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  /** Data yang tampil berasal dari alamat sebelumnya, misalnya halaman tabel yang lama. */
  stale: boolean;
  reload: () => void;
}

/**
 * Baca satu alamat API. Dimuat ulang sendiri saat tersambung lagi dan saat keadaan liga berubah.
 * `every` hanya untuk data yang tidak dikirim lewat WebSocket. `keep` menahan data lama ketika
 * alamat berubah supaya tabel tidak berkedip saat difilter.
 */
export function useApi<T>(path: string | null, o: { every?: number; keep?: boolean } = {}): Loaded<T> {
  const { every = 0, keep = false } = o;
  const online = useLive((s) => s.conn === 'online' && !s.resetting);
  const rev = useLive((s) => s.rev);
  const [turn, setTurn] = useState(0);
  const [got, setGot] = useState<{ path: string; data: T | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!path || !online) return;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async (): Promise<void> => {
      if (!document.hidden || every === 0) {
        try {
          const data = await get<T>(path, ctl.signal);
          if (ctl.signal.aborted) return;
          setGot({ path, data, error: null });
        } catch (err) {
          if (ctl.signal.aborted) return;
          setGot((old) => ({ path, data: old?.path === path || keep ? (old?.data ?? null) : null, error: errorText(err) }));
        }
      }
      if (every > 0 && !ctl.signal.aborted) timer = setTimeout(() => void load(), every);
    };
    void load();
    return () => {
      ctl.abort();
      clearTimeout(timer);
    };
  }, [path, online, rev, turn, every, keep]);

  const reload = useCallback(() => setTurn((t) => t + 1), []);
  const same = got?.path === path;
  return { data: got && (same || keep) ? got.data : null, error: same ? got.error : null, stale: got !== null && !same, reload };
}

/** Jalankan aksi tombol: kunci tombolnya, lalu kabari hasilnya. `job` mengembalikan kalimat berhasil. */
export function useRun(): [busy: string | null, run: (key: string, job: () => Promise<string>, fail: string) => Promise<boolean>] {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (key: string, job: () => Promise<string>, fail: string): Promise<boolean> => {
    setBusy(key);
    try {
      toast.ok(await job());
      return true;
    } catch (err) {
      toast.error(`${fail}: ${errorText(err)}`);
      return false;
    } finally {
      setBusy(null);
    }
  }, []);
  return [busy, run];
}

/** Waktu sekarang yang bergerak tiap detik, untuk hitung mundur. */
export function useNow(active = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** Nilai yang baru ikut berubah setelah pengetikan berhenti sebentar. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Untuk daftar tautan yang menggulung ke samping di ponsel: tautan halaman yang aktif digeser ke tengah. */
export function useActiveInView(active: string): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let alive = true;
    const center = (): void => {
      const nav = ref.current;
      const item = nav?.querySelector('[aria-current]');
      if (!alive || !nav || !item || nav.scrollWidth <= nav.clientWidth) return;
      const box = item.getBoundingClientRect();
      nav.scrollBy({ left: box.left + box.width / 2 - nav.getBoundingClientRect().left - nav.clientWidth / 2 });
    };
    center();
    // Lebar tulisan baru pasti setelah font dimuat.
    void document.fonts.ready.then(center);
    return () => {
      alive = false;
    };
  }, [active]);
  return ref;
}
