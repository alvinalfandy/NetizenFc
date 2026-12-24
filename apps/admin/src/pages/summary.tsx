import type { ReactNode } from 'react';
import { num } from '../format.ts';
import { useApi } from '../hooks.ts';
import { useLive } from '../live.ts';
import type { FixtureList } from '../types.ts';
import { type Sample, Spark } from '../ui/chart.tsx';
import { MatchControls } from '../ui/controls.tsx';
import { Await, Empty } from '../ui/feedback.tsx';
import { FixtureTable } from '../ui/fixtures.tsx';
import { LogList } from '../ui/log-list.tsx';
import { Facts, PageHead, Section } from '../ui/page.tsx';
import { LiveBoard } from '../ui/scoreboard.tsx';

function World(): ReactNode {
  const base = useLive((s) => s.base);
  const clients = useLive((s) => s.metrics.at(-1)?.clients ?? 0);
  const inMatch = useLive((s) => s.status?.match?.viewers);
  const waiting = useLive((s) => s.queue?.size ?? 0);
  if (!base) return null;
  return (
    <Facts
      items={[
        ['Musim', `${base.season.name}, matchday ${base.season.matchday} dari ${base.season.totalMatchdays}`],
        ['Pemain penonton', num(base.viewers)],
        ['Ikut laga ini', inMatch === undefined ? '-' : num(inMatch)],
        ['Layar siaran terhubung', num(clients)],
        ['Komentar menunggu', num(waiting)],
      ]}
    />
  );
}

function Health(): ReactNode {
  const metrics = useLive((s) => s.metrics);
  const fps = useLive((s) => s.fps);
  const last = metrics.at(-1);
  const recent = metrics.slice(-120);
  const pick = (f: (s: (typeof recent)[number]) => number): Sample[] => recent.map((s) => ({ at: s.at, v: f(s) }));
  const fpsNow = fps.at(-1)?.v ?? null;
  const cells: { name: string; value: string; unit: string; note: string; points: readonly Sample[] }[] = [
    { name: 'Waktu tick', value: last ? num(last.tickMs, 2) : '-', unit: 'ms', note: last ? `P95 ${num(last.tickP95Ms, 2)} ms, batas 33 ms` : '', points: pick((s) => s.tickMs) },
    { name: 'FPS layar siaran', value: fpsNow === null ? '-' : num(fpsNow), unit: fpsNow === null ? '' : 'fps', note: fpsNow === null ? 'Belum ada layar terhubung' : 'Layar paling lambat', points: fps.slice(-120) },
    { name: 'Memori server', value: last ? num(last.rssMb) : '-', unit: 'MB', note: last ? `Heap ${num(last.heapMb)} MB` : '', points: pick((s) => s.rssMb) },
    { name: 'Jeda event loop', value: last ? num(last.loopP99Ms, 1) : '-', unit: 'ms', note: 'Sekitar 10 ms itu normal', points: pick((s) => s.loopP99Ms) },
  ];
  return (
    <Section title="Kesehatan server" side={<a href="#/sistem">Lihat grafik lengkap</a>}>
      <dl className="health">
        {cells.map((c) => (
          <div key={c.name}>
            <dt>{c.name}</dt>
            <dd><b>{c.value}</b> {c.unit}</dd>
            <dd className="hint">{c.note}</dd>
            <dd className="health-spark"><Spark points={c.points} /></dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function NextFixtures(): ReactNode {
  const season = useLive((s) => s.base?.season);
  const league = useLive((s) => s.status?.match?.kind === 'league');
  // Matchday yang sedang tayang sudah hampir selesai di belakang layar, jadi tampilkan sesudahnya.
  const md = season ? season.matchday + (league ? 1 : 0) : 0;
  const last = season !== undefined && md > season.totalMatchdays;
  const list = useApi<FixtureList>(season && !last ? `/api/fixtures?matchday=${md}` : null);
  return (
    <Section title={last ? 'Laga berikutnya' : `Laga berikutnya, matchday ${md || ''}`} side={<a href="#/liga">Lihat jadwal liga</a>}>
      {last
        ? <Empty>Ini matchday terakhir. Jadwal baru muncul setelah musim ditutup.</Empty>
        : <Await from={list} what="jadwal">{(d) => <FixtureTable rows={d.rows.filter((f) => !f.result)} />}</Await>}
    </Section>
  );
}

function RecentLog(): ReactNode {
  const logs = useLive((s) => s.logs);
  return (
    <Section title="Catatan terbaru" side={<a href="#/sistem?tab=log">Buka semua log</a>}>
      {logs.length ? <LogList compact entries={logs.slice(-10).reverse()} /> : <Empty>Belum ada catatan sejak server dinyalakan.</Empty>}
    </Section>
  );
}

export function SummaryPage(): ReactNode {
  return (
    <>
      <PageHead title="Ringkasan" />
      <LiveBoard><MatchControls /></LiveBoard>
      <World />
      <Health />
      <div className="split">
        <NextFixtures />
        <RecentLog />
      </div>
    </>
  );
}
