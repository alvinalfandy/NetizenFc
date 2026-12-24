import { type ReactNode, useEffect, useState } from 'react';
import { type CardItem, POSITION_LABELS, type StageItem, type TeamInfo } from '@nfc/shared';
import { useUi } from '../store.ts';
import { Avatar, Crest, Fit, inkOn, Name, num, vars } from './parts.tsx';

// ---------------------------------------------------------------------------
// Kartu pemain: gelembung komentar yang berubah menjadi kartu sepak bola
// ---------------------------------------------------------------------------

type Join = Extract<CardItem, { kind: 'join' }>;
type Profile = Extract<CardItem, { kind: 'profile' }>;

function Card({ c }: { c: Join | Profile }): ReactNode {
  const p = c.player;
  const ink = inkOn(p.clubColors.primary);
  return (
    <section className={`card ${c.kind}`} style={vars({ '--c': p.clubColors.primary, '--ink': ink })}>
      {c.kind === 'join' && (
        <div className="card-say"><span className="who">{p.name}</span><span className="txt">!join {p.position}</span></div>
      )}
      <div className="card-in">
        <div className="card-face">
          <span className="card-no">{p.number || ''}</span>
          <Avatar look={p.look} kit={{ shirt: p.clubColors.primary, shirt2: p.clubColors.secondary }} size={216} />
        </div>
        <div className="card-id">
          <span className="card-tag">{c.kind === 'join' ? 'Pemain baru' : c.title}</span>
          <Fit className="card-name">{p.name}</Fit>
          <span className="card-club"><Crest id={p.clubId} size={44} />{p.clubName}</span>
          <span className="card-pos">{POSITION_LABELS[p.position]}, {p.age} tahun</span>
          <span className="card-note">{c.note}</span>
        </div>
        <div className="card-r">
          <div className="card-ovr"><b>{p.overall}</b><span>Potensi {p.potential}</span></div>
          <dl>
            {(c.kind === 'profile' ? c.stats.slice(0, 4).map((s) => ({ label: s.label, value: s.value })) : p.attributes.slice(0, 4).map((a) => ({ label: a.label, value: String(a.value) }))).map((a) => <div key={a.label}><dt>{a.label}</dt><dd>{a.value}</dd></div>)}
          </dl>
        </div>
      </div>
    </section>
  );
}

function Joins({ c }: { c: Extract<CardItem, { kind: 'joins' }> }): ReactNode {
  return (
    <section className="card joins">
      <h2><b>{num(c.total)}</b> netizen baru masuk liga</h2>
      <div className="joins-l">
        {c.names.slice(0, 8).map((n, i) => (
          <span key={`${n.name}${i}`} style={{ animationDelay: `${i * 70}ms` }}><b>{n.name}</b> {n.position}, {n.club}</span>
        ))}
      </div>
    </section>
  );
}

export function CardSlot(): ReactNode {
  const c = useUi((u) => u.card);
  if (!c) return null;
  return c.kind === 'joins' ? <Joins key={c.id} c={c} /> : <Card key={c.id} c={c} />;
}

// ---------------------------------------------------------------------------
// Gol
// ---------------------------------------------------------------------------

type Goal = Extract<StageItem, { kind: 'goal' }>;

const TAGS: Record<string, string> = { GOL: 'Gol', PENALTI: 'Gol penalti', SUNDULAN: 'Gol sundulan', 'TEMBAKAN JAUH': 'Gol jarak jauh', 'TENDANGAN BEBAS': 'Gol tendangan bebas', 'GOL BUNUH DIRI': 'Gol bunuh diri', HATTRICK: 'Hattrick' };

function GoalStage({ g, team }: { g: Goal; team: TeamInfo | null }): ReactNode {
  const word = g.matchGoals >= 3 ? 'GOOOOOAL' : g.isViewer ? 'GOOOOAL' : 'GOOOAL';
  const ink = inkOn(g.colors.primary);
  const look = team?.starters.find((p) => p.name === g.scorer)?.look;
  const own = g.tag === 'GOL BUNUH DIRI';
  return (
    <div className={`goal ${g.isViewer ? 'viewer' : ''}`} style={vars({ '--c': g.colors.primary, '--c2': g.colors.secondary, '--ink': ink })}>
      <div className="goal-band" aria-label="Gol">
        <div className="goal-word" style={{ fontSize: `${2060 / word.length}px` }}>{[...word].map((ch, i) => <span key={i} style={{ animationDelay: `${60 + i * 55}ms` }}>{ch}</span>)}</div>
      </div>
      <div className="goal-card">
        <div className="goal-face">
          {look && !own ? <Avatar look={look} kit={team!.kit} size={300} /> : <Crest id={g.clubId} size={210} />}
          <b>{g.number || ''}</b>
        </div>
        <div className="goal-id">
          <span className="goal-tag">{TAGS[g.tag] ?? 'Gol'}, menit {g.minute}{g.isViewer && !own ? <em>Netizen</em> : null}</span>
          <Fit className="goal-name">{g.scorer}</Fit>
          {g.assist && <span className="goal-assist">Assist <b>{g.assist}</b></span>}
          <span className="goal-meta">
            {g.seasonGoals !== null ? <span>Gol ke-<b>{g.seasonGoals}</b> musim ini</span> : <span>{g.clubName}</span>}
            {!own && g.speedKmh > 40 && <span><b>{Math.round(g.speedKmh)}</b> km/jam dari <b>{Math.round(g.distance)}</b> m</span>}
          </span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Kartu merah, transfer, berita
// ---------------------------------------------------------------------------

function Red({ s, team }: { s: Extract<StageItem, { kind: 'red' }>; team: TeamInfo | null }): ReactNode {
  return (
    <div className="news red">
      <i className="redcard" />
      <div>
        <span className="news-tag">Kartu merah, menit {s.minute}</span>
        <Fit className="news-title">{s.name}</Fit>
        <span className="news-sub">{team?.name ?? ''} bermain dengan 10 orang</span>
      </div>
      <Crest id={s.clubId} size={130} />
    </div>
  );
}

function Transfer({ s }: { s: Extract<StageItem, { kind: 'transfer' }> }): ReactNode {
  return (
    <div className="transfer">
      <div className="tr-head"><b>Bursa transfer</b><span>{s.label}</span></div>
      <div className="tr-body">
        <div className="tr-club"><Crest id={s.fromId} size={150} /><span>{s.fromName}</span></div>
        <div className="tr-mid">
          <Name viewer={s.isViewer} className="tr-name">{s.player}</Name>
          <span className="tr-pos">{POSITION_LABELS[s.position]}, OVR {s.overall}</span>
          <svg viewBox="0 0 300 40" width="300" height="40" aria-hidden="true"><path className="tr-arrow" d="M4 20H280M262 6L282 20L262 34" /></svg>
          <b className="tr-fee">{s.fee}</b>
        </div>
        <div className="tr-club"><Crest id={s.toId} size={150} /><span>{s.toName}</span></div>
      </div>
    </div>
  );
}

export function StageSlot(): ReactNode {
  const s = useUi((u) => u.stage);
  const m = useUi((u) => u.s?.match ?? null);
  if (!s) return null;
  switch (s.kind) {
    case 'goal': return <GoalStage key={s.id} g={s} team={m ? (s.side === 0 ? m.home : m.away) : null} />;
    case 'red': return <Red key={s.id} s={s} team={m ? (s.side === 0 ? m.home : m.away) : null} />;
    case 'transfer': return <Transfer key={s.id} s={s} />;
    case 'news': return (
      <div key={s.id} className="news flash"><div><span className="news-tag">{s.tag ?? 'Berita terkini'}</span><Fit className="news-title">{s.title}</Fit><span className="news-sub">{s.text}</span></div></div>
    );
    case 'thanks': return <div key={s.id} className="news thanks"><div><Fit className="news-title">{s.name}</Fit><span className="news-sub">{s.text}</span></div></div>;
  }
}

// ---------------------------------------------------------------------------
// Pergantian pemain, notifikasi, komentator, replay
// ---------------------------------------------------------------------------

export function SubSlot(): ReactNode {
  const s = useUi((u) => u.sub);
  if (!s) return null;
  return (
    <div className="subst" key={s.key}>
      <Crest id={s.clubId} size={76} />
      <div>
        <span className="in"><i /><Name viewer={s.inViewer}>{s.inName}</Name><u>{s.inNumber}</u></span>
        <span className="out"><i />{s.outName}<u>{s.outNumber}</u></span>
      </div>
    </div>
  );
}

export function ToastSlot(): ReactNode {
  const t = useUi((u) => u.toast);
  if (!t) return null;
  return <div className="toast" key={t.id} data-tone={t.tone}><b>{t.who}</b><span>{t.text}</span></div>;
}

export function Commentary(): ReactNode {
  const l = useUi((u) => u.say);
  if (!l) return <div className="say-slot" />;
  return (
    <div className="say-slot">
      <img src="/assets/ui/logo-mark.svg" width="84" height="84" alt="" />
      <p className="say" key={l.id} data-tone={l.tone}>{l.text}</p>
    </div>
  );
}

export function ReplayFrame(): ReactNode {
  const r = useUi((u) => u.replay);
  if (!r) return null;
  return (
    <div className="replay" key={r.id}>
      <i /><i /><i /><i />
      <span className="replay-b">Tayangan ulang</span>
      <span className="replay-n"><b>{r.scorer}</b> menit {r.minute}</span>
    </div>
  );
}

/** Sapuan logo yang menutup layar sesaat ketika kamera berpindah ke replay dan kembali. */
export function Wipe(): ReactNode {
  const id = useUi((u) => u.replay?.id ?? 0);
  const [k, setK] = useState(0);
  const [first, setFirst] = useState(true);
  useEffect(() => {
    if (first) setFirst(false);
    else setK((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return k === 0 ? null : <div className="wipe" key={k}><i /><i /><i /><img src="/assets/ui/logo-mark.svg" alt="" /></div>;
}
