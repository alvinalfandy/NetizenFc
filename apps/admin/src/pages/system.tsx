import { type ReactNode, useEffect, useState } from 'react';
import { type CareerConfig, DEFAULT_CAREER, type GraphicsQuality } from '@nfc/shared';
import { post } from '../api.ts';
import { bytes, clockTime, dateTime, duration, num } from '../format.ts';
import { useActiveInView, useApi, useRun } from '../hooks.ts';
import { LEVEL_LABELS, QUALITY_LABELS } from '../labels.ts';
import { markResetting, mergeLogs, mergeMetrics, useLive } from '../live.ts';
import type { BackupItem, LogEntry, LogLevel, MetricsSummary, MetricSample, SettingsPage } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { LineChart, type Sample } from '../ui/chart.tsx';
import { Dialog } from '../ui/dialog.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { NumberField, type Option, Segmented, TextField } from '../ui/fields.tsx';
import { LogList } from '../ui/log-list.tsx';
import { Facts, PageHead, Section, Table } from '../ui/page.tsx';

// --- Kinerja --------------------------------------------------------------------------------------------

const ms = (v: number): string => `${num(v, 2)} ms`;
const mb = (v: number): string => `${num(v)} MB`;
const fpsText = (v: number): string => `${num(v)} fps`;

function Charts(): ReactNode {
  const metrics = useLive((s) => s.metrics);
  const fps = useLive((s) => s.fps);
  const [table, setTable] = useState(false);
  const pick = (f: (s: MetricSample) => number): Sample[] => metrics.map((s) => ({ at: s.at, v: f(s) }));
  // Tabel cukup satu baris tiap 10 detik; grafik memuat semuanya.
  const rows = metrics.filter((_, i) => (metrics.length - 1 - i) % 10 === 0).reverse();
  const fpsAt = new Map(fps.map((p) => [p.at, p.v]));
  return (
    <Section title="Grafik server" side={<Button onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Tampilkan grafik' : 'Tampilkan tabel'}</Button>}>
      {table ? (
        <Table name="Riwayat kinerja" head={<><th>Waktu</th><th className="r">Waktu tick</th><th className="r">Memori</th><th className="r">Jeda event loop</th><th className="r">FPS siaran</th></>}>
          {rows.map((s) => {
            const f = fpsAt.get(s.at);
            return <tr key={s.at}><td>{clockTime(s.at)}</td><td className="r">{ms(s.tickMs)}</td><td className="r">{mb(s.rssMb)}</td><td className="r">{ms(s.loopP99Ms)}</td><td className="r">{f === null || f === undefined ? '-' : num(f)}</td></tr>;
          })}
        </Table>
      ) : (
        <div className="charts">
          <LineChart title="Waktu tick simulasi" note="Rata-rata untuk satu langkah laga. Batas amannya 33 ms." points={pick((s) => s.tickMs)} show={ms} />
          <LineChart title="FPS layar siaran" note="Layar paling lambat, dicatat sejak dashboard dibuka." points={fps} show={fpsText} empty="Grafik mulai terisi setelah ada layar siaran yang terhubung." />
          <LineChart title="Memori proses server" note="Seluruh memori yang dipakai proses, termasuk pekerja simulasi." points={pick((s) => s.rssMb)} show={mb} />
          <LineChart title="Jeda event loop" note="Persentil 99. Sekitar 10 ms berarti server tidak tersendat." points={pick((s) => s.loopP99Ms)} show={ms} />
        </div>
      )}
    </Section>
  );
}

const COUNT_LABELS: Record<string, string> = {
  users: 'Akun penonton', players: 'Pemain', matches: 'Laga', match_events: 'Kejadian laga', player_match_stats: 'Statistik pemain per laga', transfers: 'Transfer', awards: 'Penghargaan', fixtures: 'Jadwal', seasons: 'Musim',
};

function Machine(): ReactNode {
  const from = useApi<MetricsSummary>('/api/metrics', { every: 5000 });
  const cpu = useLive((s) => s.metrics.at(-1));
  const history = from.data?.history;
  useEffect(() => {
    if (history) mergeMetrics(history);
  }, [history]);
  return (
    <Await from={from} what="data server">
      {(d) => (
        <>
          <div className="split split-even">
            <Section title="Server">
              <Facts
                className="facts-grid"
                items={[
                  ['Menyala selama', duration(d.uptimeSec)], ['CPU proses', cpu ? `${num(cpu.procCpu)}% dari satu inti` : '-'], ['CPU komputer', cpu ? `${num(cpu.sysCpu)}%` : '-'],
                  ['Memori bebas', `${num(d.freeMemMb / 1024, 1)} dari ${num(d.totalMemMb / 1024, 1)} GB`], ['Prosesor', `${d.cpuModel}, ${d.cores} inti`], ['Sistem', `${d.platform}, Node ${d.node}`],
                ]}
              />
            </Section>
            <Section title="Pekerja simulasi" lead="Thread terpisah untuk laga yang tidak ditayangkan.">
              <Facts
                className="facts-grid"
                items={[['Pekerja', num(d.pool.workers)], ['Sedang bekerja', num(d.pool.busy)], ['Laga menunggu', num(d.pool.queued)], ['Laga selesai', num(d.pool.done)], ['Rata-rata per laga', d.pool.done ? `${num(d.pool.avgMs)} ms` : '-']]}
              />
            </Section>
          </div>
          <Section title="Isi database" lead={`Ukuran berkas ${num(d.dbMb, 1)} MB.`}>
            <Facts className="facts-grid" items={Object.entries(d.counts).map(([k, v]) => [COUNT_LABELS[k] ?? k, num(v)])} />
          </Section>
        </>
      )}
    </Await>
  );
}

function Screens(): ReactNode {
  const perf = useLive((s) => s.perf);
  return (
    <Section title="Layar siaran terhubung" side={<a href="/broadcast/bench.html" target="_blank" rel="noreferrer">Uji performa grafis</a>}>
      {perf.length === 0
        ? <Empty action={<a href="/broadcast/" target="_blank" rel="noreferrer">Buka layar siaran</a>}>Belum ada layar yang mengirim data FPS. Buka layar siaran di browser atau OBS.</Empty>
        : (
          <Table name="Layar siaran" head={<><th className="r">FPS</th><th className="r">Waktu gambar</th><th className="r">P95</th><th>Kualitas</th><th className="r">Ukuran</th><th className="r">Memori</th><th>Mesin gambar</th></>}>
            {perf.map((p, i) => (
              <tr key={i}>
                <td className="r strong">{num(p.fps)}</td>
                <td className="r">{num(p.frameMs, 1)} ms</td>
                <td className="r">{num(p.p95Ms, 1)} ms</td>
                <td>{QUALITY_LABELS[p.quality as GraphicsQuality] ?? p.quality}</td>
                <td className="r">{Math.round(p.width)} x {Math.round(p.height)}</td>
                <td className="r">{p.heapMb === null ? '-' : mb(p.heapMb)}</td>
                <td>{p.renderer}</td>
              </tr>
            ))}
          </Table>
        )}
    </Section>
  );
}

// --- Log ------------------------------------------------------------------------------------------------

type LevelFilter = 'all' | LogLevel;
const LEVELS: readonly Option<LevelFilter>[] = [{ value: 'all', label: 'Semua' }, ...(['info', 'warn', 'error'] as const).map((l) => ({ value: l, label: LEVEL_LABELS[l] }))];

function Logs(): ReactNode {
  const logs = useLive((s) => s.logs);
  const [level, setLevel] = useState<LevelFilter>('all');
  const [text, setText] = useState('');
  const full = useApi<LogEntry[]>('/api/logs?n=500');
  useEffect(() => {
    if (full.data) mergeLogs(full.data);
  }, [full.data]);
  const needle = text.trim().toLowerCase();
  const rows = logs.filter((e) => (level === 'all' || e.level === level) && (!needle || `${e.scope} ${e.msg}`.toLowerCase().includes(needle))).reverse();
  return (
    <Section title="Log server" lead="500 catatan terakhir, terbaru di atas. Riwayat lebih lama ada di folder logs.">
      <div className="filters">
        <Segmented label="Tingkat" value={level} options={LEVELS} onChange={setLevel} />
        <TextField label="Cari di log" type="search" value={text} onChange={setText} />
      </div>
      {rows.length ? <LogList entries={rows} /> : <Empty>{logs.length ? 'Tidak ada catatan yang cocok dengan filter ini.' : 'Belum ada catatan.'}</Empty>}
    </Section>
  );
}

// --- Cadangan dan reset ---------------------------------------------------------------------------------

const PHRASE = 'HAPUS SEMUA DATA';

async function makeBackup(): Promise<string> {
  const r = await post<{ file: string; bytes: number }>('/api/backup');
  return `Cadangan dibuat: ${r.file.split(/[\\/]/).at(-1)} (${bytes(r.bytes)})`;
}

function Backups(): ReactNode {
  const from = useApi<BackupItem[]>('/api/backups');
  const [busy, run] = useRun();
  const create = async (): Promise<void> => {
    if (await run('backup', makeBackup, 'Gagal membuat cadangan')) from.reload();
  };
  return (
    <Section
      title="Cadangan database" side={<Button tone="primary" busy={busy !== null} onClick={() => void create()}>Buat cadangan sekarang</Button>}
      lead="Laga tetap berjalan selama cadangan dibuat. Server juga membuatnya sendiri secara berkala dan menyimpan 10 berkas terbaru di data/backups."
    >
      <Await from={from} what="daftar cadangan">
        {(list) => list.length === 0 ? <Empty>Belum ada cadangan. Buat satu sebelum menjalankan simulasi besar.</Empty> : (
          <Table name="Cadangan" head={<><th>Dibuat</th><th className="r">Ukuran</th><th>Nama berkas</th></>}>
            {list.map((b) => <tr key={b.name}><td className="nowrap">{dateTime(b.at)}</td><td className="r">{bytes(b.bytes)}</td><td>{b.name}</td></tr>)}
          </Table>
        )}
      </Await>
      <p className="hint">Untuk memulihkan: hentikan server, hapus netizenfc.db-wal dan netizenfc.db-shm di folder data bila ada, salin berkas cadangan menjadi netizenfc.db, lalu nyalakan server.</p>
    </Section>
  );
}

function ResetDialog({ onClose }: { onClose: () => void }): ReactNode {
  const [phrase, setPhrase] = useState('');
  const [busy, run] = useRun();
  const viewers = useLive((s) => s.base?.viewers ?? 0);
  const ready = phrase === PHRASE;
  const reset = (): void => {
    void run('reset', async () => {
      // Tandai lebih dulu: server menutup database sebelum prosesnya berhenti.
      markResetting();
      await post('/api/reset', { confirm: phrase });
      onClose();
      return 'Database direset. Server sedang dimulai ulang';
    }, 'Gagal mereset database');
  };
  return (
    <Dialog title="Reset database?" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) reset();
        }}
      >
        <div className="dialog-text">
          <p>Yang hilang: {viewers > 0 && `${num(viewers)} pemain penonton beserta karier dan trofinya, `}semua musim, hasil laga, klasemen, transfer, penghargaan, dan pengaturan siaran.</p>
          <p>Setelah itu server mulai ulang dengan dunia baru dari Musim 1. Halaman ini tersambung lagi dengan sendirinya.</p>
          <p>Server menyimpan satu cadangan otomatis sebelum menghapus. Tetap lebih aman membuat cadangan sendiri dan menyalinnya ke tempat lain.</p>
        </div>
        <TextField label={`Ketik ${PHRASE} untuk melanjutkan`} value={phrase} onChange={setPhrase} hint="Harus sama persis, huruf besar semua." />
        <div className="actions">
          <Button type="submit" tone="danger" disabled={!ready} busy={busy === 'reset'}>Hapus semua dan mulai ulang</Button>
          <Button onClick={onClose}>Batal</Button>
          <Button busy={busy === 'backup'} onClick={() => void run('backup', makeBackup, 'Gagal membuat cadangan')}>Buat cadangan dulu</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Reset(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Section title="Reset database" className="danger" lead="Menghapus seluruh dunia permainan dan memulai lagi dari awal. Tidak pernah dijalankan otomatis dan tidak bisa dibatalkan.">
      <div className="actions"><Button tone="danger" onClick={() => setOpen(true)}>Reset database</Button></div>
      {open && <ResetDialog onClose={() => setOpen(false)} />}
    </Section>
  );
}

// --- Keseimbangan karier --------------------------------------------------------------------------------

const CAREER: readonly { key: keyof CareerConfig; label: string; min: number; max: number; step: number; hint: string }[] = [
  { key: 'yearsPerSeason', label: 'Usia bertambah tiap musim', min: 0.02, max: 2, step: 0.01, hint: 'Dalam tahun. 0,25 berarti pemain bertambah satu tahun setiap empat musim.' },
  { key: 'growth', label: 'Laju perkembangan', min: 0.1, max: 5, step: 0.1, hint: 'Pengali kenaikan atribut dari laga dan latihan. 1 berarti normal.' },
  { key: 'decline', label: 'Laju penurunan', min: 0, max: 5, step: 0.1, hint: 'Pengali penurunan atribut di usia tua. 0 berarti tidak pernah menurun.' },
  { key: 'retireAge', label: 'Usia pensiun paling muda', min: 30, max: 45, step: 1, hint: 'Pemain di bawah usia ini tidak akan pensiun.' },
  { key: 'minAppearancesBeforeRetire', label: 'Laga minimum sebelum pensiun', min: 0, max: 5000, step: 10, hint: 'Khusus pemain penonton, supaya kariernya tidak habis terlalu cepat.' },
];

function Career(): ReactNode {
  const from = useApi<SettingsPage>('/api/settings');
  const [edit, setEdit] = useState<Partial<CareerConfig>>({});
  const [busy, run] = useRun();
  const saved = from.data?.career;
  const save = (key: string, value: CareerConfig, done: string): void => {
    void run(key, async () => {
      await post('/api/career-config', { ...value });
      from.reload();
      setEdit({});
      return done;
    }, 'Gagal menyimpan keseimbangan karier');
  };
  return (
    <Section title="Keseimbangan karier" lead="Mengatur seberapa cepat pemain berkembang, menua, dan pensiun. Berlaku mulai laga dan akhir musim berikutnya.">
      <Await from={from} what="pengaturan karier">
        {() => {
          const draft = { ...saved!, ...edit };
          const dirty = CAREER.some((c) => draft[c.key] !== saved![c.key]);
          return (
            <form
              className="career"
              onSubmit={(e) => {
                e.preventDefault();
                save('save', draft, 'Keseimbangan karier disimpan');
              }}
            >
              {CAREER.map((c) => <NumberField key={c.key} label={c.label} hint={c.hint} min={c.min} max={c.max} step={c.step} value={draft[c.key]} onChange={(v) => setEdit({ ...edit, [c.key]: v })} />)}
              <div className="actions">
                <Button type="submit" tone={dirty ? 'primary' : 'plain'} disabled={!dirty} busy={busy === 'save'}>Simpan keseimbangan</Button>
                {dirty && <Button onClick={() => setEdit({})}>Batalkan perubahan</Button>}
                <Button tone="quiet" busy={busy === 'reset'} onClick={() => save('reset', DEFAULT_CAREER, 'Keseimbangan karier kembali ke bawaan')}>Kembalikan ke bawaan</Button>
              </div>
            </form>
          );
        }}
      </Await>
    </Section>
  );
}

// --- Halaman --------------------------------------------------------------------------------------------

const TABS = [['', 'Kinerja'], ['log', 'Log'], ['cadangan', 'Cadangan dan reset'], ['karier', 'Keseimbangan karier']] as const;

export function SystemPage({ query }: { query: URLSearchParams }): ReactNode {
  const tab = query.get('tab') ?? '';
  const tabs = useActiveInView(tab);
  return (
    <>
      <PageHead title="Sistem" />
      <nav ref={tabs} className="tabs" aria-label="Bagian halaman Sistem">
        {TABS.map(([key, label]) => <a key={key} href={`#/sistem${key ? `?tab=${key}` : ''}`} aria-current={key === tab ? 'page' : undefined}>{label}</a>)}
      </nav>
      {tab === 'log' ? <Logs /> : tab === 'cadangan' ? <><Backups /><Reset /></> : tab === 'karier' ? <Career /> : <><Charts /><Screens /><Machine /></>}
    </>
  );
}

