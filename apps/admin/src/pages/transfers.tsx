import type { ReactNode } from 'react';
import { formatMoney, TRANSFER_LABELS, type TransferKind } from '@nfc/shared';
import { num } from '../format.ts';
import { useApi } from '../hooks.ts';
import { useLive } from '../live.ts';
import { setQuery } from '../router.ts';
import type { TransferItem } from '../types.ts';
import { Await, Empty } from '../ui/feedback.tsx';
import { CheckField, type Option, SelectField } from '../ui/fields.tsx';
import { ClubLink, PlayerLink } from '../ui/football.tsx';
import { PageHead, Table } from '../ui/page.tsx';

const KINDS: readonly TransferKind[] = ['transfer', 'free', 'loan', 'renewal'];
const OPTIONS: readonly Option<string>[] = [{ value: '', label: 'Semua jenis' }, ...KINDS.map((k) => ({ value: k, label: TRANSFER_LABELS[k] }))];

/** Matchday berikutnya saat server membuka bursa: tiap 5 matchday dan tepat di tengah musim. */
function nextWindow(md: number, total: number): number | null {
  for (let m = md; m < total; m++) if (m % 5 === 0 || m === Math.floor(total / 2)) return m;
  return null;
}

export function TransfersPage({ query }: { query: URLSearchParams }): ReactNode {
  const season = useLive((s) => s.base?.season);
  const from = useApi<TransferItem[]>('/api/transfers?limit=300');
  const kind = query.get('jenis') ?? '';
  const viewers = query.get('penonton') === '1';
  const open = season ? nextWindow(season.matchday, season.totalMatchdays) : null;
  const when = !season ? '' : open === null ? 'Bursa dibuka lagi saat musim ditutup.' : `Bursa dibuka lagi setelah matchday ${open}.`;
  return (
    <>
      <PageHead title="Bursa transfer"><p className="lead">{when} Klub memutuskan sendiri berdasarkan kebutuhan, dana, dan keinginan pemain lewat !transfer. Semua uang di sini virtual.</p></PageHead>
      <div className="filters">
        <SelectField label="Jenis" value={kind} options={OPTIONS} onChange={(v) => setQuery({ jenis: v || null })} />
        <CheckField label="Hanya pemain penonton" checked={viewers} onChange={(v) => setQuery({ penonton: v ? '1' : null })} />
      </div>
      <Await from={from} what="transfer">
        {(all) => {
          const rows = all.filter((t) => (!kind || t.kind === kind) && (!viewers || t.isViewer));
          if (all.length === 0) return <Empty>Belum ada transfer di dunia ini. {when}</Empty>;
          if (rows.length === 0) return <Empty>Tidak ada transfer dengan filter ini.</Empty>;
          const spent = rows.reduce((s, t) => s + t.fee, 0);
          return (
            <>
              <p className="count">{num(rows.length)} perpindahan, total biaya {formatMoney(spent)}{all.length === 300 ? ', dari 300 catatan terbaru' : ''}</p>
              <Table name="Bursa transfer" head={<><th className="stick">Pemain</th><th>Jenis</th><th>Dari</th><th>Ke</th><th className="r">Biaya</th><th>Kapan</th><th>Alasan</th></>}>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="stick"><PlayerLink id={t.playerId} name={t.playerName} viewer={t.isViewer} /></td>
                    <td className="nowrap">{t.label}</td>
                    <td>{t.from ? <ClubLink club={t.from} /> : <span className="muted">Tanpa klub</span>}</td>
                    <td>{t.to ? <ClubLink club={t.to} /> : <span className="muted">Tanpa klub</span>}</td>
                    <td className="r strong">{t.fee > 0 ? formatMoney(t.fee) : <span className="muted">{t.kind === 'free' ? 'Gratis' : '-'}</span>}</td>
                    <td className="nowrap">Musim {t.seasonId}, matchday {t.matchday}</td>
                    <td className="wide">{t.reason}</td>
                  </tr>
                ))}
              </Table>
            </>
          );
        }}
      </Await>
    </>
  );
}
