import type { ChatEvent } from './types.ts';

export interface QueueOptions {
  maxSize: number;
  /** Banyak id event yang diingat untuk menolak duplikat. */
  dedupeSize: number;
  /** Batas komentar per pengguna dalam jendela waktu. */
  userBurst: number;
  userWindowMs: number;
  /** Teks identik berulang dianggap spam. */
  repeatLimit: number;
  muteMs: number;
}

export type RejectReason = 'duplicate' | 'full' | 'rate' | 'spam' | 'muted';

export interface QueueStats {
  size: number;
  accepted: number;
  rejected: Record<RejectReason, number>;
  processed: number;
}

interface UserTrack {
  times: number[];
  lastText: string;
  repeats: number;
  mutedUntil: number;
}

const DEFAULTS: QueueOptions = { maxSize: 5000, dedupeSize: 20000, userBurst: 6, userWindowMs: 10_000, repeatLimit: 4, muteMs: 30_000 };

/**
 * Antrean interaksi dengan deduplikasi, pembatasan laju per pengguna, dan dua jalur prioritas
 * (!join selalu didahulukan). Tahan ledakan komentar karena pemrosesan ditarik bertahap oleh server.
 */
export class InteractionQueue {
  private readonly o: QueueOptions;
  private high: ChatEvent[] = [];
  private normal: ChatEvent[] = [];
  private readonly seen = new Set<string>();
  private readonly users = new Map<string, UserTrack>();
  private readonly s: QueueStats = { size: 0, accepted: 0, rejected: { duplicate: 0, full: 0, rate: 0, spam: 0, muted: 0 }, processed: 0 };

  constructor(opts: Partial<QueueOptions> = {}) {
    this.o = { ...DEFAULTS, ...opts };
  }

  enqueue(e: ChatEvent): { ok: true } | { ok: false; reason: RejectReason } {
    const no = (reason: RejectReason): { ok: false; reason: RejectReason } => {
      this.s.rejected[reason]++;
      return { ok: false, reason };
    };
    if (this.seen.has(e.id)) return no('duplicate');
    this.remember(e.id);
    if (this.size >= this.o.maxSize) return no('full');
    if (e.kind === 'comment') {
      const key = `${e.platform}:${e.userId}`;
      const u = this.users.get(key) ?? { times: [], lastText: '', repeats: 0, mutedUntil: 0 };
      this.users.delete(key);
      this.users.set(key, u);
      if (this.users.size > 20_000) this.users.delete(this.users.keys().next().value!);
      if (e.at < u.mutedUntil) return no('muted');
      u.times = u.times.filter((t) => e.at - t < this.o.userWindowMs);
      const text = e.text.trim().toLowerCase();
      u.repeats = text === u.lastText ? u.repeats + 1 : 1;
      u.lastText = text;
      if (u.repeats > this.o.repeatLimit) {
        u.mutedUntil = e.at + this.o.muteMs;
        u.repeats = 0;
        return no('spam');
      }
      if (u.times.length >= this.o.userBurst) return no('rate');
      u.times.push(e.at);
    }
    if (/^!join\b/i.test(e.text.trim())) this.high.push(e);
    else this.normal.push(e);
    this.s.accepted++;
    return { ok: true };
  }

  /** Ambil paling banyak n event, pendaftaran lebih dulu. */
  drain(n: number): ChatEvent[] {
    const out = this.high.splice(0, n);
    if (out.length < n) out.push(...this.normal.splice(0, n - out.length));
    this.s.processed += out.length;
    return out;
  }

  get size(): number {
    return this.high.length + this.normal.length;
  }

  stats(): QueueStats {
    return { ...this.s, rejected: { ...this.s.rejected }, size: this.size };
  }

  private remember(id: string): void {
    this.seen.add(id);
    if (this.seen.size > this.o.dedupeSize) this.seen.delete(this.seen.values().next().value!);
  }
}
