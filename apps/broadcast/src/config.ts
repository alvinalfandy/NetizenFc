import type { GraphicsQuality } from '@nfc/shared';

const q = new URLSearchParams(location.search);
const on = (k: string): boolean => q.has(k) && q.get(k) !== '0';

/** Semua pilihan tampilan lewat alamat, sehingga satu halaman melayani OBS, pratinjau, dan pengembangan. */
export const URL_CONFIG = {
  /** Browser source OBS: tanpa tombol apa pun dan mengisi jendela persis. */
  obs: on('obs'),
  clean: on('clean') || on('obs') || on('preview'),
  /** Pratinjau di dalam dashboard: bersih dan tanpa suara. */
  preview: on('preview'),
  landscape: on('landscape'),
  phone: on('phone'),
  mute: on('mute') || on('preview'),
  quality: (['high', 'medium', 'low', 'canvas'].includes(q.get('quality') ?? '') ? q.get('quality') : null) as Exclude<GraphicsQuality, 'auto'> | null,
  fps: Number(q.get('fps') ?? 0) || 0,
  debug: on('debug'),
};
