import { useSyncExternalStore } from 'react';

export interface Store<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(fn: () => void): () => void;
}

/** Penyimpanan kecil di luar React. State selalu diganti utuh, tidak pernah diubah di tempat. */
export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set: (next) => {
      state = typeof next === 'function' ? (next as (prev: T) => T)(state) : next;
      for (const fn of [...subs]) fn();
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

/** `pick` harus mengembalikan acuan yang stabil, yaitu bagian dari state dan bukan objek baru. */
export function useStore<T, S>(store: Store<T>, pick: (state: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()));
}
