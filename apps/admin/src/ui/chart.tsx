import { type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { clockTime, shortTime } from '../format.ts';

export interface Sample {
  at: number;
  v: number | null;
}

const H = 148;
const PAD = { l: 46, r: 10, t: 10, b: 24 };

function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const ob = new ResizeObserver((e) => setW(Math.floor(e[0]!.contentRect.width)));
    ob.observe(ref.current!);
    return () => ob.disconnect();
  }, []);
  return [ref, w];
}

/** Batas atas sumbu yang bulat, dan tetap bulat setelah dibagi dua untuk garis tengahnya. */
function roundUp(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 4, 6, 8].find((k) => v <= k * p) ?? 10) * p;
}

/** Garis terputus di titik yang tidak punya nilai. */
function linePath(points: readonly Sample[], x: (at: number) => number, y: (v: number) => number): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (p.v === null) pen = false;
    else {
      d += `${pen ? 'L' : 'M'}${x(p.at).toFixed(1)} ${y(p.v).toFixed(1)}`;
      pen = true;
    }
  }
  return d;
}

export function LineChart({ title, note, points, show, empty = 'Belum ada data.' }: { title: string; note: string; points: readonly Sample[]; show: (v: number) => string; empty?: string }): ReactNode {
  const [ref, width] = useWidth();
  // Posisi penunjuk disimpan sebagai piksel karena data terus bergeser ke kiri.
  const [at, setAt] = useState<number | null>(null);
  const values = points.flatMap((p) => (p.v === null ? [] : [p.v]));
  const last = points.findLast((p) => p.v !== null)?.v ?? null;
  const avg = values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);
  const top = roundUp(Math.max(0, ...values));
  const t0 = points[0]?.at ?? 0;
  const t1 = points.at(-1)?.at ?? 1;
  const plot = Math.max(1, width - PAD.l - PAD.r);
  const x = (t: number): number => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * plot;
  const y = (v: number): number => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const near = at === null || points.length === 0 ? null : points.reduce((b, p) => (Math.abs(x(p.at) - at) < Math.abs(x(b.at) - at) ? p : b));

  const move = (e: PointerEvent<SVGSVGElement>): void => setAt(e.clientX - e.currentTarget.getBoundingClientRect().left);
  const key = (e: KeyboardEvent): void => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!step || points.length === 0) return;
    e.preventDefault();
    const i = near ? points.indexOf(near) : points.length;
    setAt(x(points[Math.min(points.length - 1, Math.max(0, i + step))]!.at));
  };

  const summary = last === null ? 'belum ada data' : `sekarang ${show(last)}, rata-rata ${show(avg)}, tertinggi ${show(Math.max(...values))}`;
  return (
    <figure className="chart" ref={ref}>
      <figcaption>
        <span className="chart-title">{title}</span>
        <span className="chart-now">{last === null ? '-' : show(last)}</span>
        <span className="hint">{note}</span>
      </figcaption>
      {values.length === 0 && <p className="chart-empty hint">{empty}</p>}
      {width > 0 && values.length > 0 && (
        <div className="chart-plot">
          <svg width={width} height={H} tabIndex={0} role="img" aria-label={`${title}, ${summary}`} onPointerMove={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={key}>
            {[0, top / 2, top].map((v) => (
              <g key={v}>
                <path className="grid" d={`M${PAD.l} ${y(v)}H${width - PAD.r}`} />
                <text className="tick" x={PAD.l - 8} y={y(v) + 4} textAnchor="end">{v.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</text>
              </g>
            ))}
            {points.length > 1 && (
              <>
                <text className="tick" x={PAD.l} y={H - 6}>{shortTime(t0)}</text>
                <text className="tick" x={width - PAD.r} y={H - 6} textAnchor="end">{shortTime(t1)}</text>
                <path className="line" d={linePath(points, x, y)} />
              </>
            )}
            {near && near.v !== null && (
              <>
                <path className="cross" d={`M${x(near.at)} ${PAD.t}V${H - PAD.b}`} />
                <circle className="point" cx={x(near.at)} cy={y(near.v)} r="4.5" />
              </>
            )}
          </svg>
          {near && near.v !== null && (
            <div className="tip" style={{ left: Math.min(width - 104, Math.max(0, x(near.at) - 52)) }}>
              <strong>{show(near.v)}</strong>
              <span>{clockTime(near.at)}</span>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** Garis mini tanpa sumbu; angkanya selalu tertulis di sebelahnya. */
export function Spark({ points }: { points: readonly Sample[] }): ReactNode {
  const values = points.flatMap((p) => (p.v === null ? [] : [p.v]));
  if (values.length < 2) return <svg className="spark" viewBox="0 0 120 28" aria-hidden="true" />;
  const top = Math.max(...values) * 1.08 || 1;
  const t0 = points[0]!.at;
  const span = Math.max(1, points.at(-1)!.at - t0);
  return (
    <svg className="spark" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true">
      <path className="line" d={linePath(points, (t) => ((t - t0) / span) * 120, (v) => 27 - (v / top) * 25)} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
