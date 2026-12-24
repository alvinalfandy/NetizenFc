import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export interface LogEntry {
  at: number;
  level: LogLevel;
  scope: string;
  msg: string;
}

const MAX_BYTES = 2 * 1024 * 1024;
const KEEP = 4;

/** Log ke konsol, berkas berputar (maks 5 x 2 MB), dan ring memori untuk dashboard. */
export class Logger {
  private readonly ring: LogEntry[] = [];
  private readonly file: string;
  private size = 0;
  private buf = '';
  private readonly timer: NodeJS.Timeout;
  onEntry: ((e: LogEntry) => void) | null = null;

  constructor(private readonly dir: string, private readonly quiet = false) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'server.log');
    this.size = existsSync(this.file) ? statSync(this.file).size : 0;
    this.timer = setInterval(() => this.flush(), 1000);
    this.timer.unref();
  }

  log(level: LogLevel, scope: string, msg: string): void {
    const e: LogEntry = { at: Date.now(), level, scope, msg };
    this.ring.push(e);
    if (this.ring.length > 500) this.ring.shift();
    const line = `${new Date(e.at).toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${msg}`;
    if (!this.quiet && level !== 'debug') console.log(line);
    this.buf += `${line}\n`;
    if (this.buf.length > 32_768) this.flush();
    this.onEntry?.(e);
  }

  info = (scope: string, msg: string): void => this.log('info', scope, msg);
  warn = (scope: string, msg: string): void => this.log('warn', scope, msg);
  error = (scope: string, msg: string, err?: unknown): void => this.log('error', scope, err ? `${msg}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}` : msg);

  recent(n = 200): LogEntry[] {
    return this.ring.slice(-n);
  }

  flush(): void {
    if (!this.buf) return;
    const chunk = this.buf;
    this.buf = '';
    try {
      if (this.size + chunk.length > MAX_BYTES) this.rotate();
      appendFileSync(this.file, chunk);
      this.size += chunk.length;
    } catch {
      // Kegagalan menulis log tidak boleh menghentikan siaran.
    }
  }

  private rotate(): void {
    rmSync(join(this.dir, `server.${KEEP}.log`), { force: true });
    for (let i = KEEP - 1; i >= 1; i--) {
      const f = join(this.dir, `server.${i}.log`);
      if (existsSync(f)) renameSync(f, join(this.dir, `server.${i + 1}.log`));
    }
    if (existsSync(this.file)) renameSync(this.file, join(this.dir, 'server.1.log'));
    this.size = 0;
  }

  close(): void {
    clearInterval(this.timer);
    this.flush();
  }
}
