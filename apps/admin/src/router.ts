import { useMemo, useSyncExternalStore } from 'react';

export interface Route {
  /** Alamat tanpa parameter, misalnya "/pemain/abc". */
  path: string;
  parts: readonly string[];
  query: URLSearchParams;
}

const subs = new Set<() => void>();
/** Alamat daftar yang terakhir dilihat per bagian, lengkap dengan filternya. */
const lists = new Map<string, string>();

function emit(): void {
  const { parts } = parse(location.hash);
  if (parts.length === 1) lists.set(parts[0]!, location.hash);
  for (const fn of [...subs]) fn();
}
window.addEventListener('hashchange', emit);

function subscribe(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

function parse(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const at = raw.indexOf('?');
  const path = (at < 0 ? raw : raw.slice(0, at)).replace(/\/+$/, '') || '/';
  return { path, parts: path.split('/').filter(Boolean).map(decode), query: new URLSearchParams(at < 0 ? '' : raw.slice(at + 1)) };
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return useMemo(() => parse(hash), [hash]);
}

/** Ubah parameter halaman ini tanpa menambah riwayat, supaya tombol kembali tetap berguna. */
export function setQuery(patch: Record<string, string | null>): void {
  const { path, query } = parse(location.hash);
  for (const [k, v] of Object.entries(patch)) {
    if (v) query.set(k, v);
    else query.delete(k);
  }
  const q = query.toString();
  history.replaceState(null, '', `#${path}${q ? `?${q}` : ''}`);
  emit();
}

/** Tautan kembali ke daftar tanpa menghilangkan filter yang tadi dipakai. */
export const listHref = (section: string): string => lists.get(section) ?? `#/${section}`;

export const playerHref = (id: string): string => `#/pemain/${encodeURIComponent(id)}`;
export const clubHref = (id: string): string => `#/klub/${encodeURIComponent(id)}`;
export const matchHref = (id: string): string => `#/statistik?laga=${encodeURIComponent(id)}`;

emit();
