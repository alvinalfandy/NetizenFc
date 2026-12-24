import { statSync } from 'node:fs';
import { cpus, freemem, loadavg, totalmem } from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';

export interface ClientPerf {
  at: number;
  fps: number;
  frameMs: number;
  p95Ms: number;
  quality: string;
  renderer: string;
  heapMb: number | null;
  width: number;
  height: number;
}

export interface MetricSample {
  at: number;
  /** Persen dari satu core. */
  procCpu: number;
  /** Persen dari seluruh core mesin. */
  sysCpu: number;
  rssMb: number;
  heapMb: number;
  loopP99Ms: number;
  tickMs: number;
  tickP95Ms: number;
  clients: number;
}

/** Pengambil contoh kinerja server. Semua angka diukur, tidak ada yang diperkirakan. */
export class Metrics {
  readonly history: MetricSample[] = [];
  readonly perf = new Map<string, ClientPerf>();
  readonly startedAt = Date.now();
  private cpu = process.cpuUsage();
  private at = performance.now();
  private sys = this.sysTimes();
  private readonly loop = monitorEventLoopDelay({ resolution: 10 });
  private timer: NodeJS.Timeout | null = null;
  onSample: ((s: MetricSample) => void) | null = null;

  constructor(private readonly ticks: () => readonly number[], private readonly clients: () => number, private readonly dbPath: string) {}

  start(): void {
    this.loop.enable();
    this.timer = setInterval(() => this.sample(), 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.loop.disable();
  }

  private sysTimes(): { idle: number; total: number } {
    let idle = 0;
    let total = 0;
    for (const c of cpus()) {
      idle += c.times.idle;
      total += c.times.idle + c.times.user + c.times.sys + c.times.nice + c.times.irq;
    }
    return { idle, total };
  }

  private sample(): void {
    const now = performance.now();
    const u = process.cpuUsage(this.cpu);
    const el = (now - this.at) * 1000;
    this.cpu = process.cpuUsage();
    this.at = now;
    const s = this.sysTimes();
    const dt = s.total - this.sys.total;
    const sysCpu = dt > 0 ? (1 - (s.idle - this.sys.idle) / dt) * 100 : 0;
    this.sys = s;
    const m = process.memoryUsage();
    const t = [...this.ticks()].sort((a, b) => a - b);
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const out: MetricSample = {
      at: Date.now(), procCpu: r2(((u.user + u.system) / el) * 100), sysCpu: r2(sysCpu), rssMb: r2(m.rss / 1048576), heapMb: r2(m.heapUsed / 1048576), loopP99Ms: r2(this.loop.percentile(99) / 1e6),
      tickMs: r2(t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0), tickP95Ms: r2(t.length ? t[Math.floor(t.length * 0.95)]! : 0), clients: this.clients(),
    };
    this.loop.reset();
    this.history.push(out);
    if (this.history.length > 600) this.history.shift();
    for (const [k, p] of this.perf) if (Date.now() - p.at > 15_000) this.perf.delete(k);
    this.onSample?.(out);
  }

  summary(): Record<string, unknown> {
    const size = (f: string): number => {
      try {
        return statSync(f).size;
      } catch {
        return 0;
      }
    };
    return {
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000), node: process.version, platform: `${process.platform} ${process.arch}`, cpuModel: cpus()[0]?.model.trim() ?? '?', cores: cpus().length,
      totalMemMb: Math.round(totalmem() / 1048576), freeMemMb: Math.round(freemem() / 1048576), load: loadavg().map((v) => Math.round(v * 100) / 100), dbMb: Math.round(((size(this.dbPath) + size(`${this.dbPath}-wal`)) / 1048576) * 100) / 100,
      last: this.history.at(-1) ?? null, clients: [...this.perf.values()],
    };
  }
}
