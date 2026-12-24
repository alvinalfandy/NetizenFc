import { Anim, BALL_R, clamp, clamp01, dist, DT, lerp, PITCH, pointSegment, type Side } from '@nfc/shared';
import { solveLoft, speedOf } from '@nfc/ball-physics';
import { firstTimeShot, pressureOn, setTarget, type SimPlayer } from '@nfc/player-ai';
import type { MatchEngine } from './engine.ts';
import { launchShot, traceToGoal, traceToX } from './kicks.ts';
import { callFoul } from './restarts.ts';

// ---------------------------------------------------------------------------
// Duel dan tekel terhadap pembawa bola
// ---------------------------------------------------------------------------

export function stepDuels(e: MatchEngine): void {
  const w = e.w;
  const p = w.owner!;
  if (e.held) return;
  const b = w.ball;

  // Adu satu lawan satu yang dipilih pembawa bola.
  const tk = e.takeOn;
  if (tk && tk.active && w.time >= tk.busyUntil && !e.pending) {
    const d = dist(tk.x, tk.y, p.x, p.y);
    if (d < 2.5) {
      e.takeOn = null;
      resolveTakeOn(e, p, tk);
      return;
    }
    if (d > 8) e.takeOn = null;
  }

  for (const o of w.players) {
    if (o.side === p.side || !o.active || w.time < o.busyUntil || w.time < o.tackleCooldown) continue;
    if (o.isGK && !inOwnBox(e, o)) continue;
    const d = dist(o.x, o.y, b.x, b.y);
    if (d > 2.5) continue;
    const t = w.teams[o.side];
    const ownBox = inOwnBox(e, o);
    const expose = clamp01((dist(b.x, b.y, p.x, p.y) - 0.45) / 0.7);
    if (d < 1.4) {
      let rate = (o === t.presser ? 2 : 1) * (0.6 + 0.55 * t.params.press) * (0.6 + 0.8 * expose);
      if (ownBox) rate *= 0.75;
      if (o.isGK) rate = 5;
      if (e.rng.chance(rate * DT)) {
        resolveTackle(e, o, p, false, 0);
        return;
      }
    } else if (o.speed > 4.6 && !o.isGK) {
      // Tekel luncur: pilihan terakhir saat hampir terlewati.
      const beaten = (p.x - o.x) * t.dir < 0;
      let rate = beaten ? 0.85 : 0.28;
      if (ownBox) rate *= 0.45;
      if (o.yellow > 0) rate *= 0.4;
      if (e.rng.chance(rate * DT)) {
        resolveTackle(e, o, p, true, 0);
        return;
      }
    }
  }
}

function inOwnBox(e: MatchEngine, p: SimPlayer): boolean {
  const t = e.w.teams[p.side];
  return p.x * t.dir < -PITCH.HALF_L + PITCH.BOX_DEPTH && Math.abs(p.y) < PITCH.BOX_HALF_W;
}

function resolveTakeOn(e: MatchEngine, p: SimPlayer, d: SimPlayer): void {
  const w = e.w;
  const st = e.st(p);
  st.dribbles++;
  const att = p.a.dribbling * 0.48 + p.a.agility * 0.22 + p.a.acceleration * 0.2 + p.a.balance * 0.1;
  const def = d.a.tackling * 0.44 + d.a.anticipation * 0.26 + d.a.agility * 0.18 + d.a.positioning * 0.12;
  const pw = clamp(0.47 + (att - def) * 0.85 - (1 - p.stamina) * 0.12 + (1 - d.stamina) * 0.1, 0.12, 0.85);
  e.playAnim(p, Anim.Feint);
  if (e.rng.chance(pw)) {
    st.dribblesWon++;
    d.busyUntil = w.time + 0.45 + e.rng.next() * 0.35;
    d.tackleCooldown = w.time + 1.2;
    // Lewat di sisi yang lebih lapang.
    const dx = d.x - p.x;
    const dy = d.y - p.y;
    const l = Math.sqrt(dx * dx + dy * dy) || 1;
    const lat = p.dribX * -dy + p.dribY * dx > 0 ? -1 : 1;
    const ang = 0.72 * lat;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const nx = (dx / l) * c - (dy / l) * s;
    const ny = (dx / l) * s + (dy / l) * c;
    p.dribX = nx;
    p.dribY = ny;
    e.carryPace = p.vmax * 0.95;
    p.vx += nx * 1.6;
    p.vy += ny * 1.6;
    p.nextThink = w.time + 0.42;
    e.emit('dribble', p.side, p, d);
  } else {
    resolveTackle(e, d, p, false, 0.24);
  }
}

function resolveTackle(e: MatchEngine, o: SimPlayer, p: SimPlayer, slide: boolean, bonus: number): void {
  const w = e.w;
  const b = w.ball;
  const os = e.st(o);
  os.tackles++;
  o.tackleCooldown = w.time + 1.0;
  e.playAnim(o, slide ? Anim.Slide : Anim.Poke);
  const dx = o.x - p.x;
  const dy = o.y - p.y;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  const front = (Math.cos(p.facing) * dx + Math.sin(p.facing) * dy) / l;
  const expose = clamp01((dist(b.x, b.y, p.x, p.y) - 0.45) / 0.7);
  const def = o.a.tackling * 0.5 + o.a.anticipation * 0.2 + o.a.strength * 0.16 + o.a.agility * 0.14;
  const att = p.a.dribbling * 0.4 + p.a.balance * 0.2 + p.a.agility * 0.2 + p.a.strength * 0.2;
  let pw = 0.4 + (def - att) * 0.85 + 0.11 * front + 0.13 * expose + bonus + (slide ? 0.05 : 0);
  pw += (1 - p.stamina) * 0.1 - (1 - o.stamina) * 0.1;
  if (o.isGK) pw = 0.55 + (o.a.oneOnOne - p.a.dribbling) * 0.6;
  pw = clamp(pw, 0.1, 0.84);
  if (slide) {
    o.vx = (b.x - o.x) * 2.6 + o.vx * 0.5;
    o.vy = (b.y - o.y) * 2.6 + o.vy * 0.5;
    o.busyUntil = w.time + 0.85;
  }
  e.lastPlayTouch = w.time;
  if (e.rng.chance(pw)) {
    os.tacklesWon++;
    e.st(p).possessionLost++;
    p.busyUntil = w.time + 0.32 + e.rng.next() * 0.25;
    e.emit('tackle', o.side, o, p, { detail: slide ? 'slide' : 'stand' });
    if (!slide && e.rng.chance(0.56 + 0.2 * o.a.firstTouch)) {
      e.pending = null;
      e.gainControl(o, 'tackle');
      p.noTouchUntil = w.time + 0.45;
      return;
    }
    // Bola terlepas secara fisik ke arah tekel.
    const ang = Math.atan2(b.y - o.y, b.x - o.x) + e.rng.gauss(0, 0.6);
    const sp = e.rng.range(3.5, 8);
    b.vx = Math.cos(ang) * sp;
    b.vy = Math.sin(ang) * sp;
    b.vz = e.rng.chance(0.25) ? e.rng.range(1, 3) : 0;
    e.pending = null;
    e.pass = null;
    e.release(o, 0.2);
    p.noTouchUntil = w.time + 0.4;
    w.receiver = null;
    return;
  }
  // Gagal: bisa pelanggaran, bisa terlewati.
  let pf = 0.15 + 0.2 * clamp01(-front) + (slide ? 0.17 : 0) + (1 - o.a.tackling) * 0.13 + 0.05 * w.teams[o.side].params.press;
  if (inOwnBox(e, o)) pf *= 0.95;
  if (o.isGK) pf = 0.22;
  if (e.rng.chance(pf)) {
    callFoul(e, o, p, slide, front);
    return;
  }
  o.busyUntil = Math.max(o.busyUntil, w.time + 0.4 + e.rng.next() * 0.35);
  p.nextThink = Math.min(p.nextThink, w.time + 0.12);
}

// ---------------------------------------------------------------------------
// Kiper menghadapi tembakan
// ---------------------------------------------------------------------------

/** Keputusan kiper selama bola tembakan melayang: geser, bersiap, atau terbang. */
export function stepKeeper(e: MatchEngine): void {
  const w = e.w;
  const s = e.shot!;
  const t = w.teams[(1 - s.side) as Side];
  const gk = t.players[0]!;
  if (!gk.active || w.time < s.gkReactAt || s.gkMode === 'dive' || s.gkMode === 'beaten') return;
  if (w.time < gk.busyUntil) return;
  const b = w.ball;
  const sign = -t.dir as 1 | -1;
  // Bola sudah melewati kiper.
  if ((b.x - gk.x) * sign > 0.2) {
    s.gkMode = 'beaten';
    return;
  }
  const tr = traceToX(b, gk.x);
  if (!tr.goal) return;
  const err = lerp(0.34, 0.07, gk.a.reflexes * 0.6 + gk.a.positioning * 0.4);
  const y = tr.y + (s.gkMode === 'wait' ? e.rng.gauss(0, err) : 0);
  // Tembakan yang jelas melebar tidak dikejar sampai jatuh.
  const wide = Math.abs(y) > PITCH.GOAL_HALF_W + 1.1 + Math.abs(PITCH.HALF_L - Math.abs(gk.x)) * 0.12;
  const need = y - gk.y;
  const an = Math.abs(need);
  if (wide) {
    s.gkMode = 'stand';
    setTarget(gk, gk.x, clamp(y, -3.2, 3.2), 3.5);
    return;
  }
  if (an < 0.7) {
    s.gkMode = 'stand';
    setTarget(gk, gk.x, y, 3.2);
    if (gk.anim !== Anim.Catch && tr.t < 0.28) e.playAnim(gk, Anim.Catch);
    return;
  }
  const vDive = lerp(2.7, 4.35, gk.a.diving);
  const tNeed = 0.1 + Math.max(0, an - 1.0) / vDive;
  if (tr.t > tNeed + 0.14 && an > 0.9) {
    // Masih ada waktu: langkah kecil menutup jarak sebelum terbang.
    s.gkMode = 'stand';
    setTarget(gk, gk.x, y, 4.6);
    return;
  }
  const dir = need > 0 ? 1 : -1;
  s.gkMode = 'dive';
  s.gkSign = dir;
  s.gkZ = clamp(tr.z + e.rng.gauss(0, err * 0.6), 0.2, 2.3);
  gk.vy = dir * vDive * clamp(an / 1.7, 0.45, 1);
  gk.vx = sign * -0.4;
  gk.vz = s.gkZ > 1.3 ? 2.7 : s.gkZ > 0.7 ? 1.8 : 1.0;
  gk.z = 0.01;
  gk.busyUntil = w.time + 0.95;
  gk.facing = Math.atan2(b.y - gk.y, b.x - gk.x);
  // Kiri/kanan dari sudut pandang kiper yang menghadap lapangan.
  e.playAnim(gk, dir * t.dir > 0 ? Anim.DiveLeft : Anim.DiveRight);
}

/** Cek sentuhan kiper terhadap bola tembakan pada satu substep. true bila bola sudah dikuasai. */
export function keeperSubstep(e: MatchEngine): boolean {
  const s = e.shot;
  if (!s || s.touchedByKeeper) return false;
  const w = e.w;
  const t = w.teams[(1 - s.side) as Side];
  const gk = t.players[0]!;
  if (!gk.active || w.time < gk.noTouchUntil) return false;
  const b = w.ball;
  const dx = b.x - gk.x;
  if (Math.abs(dx) > 0.5) return false;
  const dy = b.y - gk.y;
  let stretch: number;
  if (s.gkMode === 'dive') {
    const along = dy * s.gkSign;
    const reach = 0.98 + (gk.sheet.heightCm - 185) * 0.006;
    if (along < -0.4 || along > reach || Math.abs(b.z - s.gkZ) > 0.8) return false;
    stretch = clamp01(along / reach);
  } else {
    const ready = w.time >= s.gkReactAt && s.gkMode !== 'beaten';
    const r = ready ? 0.8 : 0.34;
    if (Math.abs(dy) > r || b.z > (ready ? 2.5 : 1.85)) return false;
    stretch = clamp01(Math.abs(dy) / r) * 0.7;
  }
  s.touchedByKeeper = true;
  w.lastTouch = gk;
  e.lastPlayTouch = w.time;
  gk.noTouchUntil = w.time + 0.3;
  const sp = speedOf(b);
  const h = gk.a.handling;
  const pCatch = clamp(1.05 - (sp - 13) * 0.036 - stretch * 0.62 + (h - 0.5) * 0.5, 0.03, 0.96);
  const on = s.onTarget || s.deflected;
  if (e.rng.chance(pCatch)) {
    if (on) countSave(e, gk, s.by, s.xg, 'catch', s.penalty);
    e.playAnim(gk, s.gkMode === 'dive' ? (gk.anim as typeof Anim.DiveLeft) : Anim.Catch);
    if (s.gkMode === 'dive') gk.animTick = Math.min(gk.animTick, w.tick);
    e.gainControl(gk, 'catch');
    if (s.gkMode === 'dive') gk.busyUntil = w.time + 0.8;
    return true;
  }
  const out = dy !== 0 ? Math.sign(dy) : e.rng.chance(0.5) ? 1 : -1;
  if (stretch > 0.86 && e.rng.chance(0.62)) {
    // Ujung jari: arah hanya berubah sedikit, bola masih bisa masuk atau menjadi sepak pojok.
    const k = e.rng.range(0.55, 0.8);
    b.vx *= k;
    b.vy = b.vy * k + out * e.rng.range(1.5, 5);
    b.vz = b.vz * k + e.rng.range(-0.5, 2.6);
  } else {
    // Tepisan penuh ke samping. Bola di sudut gawang sering didorong melewati garis menjadi sepak pojok.
    const corner = Math.abs(b.y) > 1.7 && e.rng.chance(0.42 + 0.35 * stretch);
    const away = corner ? e.rng.range(-0.75, -0.35) : e.rng.range(0.1, 0.8);
    const v = clamp(sp * e.rng.range(0.28, 0.46), corner ? 6 : 4, 11);
    b.vx = t.dir * v * away;
    b.vy = (corner ? Math.sign(b.y) : out) * v * Math.sqrt(1 - Math.min(0.9, away * away));
    b.vz = e.rng.range(0.6, 3.4);
  }
  b.curl = 0;
  const still = traceToGoal(b, -t.dir as 1 | -1);
  if (!still.goal) {
    if (on) countSave(e, gk, s.by, s.xg, stretch > 0.7 ? 'fingertip' : 'parry', s.penalty);
    e.shot = null;
    e.pass = null;
  }
  e.retrack(gk);
  return false;
}

function countSave(e: MatchEngine, gk: SimPlayer, by: SimPlayer, xg: number, detail: string, penalty: boolean): void {
  e.st(gk).saves++;
  e.emit(penalty ? 'penalty_saved' : 'shot_saved', gk.side, gk, by, { value: xg, detail });
}

/** Tembakan membentur badan pemain bertahan. true bila lintasan berubah. */
export function stepBlocks(e: MatchEngine): boolean {
  const s = e.shot!;
  const w = e.w;
  const b = w.ball;
  if (b.z > 2.1) return false;
  for (const o of w.players) {
    if (!o.active || o === s.by || o.isGK || w.time < o.noTouchUntil) continue;
    const dx = b.x - o.x;
    const dy = b.y - o.y;
    const r = o.side === s.side ? 0.26 : 0.86;
    if (dx * dx + dy * dy > r * r) continue;
    const top = 1.72 + o.z + (e.restart?.type === 'freekick' ? 0.35 : 0);
    if (b.z > top) continue;
    const sp = speedOf(b);
    const hard = e.rng.chance(0.62);
    const ang = Math.atan2(dy, dx) + e.rng.gauss(0, 0.5);
    if (hard && e.rng.chance(0.55)) {
      // Membelok melebar: sering berakhir sepak pojok.
      const turn = (e.rng.chance(0.5) ? 1 : -1) * e.rng.range(0.55, 1.25);
      const dir = Math.atan2(b.vy, b.vx) + turn;
      const v = sp * e.rng.range(0.35, 0.6);
      b.vx = Math.cos(dir) * v;
      b.vy = Math.sin(dir) * v;
      b.vz = e.rng.range(0.5, 4);
    } else if (hard) {
      const v = sp * e.rng.range(0.22, 0.42);
      b.vx = Math.cos(ang) * v;
      b.vy = Math.sin(ang) * v;
      b.vz = e.rng.range(0, 3.4);
    } else {
      // Defleksi tipis.
      const k = e.rng.range(0.6, 0.85);
      const n = e.rng.gauss(0, 0.22);
      const c = Math.cos(n);
      const sn = Math.sin(n);
      const vx = b.vx * c - b.vy * sn;
      b.vy = (b.vx * sn + b.vy * c) * k;
      b.vx = vx * k;
      b.vz += e.rng.range(0, 2.2);
    }
    b.curl = 0;
    o.noTouchUntil = w.time + 0.3;
    w.lastTouch = o;
    e.lastPlayTouch = w.time;
    s.deflected = true;
    if (o.side !== s.side) {
      const still = traceToGoal(b, w.teams[s.side].dir);
      if (!still.goal) {
        e.st(o).blocks++;
        e.teamStats[s.side].shotsBlocked++;
        if (s.onTarget) {
          e.teamStats[s.side].shotsOnTarget--;
          e.st(s.by).shotsOnTarget--;
        }
        e.emit('shot_blocked', o.side, o, s.by, { value: s.xg });
        e.shot = null;
      } else {
        // Bola berbelok tapi masih mengarah ke gawang: kiper harus bereaksi ulang.
        s.gkReactAt = w.time + 0.2;
        if (s.gkMode === 'stand') s.gkMode = 'wait';
      }
    }
    e.retrack(o);
    return true;
  }
  return false;
}

/** Umpan silang yang baru dilepas bisa membentur kaki bek yang menutup di depan pengumpan. */
export function blockCross(e: MatchEngine): boolean {
  const w = e.w;
  const ps = e.pass!;
  const b = w.ball;
  if (w.time - ps.at > 0.3 || b.z > 1.9) return false;
  for (const o of w.players) {
    if (!o.active || o.side === ps.by.side || o.isGK || w.time < o.noTouchUntil) continue;
    const dx = b.x - o.x;
    const dy = b.y - o.y;
    if (dx * dx + dy * dy > 0.6) continue;
    o.noTouchUntil = w.time + 0.35;
    if (!e.rng.chance(0.5 + 0.25 * o.a.positioning)) continue;
    const sp = speedOf(b);
    const v = sp * e.rng.range(0.25, 0.55);
    // Pantulan cenderung melebar: lemparan ke dalam atau sepak pojok.
    const t = w.teams[o.side];
    const wide = Math.sign(b.y || 1);
    const ang = Math.atan2(wide * e.rng.range(0.15, 0.8), -t.dir * e.rng.range(-0.25, 1));
    b.vx = Math.cos(ang) * v;
    b.vy = Math.sin(ang) * v;
    b.vz = e.rng.range(0.5, 3.5);
    b.curl = 0;
    e.st(o).blocks++;
    e.st(ps.by).possessionLost++;
    w.lastTouch = o;
    e.lastPlayTouch = w.time;
    e.pass = null;
    w.receiver = null;
    e.retrack(o);
    e.emit('shot_blocked', o.side, o, ps.by, { detail: 'cross' });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Bola lepas: kontrol, intersep, duel udara
// ---------------------------------------------------------------------------

export function touchFreeBall(e: MatchEngine, px: number, py: number, pz: number): void {
  const w = e.w;
  const b = w.ball;
  if (b.z > 2.85 && pz > 2.85) return;
  // Tembakan kencang hanya bisa dihentikan lewat blok badan atau penyelamatan kiper.
  if (e.shot && speedOf(b) > 11) return;
  const sinceKick = w.time - w.kickAt;
  let bestP: SimPlayer | null = null;
  let bestS = 1e9;
  const air: SimPlayer[] = [];
  for (const p of w.players) {
    if (!p.active || w.time < p.noTouchUntil) continue;
    if (w.time < p.busyUntil && p.anim !== Anim.Poke) continue;
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    if (dx * dx + dy * dy > 9) continue;
    const ps = pointSegment(p.x, p.y, px, py, b.x, b.y);
    const z = pz + (b.z - pz) * ps.t;
    const hands = p.isGK && inOwnBox(e, p);
    if (hands && z < 2.65 && ps.d < 1.25) {
      if (keeperClaim(e, p, z)) return;
      continue;
    }
    const reachZ = 1.72 + 0.62 * p.a.jumping + (p.sheet.heightCm - 180) * 0.008;
    if (z > 1.22) {
      if (z < reachZ && ps.d < 0.9) air.push(p);
      continue;
    }
    if (ps.d > 0.98) continue;
    // Belum sadar bola datang.
    if (p !== w.receiver && sinceKick < p.react * 1.05 && w.kicker !== null && w.kicker.side !== p.side) continue;
    let s = ps.d;
    if (p === w.receiver) s -= 0.18;
    if (p === w.teams[p.side].chaser) s -= 0.12;
    s -= 0.16 * p.a.anticipation;
    if (s < bestS) {
      bestS = s;
      bestP = p;
    }
  }
  if (air.length > 0) {
    aerial(e, air);
    return;
  }
  if (bestP) groundTouch(e, bestP);
}

function groundTouch(e: MatchEngine, p: SimPlayer): void {
  const w = e.w;
  const b = w.ball;
  const rvx = b.vx - p.vx;
  const rvy = b.vy - p.vy;
  const rel = Math.sqrt(rvx * rvx + rvy * rvy);
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  const foe = w.kicker !== null && w.kicker.side !== p.side && e.pass !== null;

  if (foe) {
    // Memotong umpan lawan: makin kencang bola, makin sulit.
    const d = dist(p.x, p.y, b.x, b.y);
    const pt = clamp(0.84 - d * 0.44 - (sp - 9) * 0.042 + (p.a.anticipation - 0.5) * 0.5, 0.05, 0.92);
    if (!e.rng.chance(pt)) {
      p.noTouchUntil = w.time + 0.3;
      return;
    }
  }

  // Peluang tembakan langsung dari umpan matang.
  if (!foe && e.pass && e.pass.by !== p && e.pass.by.side === p.side && !e.pass.offside.includes(p) && b.z < 1.15) {
    const plan = firstTimeShot(w, p, false);
    if (plan && (sp > 5 || pressureOn(w, p) > 0.45) && e.rng.chance(0.3 + 0.45 * plan.pGoal + 0.2 * p.a.composure)) {
      creditPass(e, p);
      w.possSide = p.side;
      e.playAnim(p, Anim.Kick);
      launchShot(e, p, plan.y, plan.z, plan.power * 0.95, plan.curl, { firstTime: true });
      return;
    }
  }

  const press = pressureOn(w, p);
  const ft = p.a.firstTouch;
  let pClean = 1.02 - Math.max(0, rel - 8.5) * lerp(0.05, 0.022, ft) - press * 0.16 * (1.3 - ft) - Math.max(0, b.z - 0.35) * lerp(0.26, 0.1, ft);
  if (foe) pClean -= 0.16;
  pClean = clamp(pClean + (ft - 0.55) * 0.14, 0.2, 0.985);
  if (e.rng.chance(pClean)) {
    e.playAnim(p, Anim.Control);
    e.gainControl(p);
    return;
  }
  // Kontrol buruk: bola memantul dari kaki dan bisa diperebutkan.
  const was = e.pass;
  if (was && was.offside.includes(p)) {
    e.gainControl(p);
    return;
  }
  if (was && was.by !== p) {
    if (was.by.side === p.side) creditPass(e, p);
    else {
      e.st(was.by).possessionLost++;
      e.st(p).interceptions++;
      e.emit('interception', p.side, p, was.by, { detail: 'loose' });
      e.pass = null;
    }
  }
  const ang = Math.atan2(b.vy, b.vx) + e.rng.gauss(0, foe ? 1.0 : 0.65);
  const v = clamp(rel * e.rng.range(0.2, 0.42), 1.6, 6.5);
  b.vx = Math.cos(ang) * v + p.vx * 0.55;
  b.vy = Math.sin(ang) * v + p.vy * 0.55;
  b.vz = b.z > 0.4 ? e.rng.range(0, 1.6) : 0;
  b.curl = 0;
  e.st(p).touches++;
  w.lastTouch = p;
  w.receiver = null;
  e.lastPlayTouch = w.time;
  p.noTouchUntil = w.time + 0.3;
  e.playAnim(p, Anim.Control);
  e.retrack(p);
  if (!foe) e.emit('bad_touch', p.side, p, null, { detail: 'control' });
}

/** Umpan dianggap sampai walau penerima langsung menendang atau gagal mengontrol. */
function creditPass(e: MatchEngine, p: SimPlayer): void {
  const ps = e.pass;
  if (!ps || ps.by === p || ps.by.side !== p.side) return;
  const s = e.st(ps.by);
  s.passesCompleted++;
  if (ps.kind === 'cross') s.crossesCompleted++;
  e.lastPass = { from: ps.by, to: p, at: e.w.time };
  e.pass = null;
}

function aerial(e: MatchEngine, cands: SimPlayer[]): void {
  const w = e.w;
  const b = w.ball;
  let win = cands[0]!;
  let ws = -99;
  const contested = cands.some((c) => c.side !== cands[0]!.side);
  for (const p of cands) {
    const s = p.a.jumping * 0.34 + p.a.heading * 0.34 + p.a.strength * 0.16 + (p.sheet.heightCm - 170) * 0.012 +
      (p === w.receiver ? 0.12 : 0) - dist(p.x, p.y, b.x, b.y) * 0.22 + e.rng.gauss(0, 0.2) +
      // Bek di kotaknya sendiri menghadap bola dan melompat lebih dulu; penyerang harus mengejar bola dari belakangnya.
      (p.x * w.teams[p.side].dir < -(PITCH.HALF_L - PITCH.BOX_DEPTH) ? 0.1 : 0);
    if (contested) e.st(p).aerials++;
    if (s > ws) {
      ws = s;
      win = p;
    }
  }
  for (const p of cands) {
    if (p !== win) p.noTouchUntil = w.time + 0.35;
    p.vz = b.z > 1.75 ? 2.6 : 1.2;
    p.z = Math.max(p.z, 0.01);
    e.playAnim(p, Anim.Header);
  }
  if (contested) {
    e.st(win).aerialsWon++;
    // Tarikan kaus atau dorongan saat duel udara di kotak penalti sesekali berujung penalti.
    const att = cands.find((c) => c.x * w.teams[c.side].dir > PITCH.HALF_L - PITCH.BOX_DEPTH + 0.5 && Math.abs(c.y) < PITCH.BOX_HALF_W - 0.5);
    const def = att ? cands.find((c) => c.side !== att.side && !c.isGK) : undefined;
    if (att && def && win !== att && e.rng.chance(0.045 + 0.03 * (1 - def.a.positioning))) {
      callFoul(e, def, att, false, 1);
      return;
    }
  }
  header(e, win);
}

function header(e: MatchEngine, p: SimPlayer): void {
  const w = e.w;
  const b = w.ball;
  const t = w.teams[p.side];
  const ps = e.pass;
  if (ps && ps.by !== p && ps.offside.includes(p)) {
    e.gainControl(p);
    return;
  }
  const x = p.x * t.dir;
  const foe = ps !== null && ps.by.side !== p.side;

  // Kontrol dada bila sendirian dan bola tidak terlalu tinggi.
  if (b.z < 1.55 && pressureOn(w, p) < 0.35 && e.rng.chance(0.45 + 0.45 * p.a.firstTouch)) {
    e.gainControl(p);
    return;
  }
  if (!foe) {
    const plan = firstTimeShot(w, p, true);
    if (plan) {
      creditPass(e, p);
      w.possSide = p.side;
      launchShot(e, p, plan.y, plan.z, plan.power, 0, { header: true, firstTime: true });
      return;
    }
  }
  if (foe) {
    e.st(ps.by).possessionLost++;
    e.pass = null;
  } else creditPass(e, p);

  if (x < -28) {
    // Sundulan sapuan dari area sendiri. Di bawah tekanan dekat garis, sebagian dibuang ke belakang.
    const y = clamp(p.y + (p.y >= 0 ? 1 : -1) * e.rng.range(4, 14), -33, 33);
    const d = e.rng.range(12, 24);
    const behind = x < -40.5 && Math.abs(p.y) > 1.5 && e.rng.chance(0.46 + 0.35 * pressureOn(w, p));
    const ang = behind ? Math.atan2(Math.sign(p.y) * 1.1, -t.dir) : Math.atan2(y - b.y, t.dir * 18) + e.rng.gauss(0, 0.3);
    const s = solveLoft(d, 3, 0);
    b.vx = Math.cos(ang) * s.speed * Math.cos(s.angle);
    b.vy = Math.sin(ang) * s.speed * Math.cos(s.angle);
    b.vz = s.speed * Math.sin(s.angle) * 0.8;
    e.st(p).clearances++;
    b.curl = 0;
    w.possSide = p.side;
    e.release(p, 0.35);
    w.receiver = null;
    e.emit('clearance', p.side, p, null, { detail: 'header' });
    return;
  }
  // Sundulan ke rekan terdekat, akurasi tergantung heading.
  let target: SimPlayer | null = null;
  let bs = -99;
  for (const q of t.players) {
    if (q === p || !q.active || q.isGK) continue;
    const d = dist(q.x, q.y, p.x, p.y);
    if (d < 3 || d > 20) continue;
    const s = -Math.abs(d - 9) * 0.1 + (q.x * t.dir - x) * 0.03 + e.rng.next() * 0.6;
    if (s > bs) {
      bs = s;
      target = q;
    }
  }
  const tx = target ? target.x + target.vx * 0.5 : p.x + t.dir * 9;
  const ty = target ? target.y + target.vy * 0.5 : p.y;
  const d = Math.max(4, dist(tx, ty, b.x, b.y));
  const ang = Math.atan2(ty - b.y, tx - b.x) + e.rng.gauss(0, lerp(0.42, 0.14, p.a.heading));
  const v = clamp(d * 0.95, 6, 13);
  b.vx = Math.cos(ang) * v;
  b.vy = Math.sin(ang) * v;
  b.vz = 1.2;
  b.curl = 0;
  e.st(p).passes++;
  w.possSide = p.side;
  const changed = foe;
  e.release(p, 0.35);
  w.receiver = target;
  e.pass = { by: p, target, kind: 'ground', at: w.time, x0: b.x, y0: b.y, tx, ty, offside: [] };
  if (changed) {
    e.lastPass = null;
    e.st(p).recoveries++;
    w.teams[p.side].wonAt = w.time;
    w.teams[(1 - p.side) as Side].lostAt = w.time;
  }
}

/** Kiper mengambil bola lepas atau umpan silang dengan tangan. */
function keeperClaim(e: MatchEngine, gk: SimPlayer, z: number): boolean {
  const w = e.w;
  const b = w.ball;
  // Operan rekan setim di tanah dimainkan dengan kaki.
  if (e.pass && e.pass.by.side === gk.side && z < 0.8) {
    e.gainControl(gk);
    return true;
  }
  let crowd = 0;
  for (const o of w.players) if (o.side !== gk.side && o.active && dist(o.x, o.y, gk.x, gk.y) < 1.9) crowd++;
  const sp = speedOf(b);
  const p = clamp(0.98 + (gk.a.handling - 0.5) * 0.3 - crowd * 0.1 - Math.max(0, sp - 12) * 0.025 - Math.max(0, z - 2) * 0.2, 0.25, 0.99);
  const wasPass = e.pass;
  if (e.rng.chance(p)) {
    e.playAnim(gk, Anim.Catch);
    if (z > 1.8) {
      gk.vz = 2.4;
      gk.z = 0.01;
    }
    if (wasPass && wasPass.by.side !== gk.side && z > 1.2) e.emit('claim', gk.side, gk, wasPass.by);
    e.gainControl(gk, 'catch');
    return true;
  }
  // Tinju atau lepas dari pelukan.
  const t = w.teams[gk.side];
  const ang = Math.atan2(b.y - gk.y + e.rng.gauss(0, 1), t.dir * 2);
  const v = z > 1.4 ? e.rng.range(8, 13) : e.rng.range(3, 6);
  b.vx = Math.cos(ang) * v;
  b.vy = Math.sin(ang) * v;
  b.vz = z > 1.4 ? e.rng.range(3, 5) : e.rng.range(0, 1.5);
  b.z = Math.max(b.z, BALL_R);
  b.curl = 0;
  if (wasPass && wasPass.by.side !== gk.side) e.st(wasPass.by).possessionLost++;
  e.pass = null;
  w.lastTouch = gk;
  e.lastPlayTouch = w.time;
  gk.noTouchUntil = w.time + 0.45;
  e.retrack(gk);
  e.emit('claim', gk.side, gk, null, { detail: z > 1.4 ? 'punch' : 'spill' });
  return true;
}
