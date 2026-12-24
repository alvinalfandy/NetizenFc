import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backup, DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import { createSchemaSql } from './schema.ts';

export interface Migration {
  version: number;
  name: string;
  up: (db: Db) => void;
}

/** Riwayat migrasi. Tambahkan entri baru di akhir; jangan mengubah entri yang sudah dirilis. */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'skema-awal',
    up: (db) => {
      for (const sql of createSchemaSql('sqlite')) db.exec(sql);
    },
  },
];

export type Row = Record<string, unknown>;

/** Pembungkus tipis node:sqlite: cache statement, transaksi bersarang aman, migrasi, dan backup. */
export class Db {
  readonly raw: DatabaseSync;
  private readonly cache = new Map<string, StatementSync>();
  private depth = 0;

  constructor(readonly path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000; PRAGMA wal_autocheckpoint = 800;');
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  private prep(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  run(sql: string, ...args: SQLInputValue[]): { changes: number; lastId: number } {
    const r = this.prep(sql).run(...args);
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
  }

  get<T = Row>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.prep(sql).get(...args) as T | undefined;
  }

  all<T = Row>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.prep(sql).all(...args) as T[];
  }

  /**
   * Semua perubahan di dalam fn berhasil bersama atau dibatalkan bersama. Boleh bersarang:
   * bagian dalam yang gagal hanya membatalkan bagiannya sendiri lewat savepoint.
   */
  tx<T>(fn: () => T): T {
    const inner = this.depth > 0;
    const sp = `sp${this.depth}`;
    this.raw.exec(inner ? `SAVEPOINT ${sp}` : 'BEGIN IMMEDIATE');
    this.depth++;
    try {
      const r = fn();
      this.raw.exec(inner ? `RELEASE ${sp}` : 'COMMIT');
      return r;
    } catch (err) {
      this.raw.exec(inner ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : 'ROLLBACK');
      throw err;
    } finally {
      this.depth--;
    }
  }

  version(): number {
    this.raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
    return this.get<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations')?.v ?? 0;
  }

  /** Jalankan migrasi yang belum diterapkan, masing-masing dalam transaksi sendiri. */
  migrate(list: readonly Migration[] = MIGRATIONS): number[] {
    const cur = this.version();
    const done: number[] = [];
    for (const m of list) {
      if (m.version <= cur) continue;
      this.tx(() => {
        m.up(this);
        this.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', m.version, m.name, Date.now());
      });
      done.push(m.version);
    }
    return done;
  }

  integrity(): boolean {
    return this.get<{ integrity_check: string }>('PRAGMA integrity_check')?.integrity_check === 'ok';
  }

  /** Salinan konsisten ke berkas lain selagi database tetap dipakai. */
  async backupTo(dir: string, keep = 10): Promise<string> {
    mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const file = join(dir, `netizenfc-${stamp}.db`);
    await backup(this.raw, file);
    const old = readdirSync(dir)
      .filter((f) => /^netizenfc-.*\.db$/.test(f))
      .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)
      .slice(keep);
    for (const o of old) rmSync(join(dir, o.f), { force: true });
    return file;
  }

  close(): void {
    this.cache.clear();
    if (this.raw.isOpen) {
      if (this.path !== ':memory:') this.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      this.raw.close();
    }
  }
}
