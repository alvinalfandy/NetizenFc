import { BALL_R, clamp, clamp01, dist, lerp, PITCH, type Side, smoothstep, angleDiff } from '@nfc/shared';
import { type BallState, copyBall, createBall, groundLaunchSpeed, integrate, solveLoft, solveShot, stepBall } from '@nfc/ball-physics';
import { baseXg, type BallAction, offsideLine, passSigma, pressureOn, shotSigma, type SimPlayer } from '@nfc/player-ai';
import type { MatchEngine, PassInfo } from './engine.ts';

const ghost = createBall();

export interface GoalTrace {
  goal: boolean;
  y: number;
  z: number;
  t: number;
}

/** Telusuri lintasan bola tanpa gangguan pemain: apakah akan masuk gawang sisi itu. */
export function traceToGoal(b: BallState, sign: 1 | -1): GoalTrace {
  copyBall(b, ghost);
  ghost.inNet = false;
  const plane = PITCH.HALF_L + BALL_R;
  let t = 0;
  while (t < 3) {
    const py = ghost.y;
    const pz = ghost.z;
    const px = ghost.x * sign;
    const hit = stepBall(ghost, 1 / 120);
    t += 1 / 120;
    if (hit.goal === sign) return { goal: true, y: hit.crossY, z: hit.crossZ, t };
    const x = ghost.x * sign;
    if (x > plane) {
      const f = clamp01((plane - px) / Math.max(1e-6, x - px));
      return { goal: false, y: py + (ghost.y - py) * f, z: pz + (ghost.z - pz) * f, t };
    }
    if (ghost.vx * sign < 0.4) break;
  }
  return { goal: false, y: ghost.y, z: ghost.z, t };
}

/** Prediksi posisi bola saat melintasi bidang x tertentu. */
export function traceToX(b: BallState, x: number): GoalTrace {
  copyBall(b, ghost);
  const dir = x > b.x ? 1 : -1;
  let t = 0;
  while (t < 2.5) {
    const px = ghost.x;
    const py = ghost.y;
    const pz = ghost.z;
    integrate(ghost, 1 / 90);
    t += 1 / 90;
    if ((ghost.x - x) * dir >= 0) {
      const f = clamp01((x - px) / ((ghost.x - px) || 1e-6));
      return { goal: true, y: py + (ghost.y - py) * f, z: pz + (ghost.z - pz) * f, t: t - (1 - f) / 90 };
    }
    if (ghost.vx * dir < 0.5) break;
  }
  return { goal: false, y: ghost.y, z: ghost.z, t: 99 };
}

function weakFootFactor(e: MatchEngine, p: SimPlayer): number {
  // Tidak setiap situasi memungkinkan pemain memakai kaki terkuatnya.
  return e.rng.chance(0.26) ? 1 + (5 - p.sheet.weakFoot) * 0.11 : 1;
}

export function executeKick(e: MatchEngine): void {
  const k = e.pending!;
  e.pending = null;
  if (e.w.owner !== k.p) return;
  launch(e, k.p, k.action, k.firstTime);
}

export function launch(e: MatchEngine, p: SimPlayer, a: BallAction, firstTime = false): void {
  if (a.type === 'pass') launchPass(e, p, a, firstTime);
  else if (a.type === 'shoot') launchShot(e, p, a.y, a.z, a.power, a.curl, { firstTime });
  else if (a.type === 'clear') launchClear(e, p, a.x, a.y);
  else launchPass(e, p, e.fallbackPass(p) as Extract<BallAction, { type: 'pass' }>, firstTime);
}

/** Rekan yang berada di posisi offside pada saat bola ditendang. */
function offsideSet(e: MatchEngine, p: SimPlayer): SimPlayer[] {
  const w = e.w;
  if (e.restart && (e.restart.type === 'throw' || e.restart.type === 'goalkick' || e.restart.type === 'corner')) return [];
  const t = w.teams[p.side];
  const line = offsideLine(w, t);
  const out: SimPlayer[] = [];
  for (const q of t.players) {
    if (q === p || !q.active || q.isGK) continue;
    if (q.x * t.dir > line + 0.12) out.push(q);
  }
  return out;
}

function launchPass(e: MatchEngine, p: SimPlayer, a: Extract<BallAction, { type: 'pass' }>, firstTime: boolean): void {
  const w = e.w;
  const b = w.ball;
  const pressure = e.restart ? 0 : pressureOn(w, p);
  const skill = a.kind === 'cross' ? p.a.crossing : p.isGK ? p.a.distribution : p.a.passing;
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const d = Math.max(1.5, Math.sqrt(dx * dx + dy * dy));
  let ang = Math.atan2(dy, dx);
  let sigma = passSigma(p, a.kind) * (1 + 0.6 * pressure) * (1 + 0.3 * (1 - p.stamina)) * weakFootFactor(e, p);
  if (firstTime) sigma *= 1.3;
  if (Math.abs(angleDiff(ang, p.facing)) > 1.7) sigma *= 1.25;
  ang += e.rng.gauss(0, sigma);
  const sErr = 1 + e.rng.gauss(0, 0.025 + 0.05 * (1 - skill));

  const ofs = offsideSet(e, p);
  let v: number;
  b.curl = 0;
  b.top = 0;
  if (a.kind === 'throw') {
    const t = clamp(d / 11.5, 0.45, 1.7);
    v = (d / t) * sErr * 1.04;
    b.vz = (0.9 - b.z + 4.9 * t * t) / t;
  } else if (a.kind === 'loft' || a.kind === 'cross' || a.kind === 'clear') {
    const s = solveLoft(d, a.loftIdx, a.height);
    const sp = s.speed * sErr;
    v = sp * Math.cos(s.angle);
    b.vz = sp * Math.sin(s.angle);
    if (a.kind === 'cross') {
      // Umpan silang melengkung menjauhi kiper.
      const c = (p.sheet.foot === 'R' ? 1 : -1) * 0.07 * (0.6 + 0.6 * p.a.crossing);
      b.curl = c;
      ang -= c * s.time * 0.42;
    }
  } else {
    v = groundLaunchSpeed(d, a.arrive) * sErr;
    b.vz = v > 15 ? 0.6 : 0;
  }
  b.vx = Math.cos(ang) * v;
  b.vy = Math.sin(ang) * v;
  b.z = Math.max(b.z, BALL_R);

  const info: PassInfo = { by: p, target: a.target, kind: a.kind, at: w.time, x0: b.x, y0: b.y, tx: a.x, ty: a.y, offside: ofs };
  const st = e.st(p);
  st.passes++;
  if (a.kind === 'cross') st.crosses++;
  const t = w.teams[p.side];
  const side = Math.abs(a.y - b.y);
  const type = a.kind === 'cross' ? 'cross' : a.kind === 'through' ? 'through_ball' : a.kind === 'loft' ? (side > 27 ? 'switch_play' : 'long_ball') : 'pass';
  e.release(p, 0.35);
  e.pass = info;
  w.receiver = a.target;
  w.possSide = p.side;
  e.emit(type, p.side, p, a.target, { value: a.pSuccess, detail: a.kind });
  // Umpan cepat setelah merebut bola di wilayah sendiri menandai serangan balik.
  if (w.time - t.wonAt < 3.5 && a.x * t.dir - b.x * t.dir > 16 && b.x * t.dir < 5 && a.x * t.dir > 2) e.emit('counter', p.side, p, a.target);
}

function launchClear(e: MatchEngine, p: SimPlayer, x: number, y: number): void {
  const w = e.w;
  const b = w.ball;
  const d = clamp(dist(b.x, b.y, x, y) * e.rng.range(0.75, 1.15), 18, 52);
  const ang = Math.atan2(y - b.y, x - b.x) + e.rng.gauss(0, 0.2);
  const s = solveLoft(d, 3, 0);
  b.vx = Math.cos(ang) * s.speed * Math.cos(s.angle);
  b.vy = Math.sin(ang) * s.speed * Math.cos(s.angle);
  b.vz = s.speed * Math.sin(s.angle);
  b.curl = 0;
  b.top = 0;
  e.st(p).clearances++;
  e.pass = null;
  e.release(p, 0.35);
  w.receiver = null;
  e.emit('clearance', p.side, p);
}

export interface ShotOptions {
  firstTime?: boolean;
  header?: boolean;
  penalty?: boolean;
  freeKick?: boolean;
}

/** xG statistik: jarak, sudut, tekanan, jenis sentuhan. Tidak dipakai untuk menentukan hasil. */
export function shotXg(e: MatchEngine, p: SimPlayer, pressure: number, o: ShotOptions): number {
  if (o.penalty) return 0.77;
  const t = e.w.teams[p.side];
  const b = e.w.ball;
  const x = b.x * t.dir;
  const y = b.y * t.dir;
  let xg = baseXg(x, y, o.header === true);
  xg *= 1 - 0.38 * pressure;
  if (o.freeKick) xg *= 0.75;
  let blockers = 0;
  const gx = PITCH.HALF_L - x;
  const l = Math.sqrt(gx * gx + y * y) || 1;
  for (const q of e.w.players) {
    if (q.side === p.side || !q.active || q.isGK) continue;
    const rx = q.x * t.dir - x;
    const ry = q.y * t.dir - y;
    const along = (rx * gx - ry * y) / l;
    if (along < 0.5 || along > l) continue;
    const lat = Math.abs(rx * y + ry * gx) / l;
    if (lat < 0.7 + along * 0.05) blockers++;
  }
  xg *= Math.pow(0.78, blockers);
  return clamp(xg, 0.01, 0.92);
}

export function launchShot(e: MatchEngine, p: SimPlayer, ty: number, tz: number, power: number, curl: number, o: ShotOptions = {}): void {
  const w = e.w;
  const b = w.ball;
  const t = w.teams[p.side];
  const goalX = PITCH.HALF_L * t.dir;
  const D = dist(b.x, b.y, goalX, 0);
  const pressure = o.penalty || o.freeKick ? 0 : pressureOn(w, p);
  const xg = shotXg(e, p, pressure, o);
  let sigma = shotSigma(p, D);
  if (o.penalty) sigma = lerp(0.085, 0.04, p.a.penalty * 0.7 + p.a.composure * 0.3);
  else if (o.freeKick) sigma = lerp(0.095, 0.034, p.a.freeKick);
  // Berebut bola di udara jauh lebih mengganggu arah daripada tekanan saat menendang.
  sigma *= (1 + (o.header ? 0.85 : 0.42) * pressure * (1.2 - 0.5 * p.a.composure)) * (1 + 0.25 * (1 - p.stamina));
  if (o.header) sigma *= 1.85 - 0.4 * p.a.heading;
  if (o.firstTime) sigma *= 1.18;
  if (!o.header && !o.penalty && !o.freeKick) sigma *= weakFootFactor(e, p);

  const speed = power * (1 + e.rng.gauss(0, 0.05));
  const v = solveShot(b, goalX, ty, tz, speed, curl);
  const az = e.rng.gauss(0, sigma);
  // Tembakan keras cenderung naik; tembakan jauh paling sering melambung.
  const el = e.rng.gauss(o.header ? 0 : 0.01 + Math.max(0, D - 15) * 0.0032, sigma * 0.85);
  const c = Math.cos(az);
  const s = Math.sin(az);
  const vx = v.vx * c - v.vy * s;
  const vy = v.vx * s + v.vy * c;
  const vh = Math.sqrt(vx * vx + vy * vy);
  const pitch = Math.atan2(v.vz, vh) + el;
  const sp = Math.sqrt(vh * vh + v.vz * v.vz);
  b.vx = (vx / vh) * sp * Math.cos(pitch);
  b.vy = (vy / vh) * sp * Math.cos(pitch);
  b.vz = sp * Math.sin(pitch);
  b.curl = curl;
  b.top = 0;

  const sign = t.dir;
  const tr = traceToGoal(b, sign);
  const st = e.st(p);
  const ts = e.teamStats[p.side];
  st.shots++;
  st.xg += xg;
  ts.shots++;
  ts.xg += xg;
  if (tr.goal) {
    st.shotsOnTarget++;
    ts.shotsOnTarget++;
  }
  const from = e.lastPass && e.lastPass.to === p && w.time - e.lastPass.at < 14 ? e.lastPass.from : null;
  if (from && !o.penalty && !o.freeKick) {
    e.st(from).keyPasses++;
    e.st(from).xa += xg;
  }
  const gk = w.teams[(1 - p.side) as Side].players[0]!;
  const x0 = b.x;
  const y0 = b.y;
  e.pass = null;
  e.release(p, 0.4);
  w.receiver = null;
  w.possSide = p.side;
  e.shot = {
    by: p, side: p.side, at: w.time, xg, x0, y0, distance: D, speed: sp,
    header: o.header === true, penalty: o.penalty === true, freeKick: o.freeKick === true,
    onTarget: tr.goal,
    gkReactAt: w.time + lerp(0.36, 0.2, gk.a.reflexes) * e.rng.range(0.85, 1.25) + (D < 9 ? 0.02 : 0),
    gkMode: 'wait', gkSign: 0, gkZ: 1, touchedByKeeper: false, deflected: false, from,
  };
  e.emit('shot', p.side, p, gk, {
    value: xg,
    detail: o.penalty ? 'penalty' : o.freeKick ? 'freekick' : o.header ? 'header' : D > 21 ? 'long' : o.firstTime ? 'volley' : 'foot',
  });
}

/** Tendangan bebas langsung: lengkungkan bola melewati atau mengitari pagar betis. */
export function planFreeKick(e: MatchEngine, p: SimPlayer): { y: number; z: number; power: number; curl: number } {
  const t = e.w.teams[p.side];
  const b = e.w.ball;
  const y = b.y * t.dir;
  const D = dist(b.x, b.y, PITCH.HALF_L * t.dir, 0);
  const near = y >= 0 ? 1 : -1;
  const over = e.rng.chance(0.7);
  const ty = over ? near * (PITCH.GOAL_HALF_W - lerp(1.1, 0.5, p.a.freeKick)) : -near * (PITCH.GOAL_HALF_W - 0.8);
  const curl = (over ? -near : near) * lerp(0.1, 0.24, p.a.freeKick) * t.dir * t.dir;
  return { y: ty * t.dir, z: over ? 2.0 : 1.2, power: lerp(21, 25, p.a.freeKick) + smoothstep(20, 30, D) * 3, curl };
}
