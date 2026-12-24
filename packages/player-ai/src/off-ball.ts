import { clamp, dist, lerp, PITCH, pointSegment, smoothstep } from '@nfc/shared';
import type { SimPlayer, SimTeam, World } from './types.ts';
import { nearestOpponent, pitchValue, pressureOn, setJob, setTarget } from './util.ts';

/** Kecepatan yang pantas untuk jarak dan urgensi tertentu. */
function paceFor(p: SimPlayer, d: number, urgent: boolean): number {
  if (urgent) return d > 1.5 ? p.vmax : p.vmax * 0.6;
  if (d > 14) return p.vmax * 0.86;
  if (d > 7) return p.vmax * 0.68;
  if (d > 2.5) return p.vmax * 0.5;
  return 1.7;
}

function goTo(w: World, t: SimTeam, p: SimPlayer, tsx: number, tsy: number, urgent: boolean, job: SimPlayer['job']): void {
  const x = tsx * t.dir;
  const y = tsy * t.dir;
  const d = dist(p.x, p.y, x, y);
  setJob(w, p, job);
  setTarget(p, x, y, paceFor(p, d, urgent));
}

/** Seberapa terbuka jalur umpan dari A ke B, 0..1. */
function laneOpen(w: World, side: number, ax: number, ay: number, bx: number, by: number): number {
  let open = 1;
  const l = dist(ax, ay, bx, by);
  for (let i = 0; i < 22; i++) {
    const o = w.players[i]!;
    if (o.side === side || !o.active) continue;
    const { d, t } = pointSegment(o.x, o.y, ax, ay, bx, by);
    if (t < 0.05) continue;
    const need = 1.1 + 0.13 * l * t;
    if (d < need) open = Math.min(open, d / need);
  }
  return open;
}

const OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0], [4.5, 0], [-4.5, 0], [0, 4.5], [0, -4.5], [3.5, 5.5], [3.5, -5.5], [-3.5, 5.5], [-3.5, -5.5], [8, 0],
];

/** Cari titik terbuka di sekitar posisi dasar: jalur umpan bersih, ruang, dan tidak menumpuk teman. */
function findPocket(w: World, t: SimTeam, p: SimPlayer, bx: number, by: number, spread: number): { x: number; y: number } {
  const c = w.owner ?? w.receiver;
  const ox = c ? c.x : w.ball.x;
  const oy = c ? c.y : w.ball.y;
  let bestS = -99;
  let rx = bx;
  let ry = by;
  for (let k = 0; k <= OFFSETS.length; k++) {
    let tx: number;
    let ty: number;
    if (k === OFFSETS.length) {
      // Pilihan bertahan di tempat mencegah pemain bolak-balik tanpa alasan.
      tx = p.x * t.dir;
      ty = p.y * t.dir;
      if (dist(tx, ty, bx, by) > 9) continue;
    } else {
      tx = bx + OFFSETS[k]![0] * spread;
      ty = by + OFFSETS[k]![1] * spread;
    }
    if (Math.abs(ty) > PITCH.HALF_W - 1.2 || tx > PITCH.HALF_L - 3) continue;
    if (tx > t.offsideX - 0.4) tx = Math.max(t.offsideX - 0.4, w.ball.x * t.dir - 0.5);
    const wx = tx * t.dir;
    const wy = ty * t.dir;
    const lane = c ? laneOpen(w, p.side, ox, oy, wx, wy) : 0.6;
    const space = Math.min(9, nearestOpponent(w, p.side, wx, wy)) / 9;
    const dc = dist(wx, wy, ox, oy);
    let mate = 20;
    for (const q of t.players) {
      if (q === p || !q.active || q.isGK) continue;
      const d = dist(q.tx, q.ty, wx, wy);
      if (d < mate) mate = d;
    }
    let s = lane * 0.75 + space * 0.8 + pitchValue(tx, ty) * 1.7;
    s -= dist(tx, ty, bx, by) * 0.05;
    s -= dist(wx, wy, p.x, p.y) * 0.012;
    if (mate < 8) s -= (8 - mate) * 0.11;
    if (dc < 6.5) s -= (6.5 - dc) * 0.16;
    if (s > bestS) {
      bestS = s;
      rx = tx;
      ry = ty;
    }
  }
  return { x: rx, y: ry };
}

/** Celah terlebar antar bek di sekitar pemain, untuk lari ke belakang garis. */
function findChannel(w: World, t: SimTeam, p: SimPlayer): { y: number; gap: number } {
  const py = p.y * t.dir;
  const opp = w.teams[(1 - t.side) as 0 | 1]!;
  let bestY = py;
  let bestS = -99;
  let bestGap = 0;
  for (let k = -3; k <= 3; k++) {
    let y = py + k * 4;
    // Makin dekat gawang, lari makin mengarah ke dalam.
    y *= 0.82;
    if (Math.abs(y) > 27) continue;
    let gap = 12;
    for (const o of opp.players) {
      if (!o.active || o.isGK) continue;
      const ox = o.x * t.dir;
      if (ox < t.offsideX - 9) continue;
      gap = Math.min(gap, Math.abs(o.y * t.dir - y));
    }
    const s = gap * 0.32 - Math.abs(y) * 0.035 - Math.abs(y - py) * 0.05;
    if (s > bestS) {
      bestS = s;
      bestY = y;
      bestGap = gap;
    }
  }
  return { y: bestY, gap: bestGap };
}

function maybeStartRun(w: World, t: SimTeam, p: SimPlayer): void {
  if (w.time < p.nextRunCheck) return;
  p.nextRunCheck = w.time + 0.3 + w.rng.next() * 0.35;
  const c = w.owner;
  if (!c || c === p || c.side !== p.side) return;
  const px = p.x * t.dir;
  const py = p.y * t.dir;
  const cx = c.x * t.dir;
  const cy = c.y * t.dir;
  const forward = Math.cos(c.facing) * t.dir > -0.15;
  let runners = 0;
  for (const q of t.players) if (q.runUntil > w.time) runners++;
  const cap = cx > 14 || t.mentality > 0.4 ? 3 : 2;
  if (runners >= cap) return;

  const s = p.slot;
  const wideBack = s.pos === 'LB' || s.pos === 'RB';
  if (wideBack) {
    // Overlap di luar sayap, atau underlap bila sayap menempel garis.
    const same = Math.sign(cy || 1) === Math.sign(s.y);
    const d = dist(px, py, cx, cy);
    if (!same || cx < -12 || d > 24 || px > cx + 3 || Math.abs(cy) < 9) return;
    if (!w.rng.chance((0.12 + 0.38 * t.params.support + 0.15 * Math.max(0, t.mentality)) * (0.5 + 0.5 * p.stamina))) return;
    const hugging = Math.abs(cy) > 26;
    p.runX = clamp(cx + 13, -20, 46) * t.dir;
    p.runY = (hugging ? Math.sign(s.y) * 17 : Math.sign(s.y) * 30.5) * t.dir;
    p.runUntil = w.time + 2.4;
    setJob(w, p, hugging ? 'underlap' : 'overlap');
    return;
  }
  if (s.depthAtt < 0.5 || !forward) return;
  if (px > t.offsideX + 0.2) return;
  const room = PITCH.HALF_L - t.offsideX;
  if (room < 7.5) return;
  const ahead = px - cx;
  if (ahead < -9 || ahead > 42) return;
  if (t.offsideX - px > 13) return;
  if (pressureOn(w, c) > 0.85) return;
  const roleRate = s.pos === 'ST' ? 1.25 : s.pos === 'LW' || s.pos === 'RW' ? 1.1 : s.pos === 'CAM' ? 0.8 : 0.42;
  // Di sepertiga akhir, lari ke belakang bek adalah cara utama membongkar pertahanan rapat.
  const third = smoothstep(8, 26, cx) * 0.22 + (w.time - t.wonAt < 3.5 ? 0.3 : 0);
  const rate = (0.14 + 0.24 * t.params.direct + 0.18 * p.a.anticipation + 0.12 * p.a.workRate + 0.12 * Math.max(0, t.mentality) + third) * roleRate;
  if (!w.rng.chance(rate * (0.45 + 0.55 * p.stamina))) return;
  const ch = findChannel(w, t, p);
  if (ch.gap < 1.5) return;
  p.runX = Math.min(t.offsideX + 15, 47) * t.dir;
  p.runY = ch.y * t.dir;
  p.runUntil = w.time + 1.5 + w.rng.next() * 0.7;
  setJob(w, p, 'run');
}

/** Titik serang di kotak penalti saat bola ada di sisi lapangan. */
function boxSpot(p: SimPlayer, t: SimTeam, by: number, wob: number): { x: number; y: number } | null {
  const sgn = by >= 0 ? 1 : -1;
  const pos = p.slot.pos;
  if (pos === 'ST') {
    const second = p.slot.label === 'RST';
    return second ? { x: 45.2 + wob, y: -sgn * 5.2 } : { x: 46.4 + wob, y: sgn * 1.4 };
  }
  if (pos === 'LW' || pos === 'RW') {
    const mine = Math.sign(p.slot.y) === sgn;
    return mine ? null : { x: 45 + wob, y: -sgn * 7.4 };
  }
  if (pos === 'CAM') return { x: 41 + wob, y: sgn * 0.5 };
  if (pos === 'CM' && (p.slot.label === 'RCM' || t.mentality > 0.3 || Math.sign(p.slot.y) !== sgn)) return { x: 38 + wob, y: -sgn * 4.5 };
  return null;
}

/** Pergerakan tanpa bola saat tim menguasai bola. */
export function moveInAttack(w: World, t: SimTeam, p: SimPlayer): void {
  const bx = w.ball.x * t.dir;
  const by = w.ball.y * t.dir;
  const s = p.slot;
  const since = w.time - t.wonAt;
  p.watchBall = true;

  if (p.runUntil > w.time) {
    const px = p.x * t.dir;
    // Pelari yang sudah offside dan belum diumpan harus kembali.
    const passPlayed = w.receiver === p || (!w.owner && w.time - w.kickAt < 2.5);
    if (px > t.offsideX + 1.6 && !passPlayed && w.owner !== null && w.owner.side === p.side) {
      p.runUntil = 0;
    } else {
      setTarget(p, p.runX, p.runY, p.vmax);
      p.watchBall = false;
      return;
    }
  }
  maybeStartRun(w, t, p);
  if (p.runUntil > w.time) {
    setTarget(p, p.runX, p.runY, p.vmax);
    p.watchBall = false;
    return;
  }

  if (p.sup > 0) {
    const pk = findPocket(w, t, p, p.supX, p.supY, 0.7);
    const d = dist(p.x * t.dir, p.y * t.dir, pk.x, pk.y);
    goTo(w, t, p, pk.x, pk.y, d > 6, 'support');
    if (d > 9) p.watchBall = false;
    return;
  }

  // Bola di sisi lapangan area serang: isi kotak penalti lebih awal agar siap saat umpan silang datang.
  if (bx > 15 && Math.abs(by) > 10.5) {
    const wob = Math.sin(w.time * 1.7 + p.idx * 2.1) * 1.3;
    const spot = boxSpot(p, t, by, wob);
    if (spot) {
      // Setelah bola dikirim, garis offside tidak lagi menahan pelari.
      const flying = !w.owner && w.time - w.kickAt < 2.6;
      const limit = flying ? 48 : Math.max(t.offsideX - 0.3, bx - 0.4);
      const d = dist(p.x * t.dir, p.y * t.dir, spot.x, spot.y);
      if (d < 9) {
        // Sudah di kotak: lepaskan diri dari penjaga dengan mencari celah terdekat.
        const pk = findPocket(w, t, p, Math.min(spot.x, limit), spot.y, 0.75);
        goTo(w, t, p, Math.min(pk.x, limit), pk.y, dist(p.x * t.dir, p.y * t.dir, pk.x, pk.y) > 1.8, 'box');
      } else goTo(w, t, p, Math.min(spot.x, limit), spot.y, true, 'box');
      return;
    }
  }

  let depth = s.depthAtt;
  const ballSide = Math.sign(by || 1) === Math.sign(s.y);
  if (s.pos === 'LB' || s.pos === 'RB') depth += (ballSide ? 0.2 : -0.18) * (0.4 + t.params.support);
  if (t.mentality > 0.35) depth += 0.12 * t.mentality * (s.depthAtt > 0.2 ? 1 : 0.4);
  let x = lerp(t.lineX, t.frontX, clamp(depth, 0, 1));
  let y = s.y * t.params.width + by * (Math.abs(s.y) > 18 ? 0.06 : 0.24);
  // Sayap sisi jauh masuk ke dalam saat bola di sepertiga akhir.
  if ((s.pos === 'LW' || s.pos === 'RW') && !ballSide && bx > 18) y *= 0.62;
  if (Math.abs(s.y) > 18 && bx < -10) y = s.y * 1.08;
  y = clamp(y, -31.5, 31.5);
  if (s.pos === 'CB' && bx < -30) {
    // Build-up: bek tengah melebar di sisi kotak penalti.
    x = Math.max(x, -43);
    y = s.y * 1.55;
  }

  if (s.depthAtt > 0.12) {
    const pocket = findPocket(w, t, p, x, y, 1);
    x = pocket.x;
    y = pocket.y;
  }
  const d = dist(p.x * t.dir, p.y * t.dir, x, y);
  // Transisi menyerang: pemain depan langsung sprint.
  const burst = since < 4.5 && p.x * t.dir < x - 5 && s.depthAtt > 0.45;
  goTo(w, t, p, x, y, burst || (d > 16 && s.depthAtt > 0.7), 'shape');
  if (burst || d > 9) p.watchBall = false;
}

/** Pergerakan tanpa bola saat lawan menguasai bola. */
export function moveInDefence(w: World, t: SimTeam, p: SimPlayer): void {
  const bx = w.ball.x * t.dir;
  const by = w.ball.y * t.dir;
  const s = p.slot;
  const px = p.x * t.dir;
  const py = p.y * t.dir;
  p.runUntil = 0;
  p.watchBall = true;
  const carrier = w.owner && w.owner.side !== p.side ? w.owner : null;

  // Kesalahan manusiawi: bek sesekali terpaku melihat bola dan lupa penjagaannya.
  if (p !== t.presser && w.time < p.lapseUntil) return;
  if (w.time >= p.nextLapse) {
    p.nextLapse = w.time + 2.2 + w.rng.next() * 2.4;
    const focus = p.a.positioning * 0.45 + p.a.anticipation * 0.35 + p.a.decisions * 0.2;
    const slip = lerp(0.5, 0.12, focus) * (1.35 - 0.5 * p.stamina);
    if (p !== t.presser && w.rng.chance(slip)) {
      p.lapseUntil = w.time + 0.7 + w.rng.next() * 0.9;
      return;
    }
  }
  const zx = lerp(t.lineX, t.frontX, s.depthDef);
  const squeeze = lerp(0.76, 0.6, smoothstep(5, -32, bx));
  const zy = clamp(s.y * squeeze * t.params.width + by * 0.42, -31, 31);

  const pressLimit = lerp(-14, 44, t.params.press) + t.mentality * 14;
  const pressing = bx < pressLimit || w.time - t.lostAt < 2.6 + 2 * t.params.press;

  if (p === t.presser && carrier) {
    pressCarrier(w, t, p, carrier, pressing);
    return;
  }
  if (p === t.second && carrier) {
    const cx = carrier.x * t.dir;
    const cy = carrier.y * t.dir;
    const d = dist(px, py, cx, cy);
    const twoMan = (t.params.press > 0.7 && pressing) || bx < -33;
    if (twoMan && d < 13) {
      // Orang kedua menutup jalan ke tengah.
      const inside = cy > 0 ? -1 : 1;
      goTo(w, t, p, cx - 1.6, cy + inside * 1.7, d > 3, 'press');
      return;
    }
    // Melapis di belakang penekan pertama, di antara bola dan gawang.
    const gx = -PITCH.HALF_L - cx;
    const gy = -cy;
    const gl = Math.sqrt(gx * gx + gy * gy) || 1;
    const back = clamp(5.5, 0, gl * 0.5);
    goTo(w, t, p, cx + (gx / gl) * back, cy + (gy / gl) * back, d > 9, 'cover');
    return;
  }

  let x = zx;
  let y = zy;
  let urgent = false;
  let job: SimPlayer['job'] = 'shape';
  const m = p.marking;
  if (m) {
    const ax = m.x * t.dir + m.vx * t.dir * 0.25;
    const ay = m.y * t.dir + m.vy * t.dir * 0.25;
    const danger = smoothstep(4, -34, ax);
    const gap = lerp(4.6, 2.1, danger);
    const gx = -PITCH.HALF_L - ax;
    const gy = -ay;
    const gl = Math.sqrt(gx * gx + gy * gy) || 1;
    // Sisi gawang dari penyerang, sedikit condong ke bola agar bisa memotong umpan.
    let mx = ax + (gx / gl) * gap;
    const my = ay + (gy / gl) * gap + clamp(by - ay, -1, 1) * 0.6 * danger;
    // Lari ke belakang garis baru disadari setelah jeda reaksi.
    const seen = w.time - m.jobSince > 0.22 + 0.4 * (1 - p.a.anticipation);
    const runner = (m.runUntil > w.time && seen) || (m.vx * t.dir < -5.5 && ax < zx + 6);
    const backLine = s.depthDef < 0.16;
    let wgt = lerp(0.3, 0.72, danger);
    if (runner) wgt = Math.max(wgt, 0.8);
    if (backLine && !runner && ax > t.lineX + 7) wgt *= 0.45;
    if (backLine && !runner) mx = Math.max(mx, t.lineX - 1);
    x = lerp(zx, mx, wgt);
    y = lerp(zy, my, wgt);
    urgent = runner && dist(px, py, x, y) > 1.6;
    job = 'mark';
  }
  // Berada di depan bola setelah kehilangan penguasaan: kembali ke bentuk secepatnya.
  const behind = px - x;
  if (behind > 7 && px > bx - 4) {
    urgent = s.depthDef < 0.6 || p.a.workRate > 0.45 || bx < -12;
    job = 'recover';
    if (urgent) p.watchBall = false;
  }
  goTo(w, t, p, x, y, urgent, job);
  if (behind > 12) p.watchBall = false;
}

function pressCarrier(w: World, t: SimTeam, p: SimPlayer, c: SimPlayer, pressing: boolean): void {
  const lead = clamp(dist(p.x, p.y, c.x, c.y) / 9, 0.05, 0.75);
  const cx = (c.x + c.vx * lead) * t.dir;
  const cy = (c.y + c.vy * lead) * t.dir;
  const px = p.x * t.dir;
  const py = p.y * t.dir;
  const d = dist(px, py, cx, cy);
  const gx = -PITCH.HALF_L - cx;
  const gy = -cy;
  const gl = Math.sqrt(gx * gx + gy * gy) || 1;
  // Blok rendah hanya membayangi sampai bola masuk zona tekan.
  const stand = pressing ? (d > 4 ? 0.7 : 0.35) : 6.5;
  const x = cx + (gx / gl) * stand;
  const y = cy + (gy / gl) * stand;
  setJob(w, p, 'press');
  const dd = dist(px, py, x, y);
  const pace = pressing ? (dd > 2.2 ? p.vmax : Math.max(3.4, c.speed + 1.6)) : paceFor(p, dd, false);
  setTarget(p, x * t.dir, y * t.dir, Math.min(pace, p.vmax));
  p.watchBall = d < 7;
}

/** Bola lepas: pengejar menuju titik temu, sisanya menjaga bentuk sesuai tim yang diunggulkan. */
export function moveForLooseBall(w: World, t: SimTeam, p: SimPlayer): void {
  const opp = w.teams[(1 - t.side) as 0 | 1]!;
  if (p === t.chaser || p === w.receiver) {
    const mine = p === t.chaser || p.tBall < (t.chaser?.tBall ?? 99) + 0.5;
    if (mine) {
      const d = dist(p.x, p.y, p.ix, p.iy);
      setJob(w, p, p === w.receiver ? 'receive' : 'chase');
      // Datang lebih cepat dari bola: perlambat agar siap mengontrol.
      const early = p.tBall > 0.45 && d / p.vmax < p.tBall * 0.55 && (opp.chaser?.tBall ?? 99) > p.tBall + 0.5;
      setTarget(p, p.ix, p.iy, early ? Math.max(2.4, (d / Math.max(0.3, p.tBall)) * 1.15) : p.vmax);
      p.watchBall = d < 6;
      return;
    }
  }
  if (w.possSide === t.side) {
    moveInAttack(w, t, p);
    return;
  }
  // Pemain bertahan terdekat ke titik terima lawan menyiapkan tekanan.
  const rec = opp.chaser;
  if (p === t.presser && rec && p !== t.chaser) {
    const gx = -PITCH.HALF_L * t.dir - rec.ix;
    const gy = -rec.iy;
    const gl = Math.sqrt(gx * gx + gy * gy) || 1;
    setJob(w, p, 'press');
    setTarget(p, rec.ix + (gx / gl) * 1.3, rec.iy + (gy / gl) * 1.3, p.vmax);
    p.watchBall = true;
    return;
  }
  moveInDefence(w, t, p);
}
