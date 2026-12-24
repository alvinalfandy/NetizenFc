import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { type BroadcastState, FORMATIONS, type LiveInfo, type MatchInfo, type PitchPlayer, POSITION_LABELS, type Side, STYLE_LABELS, type TeamInfo } from '@nfc/shared';
import { useUi } from '../store.ts';
import { OthersGrid, StatRows, TableRows } from './panels.tsx';
import { Crest, Fit, Form, inkOn, Name, num, Shirt, splitName, vars } from './parts.tsx';
import { goalLines } from './scoreboard.tsx';

/** Waktu berjalan sejak adegan dimulai, dibulatkan ke `step` milidetik agar tidak menggambar ulang tiap frame. */
export function useElapsed(startedAt: number, step = 250): number {
  const skew = useUi((u) => u.skew);
  const calc = (): number => Math.max(0, Math.floor((Date.now() + skew - startedAt) / step) * step);
  const [t, setT] = useState(calc);
  useEffect(() => {
    setT(calc());
    const id = setInterval(() => setT(calc()), step);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startedAt, skew, step]);
  return t;
}

function Head({ m, title }: { m: MatchInfo; title?: string }): ReactNode {
  return (
    <div className="head">
      <img src="/assets/ui/logo-full.svg" alt="NETIZEN FC" />
      <span><b>{title ?? m.competition}</b>{title ? m.competition : m.round}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pratinjau
// ---------------------------------------------------------------------------

/** Baris penutup adegan. Mengalah saat kartu pemain atau berita memakai tempatnya. */
function Foot({ children }: { children: ReactNode }): ReactNode {
  const busy = useUi((u) => u.stage !== null || u.card !== null);
  return <div className={busy ? 'pv-foot off' : 'pv-foot'}>{children}</div>;
}

function PreviewTeam({ t, side }: { t: TeamInfo; side: Side }): ReactNode {
  const [city, nick] = splitName(t.name);
  const viewers = [...t.starters, ...t.bench].filter((p) => p.isViewer);
  return (
    <div className={`pv-team ${side === 0 ? 'home' : 'away'}`} style={vars({ '--c': t.colors.primary, '--ink': inkOn(t.colors.primary) })}>
      <div className="pv-crest"><Crest id={t.clubId} size={250} /></div>
      <div className="pv-id">
        <span className="pv-city">{city}</span>
        <Fit className="pv-nick" align={side === 0 ? 'left' : 'right'}>{nick}</Fit>
        <div className="pv-meta">
          {t.rank !== null ? <span><b>{t.rank}</b>peringkat</span> : null}
          {t.points !== null ? <span><b>{t.points}</b>poin</span> : null}
          <span><b>{t.strength}</b>kekuatan</span>
        </div>
        {t.form.length > 0 && <Form marks={t.form} size={42} />}
        {viewers.length > 0 && <span className="pv-v"><b>{viewers.length}</b> pemain netizen: {viewers.slice(0, 2).map((v) => v.name).join(', ')}{viewers.length > 2 ? ` dan ${viewers.length - 2} lagi` : ''}</span>}
      </div>
    </div>
  );
}

function Preview({ m, s }: { m: MatchInfo; s: BroadcastState }): ReactNode {
  const t = useElapsed(s.scene.startedAt, 1000);
  const left = Math.max(0, Math.ceil((s.scene.duration + 15_000 - t) / 1000));
  return (
    <div className="scene preview">
      <Head m={m} />
      <PreviewTeam t={m.home} side={0} />
      <div className="pv-mid">
        <span>{m.tags[0] ?? m.round}</span>
        <b>vs</b>
        <span>{m.stadium}</span>
      </div>
      <PreviewTeam t={m.away} side={1} />
      <Foot><span>Kick-off dalam <b>{left}</b> detik</span><span>{num(m.attendance)} penonton</span></Foot>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Susunan pemain
// ---------------------------------------------------------------------------

function Chip({ p, t }: { p: PitchPlayer; t: TeamInfo }): ReactNode {
  return (
    <div className={`chip ${p.isViewer ? 'v' : ''}`}>
      <Shirt kit={p.isGK ? t.gkKit : t.kit} number={p.number} size={94} />
      <Name viewer={p.isViewer}>{p.captain ? `${p.name} (K)` : p.name}</Name>
      <span className="chip-o">{p.overall}</span>
    </div>
  );
}

function Lineup({ t }: { t: TeamInfo }): ReactNode {
  const slots = FORMATIONS[t.formation];
  const list = [...t.starters].sort((a, b) => a.idx - b.idx);
  return (
    <div className="scene lineup" style={vars({ '--c': t.colors.primary, '--ink': inkOn(t.colors.primary) })}>
      <div className="lu-head">
        <Crest id={t.clubId} size={150} />
        <div><Fit className="lu-name">{t.name}</Fit><span>{t.formation}, {STYLE_LABELS[t.style].toLowerCase()}. Pelatih {t.coach}</span></div>
      </div>
      <div className="lu-pitch">
        <svg viewBox="0 0 100 118" preserveAspectRatio="none" aria-hidden="true">
          <g fill="none" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="0.5"><path d="M2 2H98V116H2Z" /><path d="M2 2H98" /><path d="M36 2A14 11 0 0 0 64 2" /><path d="M24 116V96H76V116M37 116V108H63V116M42 96A9 6 0 0 1 58 96" /></g>
        </svg>
        {list.map((p, i) => {
          const c = slots[i]!;
          return <div key={p.id} className="lu-at" style={{ left: `${50 - (c.y / 34) * 43}%`, top: `${i === 0 ? 90 : 72 - (c.depthAtt * 0.35 + c.depthDef * 0.65) * 61}%`, animationDelay: `${i * 60}ms` }}><Chip p={p} t={t} /></div>;
        })}
      </div>
      <div className="lu-bench">
        <h2>Cadangan</h2>
        <div>{t.bench.slice(0, 7).map((b) => <span key={b.id}><u>{b.number}</u><Name viewer={b.isViewer}>{b.name}</Name></span>)}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Turun minum dan akhir laga
// ---------------------------------------------------------------------------

function BigScore({ m, live, label }: { m: MatchInfo; live: LiveInfo; label: string }): ReactNode {
  const rows = [goalLines(live.goals, 0), goalLines(live.goals, 1)] as const;
  return (
    <div className="bigscore">
      <div className="bs-row">
        <div className="bs-team"><Crest id={m.home.clubId} size={190} /><Fit align="center">{m.home.name}</Fit></div>
        <div className="bs-mid"><span>{label}</span><b>{live.score[0]}<i />{live.score[1]}</b></div>
        <div className="bs-team"><Crest id={m.away.clubId} size={190} /><Fit align="center">{m.away.name}</Fit></div>
      </div>
      {live.goals.length > 0 && (
        <div className="bs-goals">
          {rows.map((r, i) => <div key={i} className={i === 1 ? 'away' : ''}>{r.slice(0, 5).map((g, k) => <span key={k}><Name viewer={g.isViewer}>{g.name}</Name> {g.mins}</span>)}</div>)}
        </div>
      )}
    </div>
  );
}

function Momentum({ m, live }: { m: MatchInfo; live: LiveInfo }): ReactNode {
  const d = live.momentum;
  if (d.length < 6) return null;
  const n = 45;
  const w = 1000 / n;
  return (
    <div className="mom">
      <h2>Tekanan sepanjang laga</h2>
      <svg viewBox="0 0 1000 150" preserveAspectRatio="none" aria-hidden="true">
        {d.slice(0, n).map((v, i) => <rect key={i} x={i * w + 2} width={w - 4} y={v > 0 ? 75 - v * 70 : 75} height={Math.max(2, Math.abs(v) * 70)} fill={v > 0 ? m.home.colors.primary : m.away.colors.primary} stroke="#F4F8FF" strokeOpacity="0.25" />)}
        <path d="M0 75H1000" stroke="#F4F8FF" strokeOpacity="0.5" strokeWidth="1.5" />
        <path d={`M${22.5 * w} 0V150`} stroke="#F4F8FF" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="6 6" />
      </svg>
      <div><span>{m.home.short}</span><span>Babak 2</span><span>{m.away.short}</span></div>
    </div>
  );
}

function HalfTime({ m, s }: { m: MatchInfo; s: BroadcastState }): ReactNode {
  return (
    <div className="scene board">
      <Head m={m} />
      <BigScore m={m} live={s.live!} label="Turun minum" />
      <div className="sheet"><h2>Statistik babak pertama</h2><StatRows stats={s.live!.stats} m={m} keys={['poss', 'shots', 'xg', 'pass', 'tackle', 'corners']} /></div>
      <Momentum m={m} live={s.live!} />
    </div>
  );
}

function Motm({ s }: { s: BroadcastState }): ReactNode {
  const x = s.fulltime!.motm;
  const m = s.match!;
  if (!x) return null;
  const team = x.clubId === m.home.clubId ? m.home : m.away;
  const pl = team.starters.find((p) => p.id === x.playerId);
  return (
    <div className={`motm ${x.isViewer ? 'v' : ''}`} style={vars({ '--c': x.colors.primary, '--ink': inkOn(x.colors.primary) })}>
      <div className="motm-face">{pl ? <Shirt kit={pl.isGK ? team.gkKit : team.kit} number={pl.number} size={270} /> : <Crest id={x.clubId} size={230} />}</div>
      <div className="motm-id">
        <span className="motm-t">Pemain terbaik laga</span>
        <Fit className="motm-n">{x.name}</Fit>
        <span className="motm-c"><Crest id={x.clubId} size={46} />{POSITION_LABELS[x.position]}, {x.clubName}</span>
        <dl>{x.stats.map((r) => <div key={r.label}><dd>{r.value}</dd><dt>{r.label}</dt></div>)}</dl>
      </div>
      <div className="motm-r"><b>{num(x.rating, 1)}</b><span>rating</span></div>
    </div>
  );
}

function Ratings({ s }: { s: BroadcastState }): ReactNode {
  const m = s.match!;
  const f = s.fulltime!;
  return (
    <>
      <div className="sheet"><h2>Rating tertinggi</h2>
        <div className="rate">
          {f.ratings.slice(0, 8).map((r, i) => (
            <div key={`${r.name}${i}`}><span className="rk">{i + 1}</span><Crest id={r.side === 0 ? m.home.clubId : m.away.clubId} size={46} /><Name viewer={r.isViewer}>{r.name}</Name><span className="pos">{r.position}{r.goals > 0 ? `, ${r.goals} gol` : ''}</span><b data-hi={r.rating >= 8}>{num(r.rating, 1)}</b></div>
          ))}
        </div>
      </div>
      {f.growth.length > 0 && (
        <div className="sheet grow"><h2>Perkembangan netizen</h2>
          <div className="rate">
            {f.growth.slice(0, 5).map((g) => (
              <div key={g.name}><Crest id={g.clubId} size={46} /><Name viewer>{g.name}</Name><span className="pos">rating {num(g.rating, 1)}</span><span className="ovr">OVR {g.from}{g.to > g.from ? <em>{g.to}</em> : null}</span></div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function FullTime({ m, s }: { m: MatchInfo; s: BroadcastState }): ReactNode {
  const t = useElapsed(s.scene.startedAt, 500);
  const page = Math.min(3, Math.floor((t / Math.max(1, s.scene.duration)) * 4));
  const live = s.live!;
  const f = s.fulltime!;
  return (
    <div className="scene board" data-page={page}>
      <Head m={m} />
      {page < 2 && <BigScore m={m} live={live} label="Selesai" />}
      <Fragment key={page}>
        {page === 0 && <Motm s={s} />}
        {page === 1 && <><div className="sheet"><h2>Statistik akhir</h2><StatRows stats={live.stats} m={m} keys={['poss', 'shots', 'xg', 'pass', 'tackle', 'saves', 'corners', 'fouls']} /></div><Momentum m={m} live={live} /></>}
        {page === 2 && <Ratings s={s} />}
        {page === 3 && (
          <>
            {f.results.length > 0 && <div className="sheet"><h2>Hasil matchday {s.season.matchday}</h2><OthersGrid list={f.results} /></div>}
            {m.kind === 'league' && s.table.length > 0 ? <div className="sheet"><h2>Klasemen</h2><TableRows s={s} limit={8} focus={[m.home.clubId, m.away.clubId]} /></div> : <div className="sheet"><h2>Klasemen liga</h2><TableRows s={s} limit={10} focus={[]} /></div>}
          </>
        )}
      </Fragment>
      <Foot><span>{f.nextLabel}</span><span>Ketik <b className="g">!join</b> untuk ikut main</span></Foot>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Akhir musim dan layar tunggu
// ---------------------------------------------------------------------------

function SeasonEnd({ s }: { s: BroadcastState }): ReactNode {
  const e = s.seasonEnd!;
  return (
    <div className="scene season">
      <img src="/assets/ui/logo-full.svg" className="season-logo" alt="NETIZEN FC" />
      <span className="season-t">Juara {e.season}</span>
      <Crest id={e.championId} size={420} />
      <Fit className="season-n" align="center">{e.championName}</Fit>
      <span className="season-p"><b>{e.points}</b> poin</span>
      <div className="awards">
        {e.awards.slice(0, 7).map((a, i) => (
          <div key={`${a.type}${i}`} style={{ animationDelay: `${600 + i * 160}ms` }}><Crest id={a.clubId} size={56} /><span className="aw-l">{a.label}</span><Name viewer={a.isViewer}>{a.name}</Name><b>{a.value}</b></div>
        ))}
      </div>
      {e.hallOfFame.length > 0 && <p className="hof">Hall of Fame: {e.hallOfFame.slice(0, 4).join(', ')}</p>}
    </div>
  );
}

function Idle({ note }: { note: string | undefined }): ReactNode {
  return (
    <div className="scene idle">
      <img src="/assets/ui/logo-mark.svg" width="380" height="380" alt="" />
      <h1>NETIZEN FC</h1>
      <p>Dari Kolom Komentar Menjadi Legenda</p>
      <span>{note ?? 'Siaran segera dimulai'}</span>
    </div>
  );
}

export function SceneView(): ReactNode {
  const s = useUi((u) => u.s);
  const online = useUi((u) => u.online);
  if (!s) return <Idle note={online ? 'Siaran segera dimulai' : 'Menyambung ke server siaran'} />;
  const m = s.match;
  switch (s.scene.type) {
    case 'preview': return m ? <Preview m={m} s={s} /> : null;
    case 'lineup': return m ? <LineupPair m={m} s={s} /> : null;
    case 'halftime': return m && s.live ? <HalfTime m={m} s={s} /> : null;
    case 'fulltime': return m && s.live && s.fulltime ? <FullTime m={m} s={s} /> : null;
    case 'season': return s.seasonEnd ? <SeasonEnd s={s} /> : null;
    case 'idle': return <Idle note={s.scene.note} />;
    default: return null;
  }
}

function LineupPair({ m, s }: { m: MatchInfo; s: BroadcastState }): ReactNode {
  const t = useElapsed(s.scene.startedAt, 250);
  const second = t >= s.scene.duration / 2;
  return <Lineup key={second ? 1 : 0} t={second ? m.away : m.home} />;
}
