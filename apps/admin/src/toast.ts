import { createStore } from './store.ts';

export interface Toast {
  id: number;
  tone: 'ok' | 'error' | 'info';
  text: string;
}

export const toasts = createStore<readonly Toast[]>([]);
let seq = 0;

function push(tone: Toast['tone'], text: string, ms: number): void {
  const id = ++seq;
  toasts.set((list) => [...list.slice(-3), { id, tone, text }]);
  setTimeout(() => dismiss(id), ms);
}

export function dismiss(id: number): void {
  toasts.set((list) => list.filter((t) => t.id !== id));
}

export const toast = {
  ok: (text: string): void => push('ok', text, 4500),
  info: (text: string): void => push('info', text, 6000),
  error: (text: string): void => push('error', text, 9000),
};
