import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { MatchEngine } from '@nfc/match-engine';
import type { MatchConfig, MatchResult } from '@nfc/shared';
import type { Logger } from '../logger.ts';

interface Job {
  id: number;
  config: MatchConfig;
  resolve: (r: MatchResult) => void;
  reject: (e: Error) => void;
}

/**
 * Kumpulan worker thread untuk laga latar, supaya simulasi berat tidak mengganggu
 * ketukan siaran. Tanpa berkas worker (mode uji), laga dijalankan di thread utama.
 */
export class MatchPool {
  private readonly workers: { w: Worker; job: Job | null }[] = [];
  private readonly queue: Job[] = [];
  private seq = 0;
  private closed = false;
  done = 0;
  totalMs = 0;

  constructor(size: number, private readonly log: Logger) {
    const file = fileURLToPath(new URL('./match-worker.js', import.meta.url));
    if (existsSync(file)) for (let i = 0; i < size; i++) this.spawn(file);
    else log.info('pool', 'Worker tidak ditemukan, laga latar memakai thread utama');
  }

  private spawn(file: string): void {
    const slot: { w: Worker; job: Job | null } = { w: new Worker(file), job: null };
    slot.w.on('message', (m: { id: number; result?: MatchResult; error?: string; ms?: number }) => {
      const job = slot.job;
      slot.job = null;
      if (job) {
        if (m.result) {
          this.done++;
          this.totalMs += m.ms ?? 0;
          job.resolve(m.result);
        } else job.reject(new Error(m.error ?? 'Simulasi gagal'));
      }
      this.pump();
    });
    slot.w.on('error', (err) => {
      this.log.error('pool', 'Worker berhenti karena galat', err);
      const job = slot.job;
      this.workers.splice(this.workers.indexOf(slot), 1);
      if (job) this.queue.unshift(job);
      if (!this.closed) this.spawn(file);
      this.pump();
    });
    slot.w.unref();
    this.workers.push(slot);
  }

  run(config: MatchConfig): Promise<MatchResult> {
    if (this.workers.length === 0) {
      return new Promise((resolve, reject) => {
        setImmediate(() => {
          try {
            resolve(new MatchEngine(config, { record: false }).runToEnd());
            this.done++;
          } catch (e) {
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        });
      });
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ id: ++this.seq, config, resolve, reject });
      this.pump();
    });
  }

  private pump(): void {
    for (const s of this.workers) {
      if (s.job || this.queue.length === 0) continue;
      s.job = this.queue.shift()!;
      s.w.postMessage({ id: s.job.id, config: s.job.config });
    }
  }

  stats(): { workers: number; queued: number; busy: number; done: number; avgMs: number } {
    return { workers: this.workers.length, queued: this.queue.length, busy: this.workers.filter((w) => w.job).length, done: this.done, avgMs: this.done ? Math.round(this.totalMs / this.done) : 0 };
  }

  async close(): Promise<void> {
    this.closed = true;
    this.queue.length = 0;
    await Promise.all(this.workers.map((s) => s.w.terminate()));
  }
}
