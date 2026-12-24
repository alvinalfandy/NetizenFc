/**
 * Uji performa grafis di komputer ini. Setiap mode menjalankan laga yang sama persis (seed tetap)
 * di dalam sandbox renderer, lalu hasilnya disimpan ke server.
 */
import '@fontsource-variable/big-shoulders/index.css';
import '@fontsource-variable/sofia-sans-semi-condensed/index.css';
import './bench.css';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { detectGpu, PRESETS, type QualityLevel } from './render/quality.ts';

interface Row {
  quality: QualityLevel;
  size: [number, number];
  fps: number;
  frameP50: number;
  frameP95: number;
  jsP50: number;
  costMs: number;
  heapMb: number | null;
  drawCalls: number;
  triangles: number;
  renderer: string;
}

const SIZES: readonly [number, number][] = [[720, 1280], [1080, 1920]];
const LEVELS: readonly QualityLevel[] = ['high', 'medium', 'low', 'canvas'];
const JOBS = SIZES.flatMap((size) => LEVELS.map((quality) => ({ quality, size })));
const id = (v: number, d = 1): string => v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d });

function Bench(): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [now, setNow] = useState(-1);
  const [saved, setSaved] = useState('');
  const gpu = useState(detectGpu)[0];
  const ran = useRef(false);

  const run = async (): Promise<void> => {
    if (now >= 0) return;
    setRows([]);
    setSaved('');
    const out: Row[] = [];
    for (const [i, j] of JOBS.entries()) {
      setNow(i);
      const f = document.createElement('iframe');
      f.title = 'Sandbox renderer';
      f.width = String(j.size[0]);
      f.height = String(j.size[1]);
      const box = host.current!;
      f.style.transform = `scale(${box.clientWidth / j.size[0]})`;
      f.src = `sandbox.html?seed=bench&t=30&q=${j.quality}&w=${j.size[0]}&h=${j.size[1]}`;
      box.replaceChildren(f);
      await new Promise((r) => f.addEventListener('load', r, { once: true }));
      const t0 = performance.now();
      while (f.contentDocument?.title !== 'siap' && performance.now() - t0 < 30_000) await new Promise((r) => setTimeout(r, 100));
      const api = (f.contentWindow as unknown as { nfc?: { bench: (s: number) => Promise<Row> } }).nfc;
      if (!api) continue;
      await api.bench(1.5);
      const r = await api.bench(5);
      out.push({ ...r, quality: j.quality });
      setRows([...out]);
    }
    host.current?.replaceChildren();
    setNow(-1);
    try {
      const res = await fetch('/api/benchmark', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ gpu: gpu.name, browser: navigator.userAgent, cores: navigator.hardwareConcurrency, screen: `${screen.width}x${screen.height}@${devicePixelRatio}`, rows: out }),
      });
      setSaved(res.ok ? 'Hasil disimpan di folder data/benchmarks.' : 'Hasil tidak tersimpan, server menolak.');
    } catch {
      setSaved('Hasil tidak tersimpan, server tidak terhubung.');
    }
    document.title = 'Selesai, uji performa grafis';
  };
  useEffect(() => {
    // ?auto=1 dipakai skrip agar uji berjalan tanpa klik.
    if (!ran.current && new URLSearchParams(location.search).has('auto')) {
      ran.current = true;
      void run();
    }
  });

  return (
    <main>
      <section>
        <img src="/assets/ui/logo-full.svg" alt="NETIZEN FC" />
        <h1>Uji performa grafis</h1>
        <p>Delapan uji, sekitar satu menit. Biarkan tab ini terbuka di depan selama berjalan.</p>
        <dl>
          <dt>Penggambar</dt><dd>{gpu.name}</dd>
          <dt>Jenis</dt><dd>{gpu.software ? 'CPU, tanpa GPU' : 'GPU'}</dd>
          <dt>Inti CPU terlihat</dt><dd>{navigator.hardwareConcurrency}</dd>
        </dl>
        <button type="button" onClick={() => void run()} disabled={now >= 0}>{now >= 0 ? `Menguji ${now + 1} dari ${JOBS.length}` : rows.length ? 'Uji lagi' : 'Mulai uji'}</button>
        {saved && <p className="saved" role="status">{saved}</p>}
      </section>
      <div className="view" ref={host} aria-hidden="true" />
      {rows.length > 0 && (
        <table>
          <caption>FPS dibatasi laju monitor (mode Rendah dan Canvas di siaran dikunci 30 FPS). Biaya gambar adalah waktu murni per gambar tanpa batas itu.</caption>
          <thead><tr><th>Ukuran</th><th>Mode</th><th>FPS</th><th>Frame p50</th><th>Frame p95</th><th>Biaya gambar</th><th>Skrip</th><th>Draw call</th><th>Segitiga</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.quality}${r.size[0]}`}>
                <td>{r.size[0]} x {r.size[1]}</td><td>{PRESETS[r.quality].label}</td><td><b>{id(r.fps)}</b></td><td>{id(r.frameP50)} ms</td><td>{id(r.frameP95)} ms</td><td>{id(r.costMs, 2)} ms</td><td>{id(r.jsP50, 2)} ms</td><td>{r.drawCalls || '-'}</td><td>{r.triangles ? r.triangles.toLocaleString('id-ID') : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Bench />);
