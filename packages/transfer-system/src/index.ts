import { marketValue, roundMoney, slotRating, wageFor } from '@nfc/career-system';
import { clamp, type ClubRecord, FORMATIONS, type PlayerRecord, type Position, positionFit, type Rng, type TransferKind } from '@nfc/shared';

export interface PlayerForm {
  avgRating: number;
  goals: number;
  assists: number;
  minutes: number;
}

export interface TransferDeal {
  playerId: string;
  kind: TransferKind;
  fromClubId: string | null;
  toClubId: string | null;
  fee: number;
  wage: number;
  contractUntilSeason: number;
  loanUntilSeason: number | null;
  /** Alasan singkat untuk berita, bahasa Indonesia. */
  reason: string;
}

export interface MarketState {
  season: number;
  clubs: readonly ClubRecord[];
  players: readonly PlayerRecord[];
  form: ReadonlyMap<string, PlayerForm>;
}

export const SQUAD_MIN = 20;
export const SQUAD_MAX = 28;

export interface PositionNeed {
  position: Position;
  /** 0..1, makin besar makin mendesak. */
  urgency: number;
  /** Kekuatan pemain terbaik yang ada sekarang. */
  current: number;
}

function squadOf(players: readonly PlayerRecord[], clubId: string): PlayerRecord[] {
  return players.filter((p) => p.clubId === clubId && p.status === 'active');
}

/** Kebutuhan klub per posisi: bandingkan kekuatan dan kedalaman dengan standar klub itu sendiri. */
export function evaluateNeeds(club: ClubRecord, squad: readonly PlayerRecord[]): PositionNeed[] {
  const need = new Map<Position, number>();
  for (const s of FORMATIONS[club.formation]) need.set(s.pos, (need.get(s.pos) ?? 0) + 1);
  const best = [...squad].map((p) => p.overall).sort((a, b) => b - a).slice(0, 11);
  const standard = best.length > 0 ? best.reduce((s, v) => s + v, 0) / best.length : 60;
  const out: PositionNeed[] = [];
  for (const [position, slots] of need) {
    const cand = squad
      .filter((p) => positionFit(p.position, position, p.altPositions) >= 0.95 && !p.parentClubId)
      .map((p) => slotRating({ ...p, fitness: 95 }, position))
      .sort((a, b) => b - a);
    const first = cand.slice(0, slots);
    const quality = first.length > 0 ? first.reduce((s, v) => s + v, 0) / first.length : 40;
    const depth = cand.length / (slots * 2);
    const urgency = clamp((standard + 1 - quality) / 9, 0, 0.7) + clamp(1 - depth, 0, 1) * 0.5 + (cand.length < slots ? 0.4 : 0);
    out.push({ position, urgency: clamp(urgency, 0, 1), current: first.at(-1) ?? 40 });
  }
  return out.sort((a, b) => b.urgency - a.urgency || (a.position < b.position ? -1 : 1));
}

/** Harga yang diminta klub penjual. */
export function askingPrice(p: PlayerRecord, seller: ClubRecord, season: number, form: PlayerForm | undefined): number {
  const v = marketValue(p, form?.avgRating ?? 6.6, form?.goals ?? 0);
  const left = p.contractUntilSeason - season;
  // Kontrak hampir habis melemahkan posisi tawar penjual.
  const contract = left <= 0 ? 0.35 : left === 1 ? 0.75 : left === 2 ? 1 : 1.15;
  const role = p.squadRole === 'key' ? 1.55 : p.squadRole === 'starter' ? 1.25 : p.squadRole === 'rotation' ? 1 : 0.8;
  const rich = 1 + clamp((seller.reputation - 60) / 160, 0, 0.25);
  return roundMoney(v * contract * role * rich);
}

/** Kemauan pemain pindah, 0..1. */
export function willingness(p: PlayerRecord, from: ClubRecord | undefined, to: ClubRecord, competition: number, form: PlayerForm | undefined): number {
  let w = 0.36;
  if (from) w += clamp((to.reputation - from.reputation) / 45, -0.4, 0.4);
  // Jarang bermain membuat pemain ingin pergi; persaingan ketat di klub tujuan membuatnya ragu.
  if ((form?.minutes ?? 0) < 300) w += 0.18;
  w -= clamp(competition / 12, 0, 0.25);
  w += (50 - p.morale) / 220;
  if (p.wishClubId === to.id) w += 0.5;
  else if (p.wishClubId) w -= 0.25;
  if (p.isViewer && !p.wishClubId) w -= 0.12;
  return clamp(w, 0, 1);
}

interface WindowOptions {
  maxDeals: number;
  /** Izinkan pinjaman pada jendela ini. */
  loans: boolean;
}

/**
 * Satu jendela transfer. Fungsi murni: mengembalikan daftar kesepakatan tanpa mengubah masukan.
 * Saldo, ukuran skuad, dan kepemilikan pemain dilacak di salinan lokal agar tidak ada transfer ganda.
 */
export function runTransferWindow(state: MarketState, rng: Rng, opts: WindowOptions): TransferDeal[] {
  const players = new Map(state.players.map((p) => [p.id, { ...p }]));
  const balance = new Map(state.clubs.map((c) => [c.id, c.balance]));
  const clubs = new Map(state.clubs.map((c) => [c.id, c]));
  const moved = new Set<string>();
  const deals: TransferDeal[] = [];
  const list = (): PlayerRecord[] => [...players.values()];
  const order = rng.shuffle([...state.clubs]);

  const push = (p: PlayerRecord, d: TransferDeal): void => {
    deals.push(d);
    moved.add(p.id);
    if (d.fromClubId) balance.set(d.fromClubId, (balance.get(d.fromClubId) ?? 0) + d.fee);
    if (d.toClubId) balance.set(d.toClubId, (balance.get(d.toClubId) ?? 0) - d.fee);
    p.clubId = d.toClubId;
  };

  // Keinginan penonton diproses lebih dulu supaya !transfer terasa berpengaruh.
  for (const p of list().filter((q) => q.isViewer && q.wishClubId && q.wishClubId !== q.clubId && !q.parentClubId && q.status === 'active')) {
    if (deals.length >= opts.maxDeals) break;
    const to = clubs.get(p.wishClubId!);
    const from = p.clubId ? clubs.get(p.clubId) : undefined;
    if (!to || !from) continue;
    const squad = squadOf(list(), to.id);
    const f = state.form.get(p.id);
    const fee = askingPrice(p, from, state.season, f);
    const rivals = squad.filter((q) => positionFit(q.position, p.position, q.altPositions) >= 0.95 && q.overall > p.overall).length;
    const fits = p.overall >= avgLevel(squad) - 9 - (p.potential - p.overall) * 0.25;
    if (squad.length < SQUAD_MAX && fits && fee <= (balance.get(to.id) ?? 0) * 0.7 && rng.chance(willingness(p, from, to, rivals * 2, f))) {
      push(p, deal(p, 'transfer', from.id, to, fee, state.season, rng, 'Permintaan pemain dikabulkan'));
    }
  }

  for (let round = 0; round < 2 && deals.length < opts.maxDeals; round++) {
    for (const club of order) {
      if (deals.length >= opts.maxDeals) break;
      const squad = squadOf(list(), club.id);
      if (squad.length >= SQUAD_MAX) continue;
      const need = evaluateNeeds(club, squad).find((n) => n.urgency > 0.18);
      if (!need || !rng.chance(0.35 + need.urgency * 0.6)) continue;
      const money = (balance.get(club.id) ?? 0) * 0.55;
      let best: { p: PlayerRecord; from: ClubRecord | undefined; fee: number; score: number } | null = null;
      for (const p of players.values()) {
        if (moved.has(p.id) || p.status !== 'active' || p.clubId === club.id || p.parentClubId || p.injury) continue;
        if (positionFit(p.position, need.position, p.altPositions) < 0.95) continue;
        const from = p.clubId ? clubs.get(p.clubId) : undefined;
        if (from && squadOf(list(), from.id).length <= SQUAD_MIN) continue;
        const f = state.form.get(p.id);
        const fee = from ? askingPrice(p, from, state.season, f) : 0;
        if (fee > money) continue;
        const upgrade = p.overall - need.current + Math.max(0, p.potential - p.overall) * (p.age < 23 ? 0.16 : 0.04);
        if (upgrade < 0.5) continue;
        const score = upgrade + ((f?.avgRating ?? 6.5) - 6.5) * 2.4 - fee / Math.max(1, money) * 2.5 + rng.range(-1, 1);
        if (!best || score > best.score) best = { p, from, fee, score };
      }
      if (!best) continue;
      const { p, from, fee } = best;
      const rivals = squad.filter((q) => positionFit(q.position, p.position) >= 0.95 && q.overall > p.overall).length;
      if (!rng.chance(willingness(p, from, club, rivals * 2, state.form.get(p.id)))) continue;
      if (!from) push(p, deal(p, 'free', null, club, 0, state.season, rng, 'Bergabung tanpa biaya transfer'));
      else {
        const why = need.current < p.overall - 4 ? 'Peningkatan kualitas skuad' : p.age < 22 ? 'Investasi jangka panjang' : 'Menutup kebutuhan posisi';
        push(p, deal(p, 'transfer', from.id, club, fee, state.season, rng, why));
      }
    }
  }

  if (opts.loans) {
    // Pemain muda yang jarang bermain dipinjamkan ke klub yang bisa memberinya menit.
    const young = rng.shuffle(list().filter((p) => p.clubId && !p.parentClubId && !moved.has(p.id) && p.age < 22 && p.status === 'active' && !p.injury && (state.form.get(p.id)?.minutes ?? 0) < 240 && (p.squadRole === 'reserve' || p.squadRole === 'youth')));
    let n = 0;
    for (const p of young) {
      if (n >= 6 || deals.length >= opts.maxDeals + 6) break;
      const from = clubs.get(p.clubId!)!;
      if (squadOf(list(), from.id).length <= SQUAD_MIN) continue;
      const to = order.find((c) => c.id !== from.id && c.reputation < from.reputation && squadOf(list(), c.id).length < SQUAD_MAX - 1 && avgLevel(squadOf(list(), c.id)) < p.overall + 9);
      if (!to || !rng.chance(0.4)) continue;
      push(p, { playerId: p.id, kind: 'loan', fromClubId: from.id, toClubId: to.id, fee: 0, wage: p.wage, contractUntilSeason: p.contractUntilSeason, loanUntilSeason: state.season, reason: 'Mencari menit bermain' });
      n++;
    }
  }
  return deals;
}

function avgLevel(squad: readonly PlayerRecord[]): number {
  const top = squad.map((p) => p.overall).sort((a, b) => b - a).slice(0, 14);
  return top.length ? top.reduce((s, v) => s + v, 0) / top.length : 60;
}

function deal(p: PlayerRecord, kind: TransferKind, from: string | null, to: ClubRecord, fee: number, season: number, rng: Rng, reason: string): TransferDeal {
  const value = marketValue(p);
  return {
    playerId: p.id, kind, fromClubId: from, toClubId: to.id, fee, wage: wageFor(value, to.reputation),
    contractUntilSeason: season + rng.int(2, p.age < 24 ? 5 : 3), loanUntilSeason: null, reason,
  };
}

/** Akhir musim: pinjaman kembali, kontrak diperpanjang atau dilepas. */
export function settleContracts(state: MarketState, rng: Rng): TransferDeal[] {
  const clubs = new Map(state.clubs.map((c) => [c.id, c]));
  const out: TransferDeal[] = [];
  const next = state.season + 1;
  for (const p of state.players) {
    if (p.status !== 'active') continue;
    if (p.parentClubId && (p.loanUntilSeason ?? 0) <= state.season) {
      out.push({ playerId: p.id, kind: 'loan_return', fromClubId: p.clubId, toClubId: p.parentClubId, fee: 0, wage: p.wage, contractUntilSeason: p.contractUntilSeason, loanUntilSeason: null, reason: 'Masa pinjaman berakhir' });
    }
    if (p.contractUntilSeason > state.season || !p.clubId) continue;
    const owner = clubs.get(p.parentClubId ?? p.clubId);
    if (!owner) continue;
    const f = state.form.get(p.id);
    const squad = state.players.filter((q) => (q.parentClubId ?? q.clubId) === owner.id && q.status === 'active');
    const useful = p.overall >= avgLevel(squad) - 7 || p.potential - p.overall > 8 || (f?.minutes ?? 0) > 900;
    // Klub selalu menawarkan kontrak baru kepada pemain penonton yang aktif, kecuali ia ingin pindah.
    const keep = p.isViewer ? !p.wishClubId || p.wishClubId === owner.id : useful && rng.chance(p.age > 32 ? 0.45 : 0.85);
    if (keep) {
      const value = marketValue(p, f?.avgRating ?? 6.6, f?.goals ?? 0);
      out.push({ playerId: p.id, kind: 'renewal', fromClubId: owner.id, toClubId: owner.id, fee: 0, wage: wageFor(value, owner.reputation), contractUntilSeason: next + rng.int(1, p.age < 25 ? 4 : 2), loanUntilSeason: null, reason: 'Kontrak baru disepakati' });
    } else {
      out.push({ playerId: p.id, kind: 'release', fromClubId: owner.id, toClubId: null, fee: 0, wage: 0, contractUntilSeason: state.season, loanUntilSeason: null, reason: 'Kontrak tidak diperpanjang' });
    }
  }
  return out;
}
