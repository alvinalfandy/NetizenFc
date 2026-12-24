import { useSyncExternalStore } from 'react';
import type { BroadcastState, CardItem, PanelKind, ReplayInfo, SayLine, ServerMessage, StageItem, SubView, ToastItem } from '@nfc/shared';

export interface Ui {
  online: boolean;
  s: BroadcastState | null;
  /** Selisih jam server terhadap jam layar, milidetik. */
  skew: number;
  say: SayLine | null;
  card: CardItem | null;
  stage: StageItem | null;
  sub: (SubView & { key: number }) | null;
  toast: ToastItem | null;
  /** Panel yang diminta server, misalnya karena penonton mengetik !klasemen. */
  forced: { kind: PanelKind; key: number } | null;
  replay: ReplayInfo | null;
}

let ui: Ui = { online: false, s: null, skew: 0, say: null, card: null, stage: null, sub: null, toast: null, forced: null, replay: null };
const subs = new Set<() => void>();
const timers = new Map<string, number>();

export const getUi = (): Ui => ui;

export function setUi(p: Partial<Ui>): void {
  ui = { ...ui, ...p };
  for (const f of subs) f();
}

const subscribe = (f: () => void): (() => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** Berlangganan sebagian state; komponen hanya digambar ulang bila nilai pilihannya berubah. */
export function useUi<T>(pick: (u: Ui) => T): T {
  return useSyncExternalStore(subscribe, () => pick(ui));
}

/** Tampilkan sesuatu selama sekian milidetik, lalu hapus bila belum diganti. */
function hold<K extends 'say' | 'card' | 'stage' | 'sub' | 'toast' | 'forced'>(k: K, v: Ui[K], ms: number): void {
  setUi({ [k]: v } as Partial<Ui>);
  clearTimeout(timers.get(k));
  timers.set(k, window.setTimeout(() => {
    if (ui[k] === v) setUi({ [k]: null } as Partial<Ui>);
  }, ms));
}

let sayUntil = 0;
let seq = 0;

/** Terapkan pesan server ke state layar. Mengembalikan true bila ini state penuh. */
export function applyMessage(m: ServerMessage): void {
  switch (m.t) {
    case 'state':
      setUi({ s: m.s, skew: m.s.serverTime - Date.now(), stage: null, card: null, sub: null, toast: null, replay: null });
      break;
    case 'patch':
      if (ui.s) {
        const p: Partial<Ui> = { s: { ...ui.s, ...m.p } };
        // Laga baru: bersihkan sisa grafis laga sebelumnya.
        if (m.p.match && m.p.match.id !== ui.s.match?.id) Object.assign(p, { say: null, sub: null, replay: null });
        setUi(p);
      }
      break;
    case 'say': {
      const now = performance.now();
      // Kalimat penting tidak boleh dipotong kalimat isian.
      if (ui.say && now < sayUntil && m.line.priority < ui.say.priority) return;
      const ms = Math.min(6500, 1900 + m.line.text.length * 46);
      sayUntil = now + Math.min(2600, ms * 0.6);
      hold('say', m.line, ms);
      break;
    }
    case 'card':
      hold('card', m.card, m.card.ms);
      break;
    case 'stage':
      hold('stage', m.item, m.item.ms);
      break;
    case 'sub':
      hold('sub', { ...m.view, key: ++seq }, 4600);
      break;
    case 'toast':
      hold('toast', m.toast, 3200);
      break;
    case 'panel':
      hold('forced', { kind: m.kind, key: ++seq }, m.ms);
      break;
    case 'replay':
      setUi({ replay: m.info });
      break;
    case 'replay_end':
      if (ui.replay?.id === m.id) setUi({ replay: null });
      break;
    case 'fx':
      break;
  }
}
