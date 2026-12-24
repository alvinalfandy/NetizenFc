import type { ReactNode } from 'react';
import type { TeamMatchStats } from '@nfc/shared';
import { num } from '../format.ts';
import { STAT_GROUPS, type StatDef } from '../labels.ts';

/** Panjang batang dalam persen: skala penuh untuk persentase, bagian dari jumlah keduanya untuk hitungan. */
function shares(d: StatDef, h: number, a: number): [number, number] {
  if (d.percent) return [h, a];
  const sum = h + a;
  return sum > 0 ? [(h / sum) * 100, (a / sum) * 100] : [0, 0];
}

function Row({ d, h, a }: { d: StatDef; h: number; a: number }): ReactNode {
  const [sh, sa] = shares(d, h, a);
  const show = (v: number): string => `${num(v, d.digits ?? 0)}${d.unit ?? ''}`;
  return (
    <tr>
      <td className="cmp-home" data-lead={h > a ? '' : undefined}>{show(h)}<i aria-hidden="true"><b style={{ width: `${sh}%` }} /></i></td>
      <th scope="row">{d.label}</th>
      <td className="cmp-away" data-lead={a > h ? '' : undefined}>{show(a)}<i aria-hidden="true"><b style={{ width: `${sa}%` }} /></i></td>
    </tr>
  );
}

export function CompareStats({ stats, home, away }: { stats: readonly [TeamMatchStats, TeamMatchStats]; home: string; away: string }): ReactNode {
  return (
    <div className="cmp">
      <p className="cmp-key"><span className="key-home">{home}</span><span className="key-away">{away}</span></p>
      <div className="cmp-groups">
        {STAT_GROUPS.map((g) => (
          <table key={g.title}>
            <caption>{g.title}</caption>
            <thead className="sr-only"><tr><th>{home}</th><th>Statistik</th><th>{away}</th></tr></thead>
            <tbody>{g.stats.map((d) => <Row key={d.key} d={d} h={stats[0][d.key]} a={stats[1][d.key]} />)}</tbody>
          </table>
        ))}
      </div>
    </div>
  );
}
