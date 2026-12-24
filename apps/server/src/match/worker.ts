import { parentPort } from 'node:worker_threads';
import { MatchEngine } from '@nfc/match-engine';
import type { MatchConfig } from '@nfc/shared';

/** Pekerja laga latar: engine yang sama dengan siaran, tanpa perekaman frame. */
parentPort?.on('message', (job: { id: number; config: MatchConfig }) => {
  try {
    const t0 = performance.now();
    const result = new MatchEngine(job.config, { record: false }).runToEnd();
    parentPort!.postMessage({ id: job.id, result, ms: performance.now() - t0 });
  } catch (err) {
    parentPort!.postMessage({ id: job.id, error: err instanceof Error ? (err.stack ?? err.message) : String(err) });
  }
});
