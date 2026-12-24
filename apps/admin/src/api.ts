import { createStore } from './store.ts';

const TOKEN_KEY = 'nfc-admin-token';

/** status 0 berarti server tidak menjawab sama sekali. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** true ketika server menolak token; tampilan meminta token baru. */
export const locked = createStore(false);

export const getToken = (): string => sessionStorage.getItem(TOKEN_KEY) ?? '';

export function setToken(token: string): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (method === 'POST') headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { method, headers, ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}), ...(signal ? { signal } : {}) });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(0, 'server tidak menjawab');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    if (res.status === 401) locked.set(true);
    throw new ApiError(res.status, data?.error ?? `server membalas kode ${res.status}`);
  }
  return data as T;
}

export const get = <T>(path: string, signal?: AbortSignal): Promise<T> => request<T>('GET', path, undefined, signal);
export const post = <T = { ok: true }>(path: string, body?: Record<string, unknown>): Promise<T> => request<T>('POST', path, body);

export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));
