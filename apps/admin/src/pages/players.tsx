import { type ReactNode, useEffect, useState } from 'react';
import { formatMoney } from '@nfc/shared';
import { num } from '../format.ts';
import { useApi, useDebounced } from '../hooks.ts';
import { useLive } from '../live.ts';
import { setQuery } from '../router.ts';
import type { PlayerBrief } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { type Option, SelectField, TextField } from '../ui/fields.tsx';
import { ClubLink, PlayerLink, Pos } from '../ui/football.tsx';
import { PageHead, Table } from '../ui/page.tsx';

const PER_PAGE = 40;
const WHO: readonly Option<string>[] = [{ value: '', label: 'Semua pemain' }, { value: 'penonton', label: 'Pemain penonton' }, { value: 'npc', label: 'Pemain komputer' }, { value: 'pensiun', label: 'Sudah pensiun' }];
const SORTS: readonly Option<string>[] = [
  { value: '', label: 'OVR tertinggi' }, { value: 'potential', label: 'Potensi tertinggi' }, { value: 'value', label: 'Nilai pasar tertinggi' }, { value: 'apps', label: 'Penampilan terbanyak' }, { value: 'new', label: 'Terbaru' },
  { value: 'name', label: 'Nama A sampai Z' },
];

/** Hal yang membuat pemain tidak bisa diturunkan, atau peran biasanya. */
export function condition(p: PlayerBrief): string {
  if (p.status === 'retired') return 'Pensiun';
  if (p.injury) return `Cedera, ${p.injury.matches} laga lagi`;
  if (p.suspended > 0) return `Skorsing ${p.suspended} laga`;
  return p.role;
}

export function PlayersPage({ query }: { query: URLSearchParams }): ReactNode {
  const clubs = useLive((s) => s.clubs);
  const q = query.get('cari') ?? '';
  const club = query.get('klub') ?? '';
  const who = query.get('jenis') ?? '';
  const sort = query.get('urut') ?? '';
  const page = Math.max(1, Number(query.get('hal')) || 1);
  const [text, setText] = useState(q);
  const typed = useDebounced(text.trim());
  // Dua arah: ketikan masuk ke alamat, dan alamat yang berubah dari luar kembali ke kolom isian.
  useEffect(() => {
    if (typed !== q) setQuery({ cari: typed || null, hal: null });
  }, [typed]);
  useEffect(() => {
    if (typed !== q) setText(q);
  }, [q]);

  const p = new URLSearchParams({ limit: String(PER_PAGE), page: String(page - 1), sort: sort || 'overall' });
  if (q) p.set('q', q);
  if (club) p.set('club', club);
  if (who === 'penonton' || who === 'npc') p.set('viewers', who === 'penonton' ? '1' : '0');
  if (who === 'pensiun') p.set('status', 'retired');
  const list = useApi<{ total: number; rows: PlayerBrief[] }>(`/api/players?${p.toString()}`, { keep: true });
  const filter = (key: string) => (v: string): void => setQuery({ [key]: v || null, hal: null });
  const filtered = q || club || who;

  return (
    <>
      <PageHead title="Pemain" />
      <div className="filters">
        <TextField label="Cari nama" type="search" value={text} onChange={setText} maxLength={40} />
        <SelectField label="Klub" value={club} onChange={filter('klub')} options={[{ value: '', label: 'Semua klub' }, ...[...clubs].sort((a, b) => a.name.localeCompare(b.name, 'id')).map((c) => ({ value: c.id, label: c.name }))]} />
        <SelectField label="Jenis pemain" value={who} onChange={filter('jenis')} options={WHO} />
        <SelectField label="Urutkan" value={sort} onChange={filter('urut')} options={SORTS} />
      </div>
      <Await from={list} what="daftar pemain">
        {(d) => {
          const pages = Math.max(1, Math.ceil(d.total / PER_PAGE));
          if (d.rows.length === 0) {
            if (who === 'penonton' && !q && !club) return <Empty action={<a href="#/chat">Buka chat simulator</a>}>Belum ada pemain penonton. Mereka muncul setelah ada yang mengetik !join.</Empty>;
            if (who === 'pensiun' && !q && !club) return <Empty>Belum ada pemain yang pensiun. Mereka muncul di sini setelah pergantian musim.</Empty>;
            return (
              <Empty action={<Button onClick={() => { setText(''); setQuery({ cari: null, klub: null, jenis: null, hal: null }); }}>Hapus semua filter</Button>}>
                Tidak ada pemain yang cocok.
              </Empty>
            );
          }
          return (
            <>
              <p className="count">{num(d.total)} pemain{filtered ? ' cocok dengan filter' : ''}</p>
              <Table
                name="Daftar pemain"
                head={<><th className="stick">Pemain</th><th>Posisi</th><th>Klub</th><th className="r">OVR</th><th className="r">Potensi</th><th className="r">Usia</th><th className="r">Nilai pasar</th><th className="r">Main</th><th className="r">Level</th><th className="r">Kebugaran</th><th className="r">Moral</th><th>Status</th></>}
              >
                {d.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="stick"><PlayerLink id={r.id} name={r.name} viewer={r.isViewer} /></td>
                    <td><Pos p={r.position} /></td>
                    <td><ClubLink club={r.club} /></td>
                    <td className="r strong">{r.overall}</td>
                    <td className="r">{r.potential}</td>
                    <td className="r">{Math.floor(r.age)}</td>
                    <td className="r">{formatMoney(r.marketValue)}</td>
                    <td className="r">{num(r.appearances)}</td>
                    <td className="r">{r.level}</td>
                    <td className="r">{r.fitness}%</td>
                    <td className="r">{r.morale}</td>
                    <td className="nowrap">{condition(r)}</td>
                  </tr>
                ))}
              </Table>
              <nav className="pager" aria-label="Halaman daftar pemain">
                <Button disabled={page <= 1} onClick={() => setQuery({ hal: page > 2 ? String(page - 1) : null })}>Sebelumnya</Button>
                <span>Halaman {num(page)} dari {num(pages)}</span>
                <Button disabled={page >= pages} onClick={() => setQuery({ hal: String(page + 1) })}>Berikutnya</Button>
              </nav>
            </>
          );
        }}
      </Await>
    </>
  );
}
