import { stepBall } from '@nfc/ball-physics';
import {
  type BallAction, coverBetween, decideOnBall, keeperUp, moveGoalkeeper, moveInAttack, moveInDefence, type RestartInfo, type RestartType,
  setJob, setPieceSpots, setTarget, type SimPlayer, type Spot,
} from '@nfc/player-ai';
import { Anim, BALL_R, clamp, clamp01, dist, DT, lerp, PhaseCode, PITCH, type Side } from '@nfc/shared';
import type { MatchEngine } from './engine.ts';
import { launch, launchShot, planFreeKick } from './kicks.ts';
import { planSubs, queueSub } from './substitutions.ts';
import { GOAL_RESET_TIME } from './timing.ts';

export interface ActiveRestart extends RestartInfo {
  t0: number;
  spots: Spot[] | null;
  spotOf: Map<SimPlayer, Spot>;
  stage: 'settle' | 'return' | 'placed' | 'windup';
  minAt: number;
  maxAt: number;
  kickAt: number;
  action: BallAction | null;
}

/** [minimum, maksimum] lama bola mati pada tempo siaran, detik. */
const TIMING: Record<RestartType, [number, number]> = {
  kickoff: [1.3, 9],
  throw: [0.9, 4.2],
  goalkick: [1.7, 4.4],
  corner: [2.7, 6],
  freekick: [1.0, 4.2],
  penalty: [4.6, 8],
};

function pickTaker(e: MatchEngine, type: RestartType, side: Side, x: number, y: number, direct: boolean): SimPlayer {
  const t = e.w.teams[side];
  const ps = t.players.filter((p) => p.active && !e.subs.some((s) => s.out === p));
  const gk = ps.find((p) => p.isGK);
  if (type === 'goalkick' && gk) return gk;
  let best = ps[ps.length - 1]!;
  let bs = -1e9;
  for (const p of ps) {
    if (p.isGK) continue;
    const d = dist(p.x, p.y, x, y);
    let s: number;
    switch (type) {
      case 'penalty':
        s = p.a.penalty * 1.4 + p.a.composure * 0.7 + p.a.finishing * 0.5;
        break;
      case 'corner':
        s = p.a.crossing * 2.2 + p.a.passing * 0.4 - d * 0.012 - (p.slot.pos === 'CB' || p.slot.pos === 'ST' ? 1 : 0);
        break;
      case 'freekick':
        s = direct ? p.a.freeKick * 2.4 - d * 0.01 : -d + p.a.passing * 7;
        break;
      case 'throw':
        s = -d + (p.slot.pos === 'LB' || p.slot.pos === 'RB' ? 5 : 0) - (p.slot.pos === 'CB' ? 5 : 0);
        break;
      default:
        s = p.slot.depthAtt * 10 - Math.abs(p.slot.y) * 0.1;
    }
    if (s > bs) {
      bs = s;
      best = p;
    }
  }
  return best;
}

export function beginRestart(e: MatchEngine, type: RestartType, side: Side, x: number, y: number): void {
  const w = e.w;
  const t = w.teams[side];
  const tx = x * t.dir;
  const direct = type === 'freekick' && dist(tx, y, PITCH.HALF_L, 0) < 29.5 && Math.abs(y) < 21 && tx > 22;
  const taker = pickTaker(e, type, side, x, y, direct);
  const slow = 1 - w.tempo;
  let [mn, mx] = TIMING[type];
  if (direct) {
    mn = 3;
    mx = 6.2;
  }
  if (type === 'kickoff' && e.phase === PhaseCode.Goal) {
    mn = GOAL_RESET_TIME;
    mx = GOAL_RESET_TIME + 3;
  }
  mn += slow * 6;
  mx += slow * 14;
  const r: ActiveRestart = {
    type, side, x, y, taker, direct, t0: w.time, spots: null, spotOf: new Map(), stage: 'settle',
    minAt: w.time + mn, maxAt: w.time + mx, kickAt: 0, action: null,
  };
  // Tim yang tertinggal di menit akhir tidak membuang waktu.
  const hurry = w.minute > 82 && w.score[side] < w.score[(1 - side) as Side];
  if (hurry && type !== 'penalty' && type !== 'kickoff') r.minAt = w.time + mn * 0.6;
  if (e.phase === PhaseCode.Play || e.phase === PhaseCode.DeadBall) e.phase = PhaseCode.DeadBall;
  e.restart = r;
  e.pending = null;
  e.takeOn = null;
  e.held = false;
  w.owner = null;
  w.receiver = null;
  w.possSide = side;
  for (const p of w.players) {
    p.runUntil = 0;
    p.nextThink = 0;
    p.marking = null;
  }
  r.spots = setPieceSpots(w, r);
  if (r.spots) for (const s of r.spots) r.spotOf.set(s.p, s);
  w.teams[0].nextBrain = 0;
  w.teams[1].nextBrain = 0;
  if (type !== 'kickoff') {
    e.stoppage += type === 'corner' ? 6 : type === 'freekick' ? 9 : type === 'penalty' ? 45 : 3;
    const ev = type === 'throw' ? 'throw_in' : type === 'goalkick' ? 'goal_kick' : type === 'corner' ? 'corner' : type === 'penalty' ? 'penalty' : 'free_kick';
    if (type === 'corner') e.teamStats[side].corners++;
    if (type === 'throw') e.teamStats[side].throwIns++;
    e.emit(ev, side, taker, null, { x, y, ...(direct ? { detail: 'direct' } : {}) });
  }
  if (type === 'throw' || type === 'goalkick' || (type === 'freekick' && !direct)) {
    planSubs(e, 0, false);
    planSubs(e, 1, false);
  }
}

/** Bola keluar lapangan: tentukan lemparan, tendangan gawang, atau sepak pojok dari sentuhan terakhir. */
export function onBallOut(e: MatchEngine): void {
  const w = e.w;
  const b = w.ball;
  const last = (w.lastTouch?.side ?? w.possSide) as Side;
  if (e.pass) {
    e.st(e.pass.by).possessionLost++;
    e.pass = null;
  }
  if (e.shot) {
    const s = e.shot;
    if (!s.touchedByKeeper && !s.deflected) {
      e.emit('shot_wide', s.side, s.by, null, { value: s.xg, detail: b.z > PITCH.GOAL_H ? 'over' : 'wide' });
    }
    e.shot = null;
  }
  w.owner = null;
  if (last !== w.possSide || w.lastTouch === null) {
    w.teams[last].lostAt = w.time;
  }
  if (Math.abs(b.y) > PITCH.HALF_W + BALL_R && Math.abs(b.x) <= PITCH.HALF_L + BALL_R) {
    beginRestart(e, 'throw', (1 - last) as Side, clamp(b.x, -PITCH.HALF_L + 1, PITCH.HALF_L - 1), Math.sign(b.y) * PITCH.HALF_W);
    return;
  }
  const sign = b.x > 0 ? 1 : -1;
  const defSide: Side = w.teams[0].dir === -sign ? 0 : 1;
  const ys = b.y >= 0 ? 1 : -1;
  if (last === defSide) beginRestart(e, 'corner', (1 - defSide) as Side, sign * (PITCH.HALF_L - 0.25), ys * (PITCH.HALF_W - 0.25));
  else beginRestart(e, 'goalkick', defSide, sign * (PITCH.HALF_L - 5.2), ys * 5);
}

export function callFoul(e: MatchEngine, o: SimPlayer, victim: SimPlayer, slide: boolean, front: number): void {
  const w = e.w;
  const os = e.st(o);
  os.fouls++;
  e.st(victim).fouled++;
  e.teamStats[o.side].fouls++;
  e.pending = null;
  e.pass = null;
  e.shot = null;
  const t = w.teams[victim.side];
  const vx = victim.x * t.dir;
  const inBox = vx > PITCH.HALF_L - PITCH.BOX_DEPTH && Math.abs(victim.y) < PITCH.BOX_HALF_W;
  // Menggagalkan peluang emas: tidak ada bek lain antara korban dan gawang.
  const def = w.teams[o.side];
  const clear = !o.isGK && vx > 20 && front > -2 && coverBetween(e.w, def, victim.x, victim.y) === 0;
  victim.busyUntil = w.time + 1.5;
  e.playAnim(victim, Anim.Fallen);
  o.busyUntil = Math.max(o.busyUntil, w.time + 0.8);
  e.emit('foul', o.side, o, victim, { x: victim.x, y: victim.y, detail: inBox ? 'box' : slide ? 'slide' : 'stand' });
  e.ref.anim = Anim.Whistle;
  e.ref.animTick = w.tick;

  let py = 0.09 + (slide ? 0.22 : 0) + 0.16 * clamp01(-front) + (vx > 12 ? 0.05 : 0);
  // Pemain yang sudah dikartu bermain lebih hati-hati dan wasit memberi peringatan lisan lebih dulu.
  if (o.yellow > 0) py *= 0.4;
  let pr = slide ? 0.012 : 0.002;
  if (clear) {
    py = 0.55;
    pr = inBox ? 0.03 : 0.1;
  }
  if (e.rng.chance(pr)) sendOff(e, o, 'direct');
  else if (e.rng.chance(py)) {
    o.yellow++;
    os.yellow++;
    e.teamStats[o.side].yellow++;
    e.stoppage += 12;
    e.ref.anim = Anim.Card;
    if (o.yellow >= 2) sendOff(e, o, 'second');
    else e.emit('yellow', o.side, o, victim);
  }
  if (e.rng.chance(slide ? 0.05 : 0.018)) injure(e, victim);

  const x = clamp(victim.x, -PITCH.HALF_L + 1, PITCH.HALF_L - 1);
  const y = clamp(victim.y, -PITCH.HALF_W + 0.6, PITCH.HALF_W - 0.6);
  if (inBox) beginRestart(e, 'penalty', victim.side, (PITCH.HALF_L - PITCH.SPOT) * t.dir, 0);
  else beginRestart(e, 'freekick', victim.side, x, y);
}

function sendOff(e: MatchEngine, p: SimPlayer, why: 'direct' | 'second'): void {
  const t = e.w.teams[p.side];
  const left = t.players.filter((q) => q.active).length;
  // Jaga minimal 8 pemain agar pertandingan tetap layak.
  if (left <= 8) {
    e.emit('yellow', p.side, p);
    return;
  }
  e.closeMinutes(p);
  p.sentOff = true;
  p.active = false;
  e.st(p).red++;
  e.teamStats[p.side].red++;
  e.st(p).fitnessEnd = Math.round(p.stamina * 100);
  e.walkers.push(p);
  e.stoppage += 40;
  e.ref.anim = Anim.Card;
  e.ref.animTick = e.w.tick;
  e.emit('red', p.side, p, null, { detail: why });
  if (p.isGK) {
    // Kiper diusir: pemain lapangan berikutnya menjadi kiper bila tidak ada pergantian.
    const sub = t.sheet.bench.find((b) => b.position === 'GK');
    if (sub) queueSub(e, { side: p.side, in: sub, outId: null, reason: 'keeper' });
  }
}

function injure(e: MatchEngine, p: SimPlayer): void {
  if (p.isGK || p.injured) return;
  p.injured = true;
  e.st(p).injured = true;
  p.busyUntil = e.w.time + 3.2;
  e.stoppage += 50;
  e.emit('injury', p.side, p);
  queueSub(e, { side: p.side, in: null, outId: p.id, reason: 'injury' });
}

// ---------------------------------------------------------------------------

/** Minimum jarak lawan dari bola mati. */
function keepAway(r: ActiveRestart): number {
  return r.type === 'throw' ? 2.6 : r.type === 'goalkick' ? 0 : r.type === 'kickoff' ? 0 : PITCH.CIRCLE_R;
}

function moveBall(e: MatchEngine, r: ActiveRestart, el: number): void {
  const b = e.w.ball;
  if (r.stage === 'settle') {
    // Bola masih bergulir keluar secara alami, tertahan papan iklan.
    for (let i = 0; i < 4; i++) stepBall(b, DT / 4);
    const mx = PITCH.HALF_L + PITCH.RUNOFF_X;
    const my = PITCH.HALF_W + PITCH.RUNOFF_Y;
    if (Math.abs(b.x) > mx) {
      b.x = Math.sign(b.x) * mx;
      b.vx *= -0.3;
    }
    if (Math.abs(b.y) > my) {
      b.y = Math.sign(b.y) * my;
      b.vy *= -0.3;
    }
    const wait = r.type === 'kickoff' ? (e.phase === PhaseCode.Goal ? 0.4 : 0) : r.type === 'freekick' ? 0.25 : 0.5;
    if (el > wait) {
      r.stage = 'return';
      b.inNet = false;
      b.curl = b.top = 0;
    }
    return;
  }
  // Bola dikembalikan ke titik bola mati dengan kecepatan wajar, tidak pernah melompat.
  let tx = r.x;
  let ty = r.y;
  let tz: number = BALL_R;
  const near = dist(r.taker.x, r.taker.y, r.x, r.y) < 1.3;
  if (r.type === 'throw' && near && r.stage !== 'return') {
    // Bola dipegang tepat di atas garis agar lemparan dimulai dari dalam lapangan.
    tx = r.taker.x;
    ty = r.y;
    tz = 2.05;
  }
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const vmax = r.type === 'kickoff' ? 13 : 15;
  const v = Math.min(vmax, 2 + d * 5);
  const step = Math.min(d, v * DT);
  if (d > 1e-4) {
    b.vx = (dx / d) * (step / DT);
    b.vy = (dy / d) * (step / DT);
    b.x += b.vx * DT;
    b.y += b.vy * DT;
  } else b.vx = b.vy = 0;
  const hop = r.stage === 'return' ? Math.min(1.6, d * 0.16) : 0;
  const wantZ = Math.max(tz, BALL_R + hop);
  b.z += clamp(wantZ - b.z, -5 * DT, 6 * DT);
  b.vz = 0;
  if (r.stage === 'return' && d < 0.12) {
    r.stage = 'placed';
    if (r.type !== 'throw') b.z = Math.max(BALL_R, Math.min(b.z, 0.4));
  }
}

function moveTaker(e: MatchEngine, r: ActiveRestart): boolean {
  const p = r.taker;
  const t = e.w.teams[r.side];
  setJob(e.w, p, 'setpiece');
  p.watchBall = true;
  let bx = r.x;
  let by = r.y;
  if (r.type === 'penalty' || r.direct) {
    // Ambil ancang-ancang; langkah lari dilakukan saat windup.
    const gx = PITCH.HALF_L * t.dir - r.x;
    const gy = -r.y;
    const l = Math.sqrt(gx * gx + gy * gy) || 1;
    const back = 3.4;
    bx = r.x - (gx / l) * back;
    by = r.y - (gy / l) * back + t.dir * (p.sheet.foot === 'R' ? 0.9 : -0.9);
  } else if (r.type === 'throw') by = r.y + Math.sign(r.y) * 0.35;
  else if (r.type === 'corner') {
    bx = r.x + Math.sign(r.x) * 0.5;
    by = r.y + Math.sign(r.y) * 0.5;
  } else bx = r.x - t.dir * 0.55;
  const d = dist(p.x, p.y, bx, by);
  setTarget(p, bx, by, d > 9 ? p.vmax * 0.92 : d > 2.5 ? 5.4 : 3);
  return d < 0.75;
}

export function stepRestart(e: MatchEngine): void {
  const w = e.w;
  const r = e.restart!;
  const el = w.time - r.t0;
  // Pengambil diganti bila sudah tidak aktif.
  if (!r.taker.active || e.subs.some((s) => s.out === r.taker)) r.taker = pickTaker(e, r.type, r.side, r.x, r.y, r.direct);

  moveBall(e, r, el);
  e.updateTeams();
  const takerReady = r.stage === 'windup' ? true : moveTaker(e, r);
  if (dist(r.taker.x, r.taker.y, w.ball.x, w.ball.y) < 1.4 && r.stage !== 'settle' && r.stage !== 'return') w.owner = r.taker;

  let total = 0;
  let ready = 0;
  const away = keepAway(r);
  for (const p of w.players) {
    if (!p.active || p === r.taker || p.job === 'walk') continue;
    if (w.time < p.busyUntil) continue;
    const s = r.spotOf.get(p);
    if (s) {
      const d = dist(p.x, p.y, s.x, s.y);
      total++;
      if (d < 2.6) ready++;
      setJob(w, p, 'setpiece');
      const relaxed = r.type === 'kickoff' && e.phase === PhaseCode.Goal;
      const pace = d > 16 ? p.vmax * (relaxed ? 0.82 : 0.95) : d > 5 ? p.vmax * (relaxed ? 0.55 : 0.72) : Math.min(3.6, 1 + d);
      const jig = r.type === 'corner' && d < 2 ? Math.sin(w.time * 3 + p.idx) * 0.7 : 0;
      setTarget(p, s.x + jig * 0.6, s.y + jig, pace);
      p.watchBall = d < 9;
      continue;
    }
    if (w.time < p.nextThink) continue;
    const t = w.teams[p.side];
    if (p.isGK) {
      if (keeperUp(w, t) && p.side === r.side && r.type === 'freekick') moveInAttack(w, t, p);
      else moveGoalkeeper(w, t, p);
    } else if (p.side === r.side) moveInAttack(w, t, p);
    else moveInDefence(w, t, p);
    p.nextThink = w.time + 0.2;
    if (p.side !== r.side) {
      const dx = p.tx - r.x;
      const dy = p.ty - r.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < away) {
        const nx = d > 0.1 ? dx / d : -w.teams[r.side].dir * -1;
        const ny = d > 0.1 ? dy / d : 0;
        p.tx = clamp(r.x + nx * away, -52, 52);
        p.ty = clamp(r.y + ny * away, -33.5, 33.5);
      }
      if (r.type === 'goalkick') {
        // Lawan wajib di luar kotak penalti saat tendangan gawang.
        const t2 = w.teams[r.side];
        if (p.tx * t2.dir < -PITCH.HALF_L + PITCH.BOX_DEPTH + 1 && Math.abs(p.ty) < PITCH.BOX_HALF_W + 1) p.tx = (-PITCH.HALF_L + PITCH.BOX_DEPTH + 2) * t2.dir;
      }
    }
  }

  if (r.stage === 'windup') {
    windup(e, r);
    return;
  }
  if (r.stage !== 'placed' || !takerReady) {
    if (w.time > r.maxAt + 4 && r.stage === 'placed') {
      // Pengaman: jangan biarkan bola mati berlarut karena pengambil terhalang.
      r.taker = pickTaker(e, 'freekick', r.side, r.x, r.y, false);
    }
    return;
  }
  const inPlace = total === 0 || ready / total > (r.type === 'kickoff' ? 0.95 : 0.8);
  const subsBusy = e.subs.length > 0 && w.time < r.maxAt + 1.5;
  if (w.time < r.minAt || (!inPlace && w.time < r.maxAt) || subsBusy) return;
  startWindup(e, r);
}

function startWindup(e: MatchEngine, r: ActiveRestart): void {
  const w = e.w;
  const p = r.taker;
  w.owner = p;
  r.stage = 'windup';
  let time = 0.16;
  switch (r.type) {
    case 'throw':
      r.action = decideOnBall(w, p, { throwIn: true });
      time = 0.34;
      e.playAnim(p, Anim.ThrowIn);
      break;
    case 'kickoff': {
      r.action = kickoffPass(e, p);
      break;
    }
    case 'corner':
      r.action = cornerPlan(e, r);
      break;
    case 'penalty':
      time = 0.85;
      break;
    case 'freekick':
      if (r.direct) time = 0.62;
      else r.action = decideOnBall(w, p, { setPiece: true, noShot: true });
      break;
    case 'goalkick':
      r.action = decideOnBall(w, p, { setPiece: true, noShot: true });
      break;
  }
  if (r.action && (r.action.type === 'hold' || r.action.type === 'dribble')) r.action = e.fallbackPass(p);
  if (r.type !== 'throw' && r.type !== 'penalty' && !r.direct) e.playAnim(p, Anim.Kick);
  r.kickAt = w.time + time;
}

function windup(e: MatchEngine, r: ActiveRestart): void {
  const w = e.w;
  const p = r.taker;
  if (r.type === 'penalty' || r.direct) {
    // Lari ke bola.
    const t = w.teams[r.side];
    const gx = PITCH.HALF_L * t.dir - r.x;
    const gy = -r.y;
    const l = Math.sqrt(gx * gx + gy * gy) || 1;
    setTarget(p, r.x - (gx / l) * 0.35, r.y - (gy / l) * 0.35, p.vmax * 0.8);
    p.watchBall = true;
    if (r.kickAt - w.time < 0.14 && p.anim !== Anim.Kick) e.playAnim(p, Anim.Kick);
  }
  if (w.time < r.kickAt) return;
  const b = w.ball;
  // Papan skor kick-off dan status bermain diaktifkan tepat saat bola ditendang.
  const wasKickoff = r.type === 'kickoff';
  e.phase = PhaseCode.Play;
  w.owner = p;
  if (r.type === 'penalty') penalty(e, r);
  else if (r.direct) {
    const f = planFreeKick(e, p);
    launchShot(e, p, f.y, f.z, f.power, f.curl, { freeKick: true });
    // Pagar betis melompat.
    for (const s of r.spots ?? []) {
      if (s.p.side !== r.side && !s.p.isGK && Math.abs(dist(s.x, s.y, r.x, r.y) - PITCH.CIRCLE_R) < 1.3) {
        s.p.vz = 2.3;
        s.p.z = 0.01;
      }
    }
  } else {
    if (r.type !== 'throw') b.z = BALL_R;
    launch(e, p, r.action!);
  }
  if (wasKickoff) e.emit('kickoff', r.side, p);
  e.restart = null;
  for (const q of w.players) q.nextThink = Math.min(q.nextThink, w.time + e.rng.next() * 0.15);
}

function kickoffPass(e: MatchEngine, p: SimPlayer): BallAction {
  const w = e.w;
  const t = w.teams[p.side];
  let best: SimPlayer | null = null;
  let bs = -99;
  for (const q of t.players) {
    if (q === p || !q.active || q.isGK) continue;
    const d = dist(q.x, q.y, 0, 0);
    if (d < 5 || d > 26) continue;
    const s = -Math.abs(d - 13) * 0.2 + e.rng.next() * 2 + q.a.passing;
    if (s > bs) {
      bs = s;
      best = q;
    }
  }
  if (!best) return e.fallbackPass(p);
  return { type: 'pass', kind: 'ground', target: best, x: best.x, y: best.y, ev: 0, pSuccess: 0.97, loftIdx: 0, height: 0, arrive: 7.5 };
}

function cornerPlan(e: MatchEngine, r: ActiveRestart): BallAction {
  const w = e.w;
  const t = w.teams[r.side];
  const sgn = r.y * t.dir >= 0 ? 1 : -1;
  const inBox = t.players.filter((p) => p.active && p !== r.taker && p.x * t.dir > 36 && Math.abs(p.y) < 16);
  const short = t.players.find((p) => p.active && p !== r.taker && dist(p.x, p.y, r.x, r.y) < 14);
  if ((short && e.rng.chance(0.14)) || inBox.length === 0) {
    if (short) return { type: 'pass', kind: 'ground', target: short, x: short.x, y: short.y, ev: 0, pSuccess: 0.9, loftIdx: 0, height: 0, arrive: 6.5 };
    return e.fallbackPass(r.taker);
  }
  const target = e.rng.weighted(inBox, (p) => 0.15 + p.a.heading * p.a.heading + p.a.jumping * 0.2);
  const tx = clamp(target.x * t.dir + 0.8, 40, 47.6);
  const ty = clamp(target.y * t.dir + sgn * 0.6, -8, 8);
  return { type: 'pass', kind: 'cross', target, x: tx * t.dir, y: ty * t.dir, ev: 0, pSuccess: 0.4, loftIdx: e.rng.chance(0.4) ? 1 : 2, height: 2, arrive: 0 };
}

function penalty(e: MatchEngine, r: ActiveRestart): void {
  const w = e.w;
  const p = r.taker;
  const t = w.teams[r.side];
  const gk = w.teams[(1 - r.side) as Side].players[0]!;
  const roll = e.rng.next();
  const strong = p.sheet.foot === 'R' ? 1 : -1;
  // Sisi alami penendang kaki kanan adalah kiri kiper dari sudut pandang penendang.
  const pick = roll < 0.1 ? 0 : roll < 0.62 ? strong : -strong;
  const margin = lerp(0.95, 0.5, p.a.penalty);
  const ty = pick === 0 ? 0 : pick * (PITCH.GOAL_HALF_W - margin);
  const tz = pick === 0 ? 1.1 : e.rng.chance(0.62) ? 0.32 : 1.45;
  launchShot(e, p, ty * t.dir, tz, lerp(21.5, 26, p.a.penalty * 0.6 + p.a.strength * 0.4), 0, { penalty: true });
  const s = e.shot;
  if (!s || !gk.active) return;
  const readIt = e.rng.chance(0.44 + 0.18 * (gk.a.oneOnOne - 0.5) + 0.1 * (0.6 - p.a.composure));
  if (readIt) {
    s.gkReactAt = w.time + 0.1;
    return;
  }
  // Salah tebak arah.
  const wrong = (ty === 0 ? (e.rng.chance(0.5) ? 1 : -1) : -Math.sign(ty)) * t.dir;
  s.gkMode = 'dive';
  s.gkSign = wrong;
  s.gkZ = 0.6;
  gk.vy = wrong * lerp(3.2, 4.6, gk.a.diving);
  gk.vz = 1.4;
  gk.z = 0.01;
  gk.busyUntil = w.time + 1;
  e.playAnim(gk, wrong * w.teams[gk.side].dir > 0 ? Anim.DiveLeft : Anim.DiveRight);
}
