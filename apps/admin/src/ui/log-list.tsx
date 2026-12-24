import type { ReactNode } from 'react';
import { clockTime } from '../format.ts';
import { LEVEL_LABELS } from '../labels.ts';
import type { LogEntry } from '../types.ts';

/** `compact` hanya menampilkan waktu dan pesan; tingkatnya disebut bila bukan catatan biasa. */
export function LogList({ entries, compact = false }: { entries: readonly LogEntry[]; compact?: boolean }): ReactNode {
  return (
    <ol className={compact ? 'log log-compact' : 'log'}>
      {entries.map((e, i) => (
        <li key={`${e.at}-${entries.length - i}`} data-level={e.level}>
          <time>{clockTime(e.at)}</time>
          {!compact && <span className="log-level">{LEVEL_LABELS[e.level]}</span>}
          {!compact && <span className="log-scope">{e.scope}</span>}
          <span className="log-msg">{compact && (e.level === 'warn' || e.level === 'error') && <b>{LEVEL_LABELS[e.level]}: </b>}{e.msg}</span>
        </li>
      ))}
    </ol>
  );
}
