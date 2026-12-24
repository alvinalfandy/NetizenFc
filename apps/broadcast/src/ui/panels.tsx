import { type ReactNode, useEffect, useState } from 'react';
import { type BroadcastState, type MatchInfo, type PanelKind, POSITION_LABELS, type TeamMatchStats } from '@nfc/shared';
import { useUi } from '../store.ts';
import { Crest, Fit, Form, Name, num, vars } from './parts.tsx';

type StatKey = 'poss' | 'shots' | 'xg' | 'pass' | 'tackle' | 'saves' | 'corners' | 'fouls' | 'inter' | 'offside' | 'cards' | 'dist' | 'blocked';

const STAT: Record<StatKey, { label: string; get: (s: TeamMatchStats) => number; show?: (s: TeamMatchStats) => string }> = {
  poss: { label: 'Penguasaan bola', get: (s) => s.possession, show: (s) => `${Math.round(s.possession)}%` },
  shots: { label: 'Tembakan (tepat sasaran)', get: (s) => s.shots, show: (s) => `${s.shots} (${s.shotsOnTarget})` },
  xg: { label: 'Expected goals', get: (s) => s.xg, show: (s) => num(s.xg, 2) },
  pass: { label: 'Umpan sukses', get: (s) => s.passesCompleted, show: (s) => `${s.passesCompleted} (${s.passes ? Math.round((s.passesCompleted / s.passes) * 100) : 0}%)` },
  tackle: { label: 'Tekel', get: (s) => s.tackles },
  saves: { label: 'Penyelamatan', get: (s) => s.saves },
  corners: { label: 'Sepak pojok', get: (s) => s.corners },
  fouls: { label: 'Pelanggaran', get: (s) => s.fouls },
  inter: { label: 'Intersep', get: (s) => s.interceptions },
  offside: { label: 'Offside', get: (s) => s.offsides },
  cards: { label: 'Kartu', get: (s) => s.yellow + s.red, show: (s) => (s.red ? `${s.yellow} + ${s.red} merah` : String(s.yellow)) },
  dist: { label: 'Jarak tempuh', get: (s) => s.distance, show: (s) => `${num(s.distance, 1)} km` },
  blocked: { label: 'Tembakan diblok', get: (s) => s.shotsBlocked },
};

export function StatRows({ stats, m, keys }: { stats: readonly [TeamMatchStats, TeamMatchStats]; m: MatchInfo; keys: readonly StatKey[] }): ReactNode {
  return (
    <div className="stats" style={vars({ '--h': m.home.colors.primary, '--a': m.away.colors.primary })}>
      {keys.map((k) => {
        const d = STAT[k];
        const h = d.get(stats[0]);
        const a = d.get(stats[1]);
        const t = h + a;
        const p = t > 0 ? h / t : 0.5;
        return (
          <div className="stat" key={k}>
            <b className={h > a ? 'lead' : ''}>{d.show ? d.show(stats[0]) : num(h)}</b>
            <span>{d.label}</span>
            <b className={a > h ? 'lead' : ''}>{d.show ? d.show(stats[1]) : num(a)}</b>
            <div className="bar"><i style={{ transform: `scaleX(${p})` }} /><u style={{ transform: `scaleX(${1 - p})` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

const STAT_SETS: readonly (readonly StatKey[])[] = [['poss', 'shots', 'xg'], ['pass', 'tackle', 'inter'], ['saves', 'corners', 'fouls']];

export function TableRows({ s, limit, focus }: { s: BroadcastState; limit: number; focus: readonly string[] }): ReactNode {
  const t = s.table;
  // Jendela tabel: puncak klasemen, digeser bila tim yang bermain berada di bawah.
  const idx = focus.map((f) => t.findIndex((r) => r.clubId === f)).filter((i) => i >= 0);
  const best = idx.length ? Math.min(...idx) : 0;
  const from = Math.max(0, Math.min(t.length - limit, best < limit - 1 ? 0 : best - Math.floor(limit / 2)));
  return (
    <div className="tbl">
      <div className="tr th"><span /><span /><span>Klub</span><span>Main</span><span>SG</span><span>Poin</span></div>
      {t.slice(from, from + limit).map((r) => (
        <div className={`tr ${focus.includes(r.clubId) ? 'on' : ''}`} key={r.clubId}>
          <span className="rk">{r.rank}<i data-d={r.rank < r.prev ? 'up' : r.rank > r.prev ? 'down' : 'same'} /></span>
          <Crest id={r.clubId} size={38} />
          <span className="nm">{r.name}</span>
          <span>{r.played}</span>
          <span>{r.gd > 0 ? `+${r.gd}` : r.gd}</span>
          <b>{r.points}</b>
        </div>
      ))}
    </div>
  );
}

function HowTo(): ReactNode {
  const viewers = useUi((u) => u.s?.queue.viewers ?? 0);
  return (
    <div className="howto">
      <div className="howto-b">
        <span className="bubble big">!join ST</span>
        <p>Komentar ini membuat pemainmu. Ganti ST dengan GK, CB, CM, atau LW.</p>
      </div>
      <ul>
        <li><span className="bubble">!profil</span> lihat kartu pemainmu</li>
        <li><span className="bubble">!latihan shooting</span> naikkan atribut</li>
        <li><span className="bubble">!klasemen</span> posisi klubmu</li>
      </ul>
      {viewers > 0 && <span className="howto-n"><b>{num(viewers)}</b> netizen sudah punya pemain</span>}
    </div>
  );
}

function Scorers({ s }: { s: BroadcastState }): ReactNode {
  const l = s.scorers.slice(0, 5);
  return (
    <ol className="scorers">
      {l.map((p, i) => (
        <li key={p.playerId}>
          <span className="rk">{i + 1}</span>
          <Crest id={p.clubId} size={44} />
          <Name viewer={p.isViewer}>{p.name}</Name>
          <b>{p.value}</b>
        </li>
      ))}
    </ol>
  );
}

function Featured({ s }: { s: BroadcastState }): ReactNode {
  const f = s.featured!;
  return (
    <div className="feat">
      <div className="feat-ovr"><b>{f.overall}</b><span>{f.position}</span></div>
      <div className="feat-id">
        <Fit className="feat-name">{f.name}</Fit>
        <span>{POSITION_LABELS[f.position]}, {f.clubName}</span>
      </div>
      <dl>{f.stats.map((x) => <div key={x.label}><dd>{x.value}</dd><dt>{x.label}</dt></div>)}</dl>
    </div>
  );
}

export function OthersGrid({ list }: { list: BroadcastState['others'] }): ReactNode {
  return (
    <div className="others">
      {list.slice(0, 9).map((o) => (
        <div key={o.homeId} className="om">
          <Crest id={o.homeId} size={40} />
          <span>{o.home}</span>
          <b>{o.score[0]}</b>
          <b>{o.score[1]}</b>
          <span>{o.away}</span>
          <Crest id={o.awayId} size={40} />
        </div>
      ))}
    </div>
  );
}

function Next({ s }: { s: BroadcastState }): ReactNode {
  return (
    <div className="nexts">
      {s.next.slice(0, 3).map((n) => (
        <div key={n.homeId} className="nx"><span>{n.home}</span><Crest id={n.homeId} size={48} /><i>lawan</i><Crest id={n.awayId} size={48} /><span>{n.away}</span></div>
      ))}
    </div>
  );
}

const TITLES: Record<PanelKind, string> = { stats: 'Statistik', table: 'Klasemen', scorers: 'Top skor', featured: 'Sorotan', howto: 'Cara main', others: 'Laga lain', next: 'Berikutnya' };
const ORDER: readonly PanelKind[] = ['howto', 'stats', 'featured', 'table', 'stats', 'howto', 'scorers', 'others', 'stats', 'featured', 'next'];

function usable(k: PanelKind, s: BroadcastState): boolean {
  switch (k) {
    case 'stats': return s.live !== null && s.live.stats[0].passes + s.live.stats[1].passes > 12;
    case 'table': return s.match?.kind === 'league' && s.table.length > 0;
    case 'scorers': return s.scorers.length >= 3;
    case 'featured': return s.featured !== null;
    case 'others': return s.others.length > 0 && s.match?.kind === 'league';
    case 'next': return s.next.length > 0;
    default: return true;
  }
}

const TURN_MS = 9000;

/** Panel bawah yang bergantian. Server bisa meminta panel tertentu, misalnya saat ada !klasemen. */
export function RotatingPanel(): ReactNode {
  const s = useUi((u) => u.s);
  const forced = useUi((u) => u.forced);
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => v + 1), TURN_MS);
    return () => clearInterval(t);
  }, []);
  if (!s) return null;
  let kind: PanelKind = 'howto';
  let turn = i;
  if (forced && usable(forced.kind, s)) kind = forced.kind;
  else {
    for (let k = 0; k < ORDER.length; k++) {
      if (usable(ORDER[(i + k) % ORDER.length]!, s)) {
        kind = ORDER[(i + k) % ORDER.length]!;
        turn = i + k;
        break;
      }
    }
  }
  const set = STAT_SETS[Math.floor(turn / 3) % STAT_SETS.length]!;
  const focus = s.match ? [s.match.home.clubId, s.match.away.clubId] : [];
  return (
    <section className="panel" key={forced ? `f${forced.key}` : `${kind}${turn}`} data-k={kind}>
      <h2>{kind === 'featured' && s.featured ? s.featured.line : kind === 'others' ? `Matchday ${s.season.matchday}, laga lain` : TITLES[kind]}</h2>
      <div className="panel-b">
        {kind === 'stats' && <StatRows stats={s.live!.stats} m={s.match!} keys={set} />}
        {kind === 'table' && <TableRows s={s} limit={4} focus={focus} />}
        {kind === 'scorers' && <Scorers s={s} />}
        {kind === 'featured' && <Featured s={s} />}
        {kind === 'howto' && <HowTo />}
        {kind === 'others' && <OthersGrid list={s.others} />}
        {kind === 'next' && <Next s={s} />}
      </div>
    </section>
  );
}

const TICK_MS = 5200;

export function Ticker(): ReactNode {
  const items = useUi((u) => u.s?.ticker ?? null);
  const queue = useUi((u) => u.s?.queue ?? null);
  const [i, setI] = useState(0);
  const newest = items?.[0]?.id;
  // Berita baru langsung naik ke depan.
  useEffect(() => setI(0), [newest]);
  useEffect(() => {
    const t = setInterval(() => setI((v) => v + 1), TICK_MS);
    return () => clearInterval(t);
  }, []);
  const list = items && items.length > 0 ? items.slice(0, 8) : [];
  const it = list.length > 0 ? list[i % list.length]! : null;
  const idle = queue && queue.waitingDebut > 0 ? `${num(queue.waitingDebut)} pemain baru menunggu debut` : 'Setiap komentar bisa menjadi pemain';
  return (
    <div className="ticker">
      <span className="cta">Ketik <b>!join</b> untuk main</span>
      <span className="tk" key={it?.id ?? 'idle'} data-k={it?.kind ?? 'info'}><Fit min={0.72}>{it?.text ?? idle}</Fit></span>
    </div>
  );
}
void Form;
