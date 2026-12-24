import { positionStats } from './position-stats.ts';
import type { World } from './world.ts';
import {
  type Attributes, ATTRIBUTE_LABELS, type AttributeKey, formatMoney, type FormMarkView, type LeaderView, type MatchConfig, type PitchPlayer, type PlayerCardView, type PlayerRecord, type Position,
  type SheetPlayer, type Side, type TableRowView, type TeamInfo, type TeamSheet,
} from '@nfc/shared';
import type { StandingRow } from '@nfc/league-system';

const SHOWN: Record<Position, readonly AttributeKey[]> = {
  GK: ['reflexes', 'diving', 'handling', 'oneOnOne', 'positioning', 'distribution'],
  CB: ['tackling', 'positioning', 'heading', 'strength', 'anticipation', 'pace'],
  LB: ['pace', 'tackling', 'crossing', 'stamina', 'positioning', 'passing'],
  RB: ['pace', 'tackling', 'crossing', 'stamina', 'positioning', 'passing'],
  CDM: ['tackling', 'anticipation', 'passing', 'positioning', 'stamina', 'strength'],
  CM: ['passing', 'vision', 'firstTouch', 'stamina', 'decisions', 'dribbling'],
  CAM: ['vision', 'passing', 'dribbling', 'firstTouch', 'longShots', 'finishing'],
  LW: ['dribbling', 'pace', 'crossing', 'finishing', 'acceleration', 'agility'],
  RW: ['dribbling', 'pace', 'crossing', 'finishing', 'acceleration', 'agility'],
  ST: ['finishing', 'composure', 'pace', 'heading', 'positioning', 'firstTouch'],
};

export function topAttributes(a: Attributes, pos: Position): { label: string; value: number }[] {
  return SHOWN[pos].map((k) => ({ label: ATTRIBUTE_LABELS[k], value: Math.round(a[k]) }));
}

export function playerCard(w: World, p: PlayerRecord): PlayerCardView {
  const club = p.clubId ? w.clubs.get(p.clubId) : undefined;
  return {
    playerId: p.id, name: p.displayName, number: p.number, age: Math.floor(p.age), position: p.position, overall: p.overall, potential: p.potential, level: p.level,
    clubId: club?.id ?? '', clubName: club?.name ?? 'Tanpa klub', clubColors: club?.colors ?? { primary: '#1DF27A', secondary: '#0A1428', accent: '#FFFFFF' },
    marketValue: formatMoney(p.marketValue), isViewer: p.isViewer, look: p.look, attributes: topAttributes(p.attributes, p.position),
  };
}

export function seasonLine(w: World, p: PlayerRecord): { label: string; value: string }[] {
  const s = w.repo.playerSeason(p.id, w.season.id);
  return positionStats(p.position, s);
}

export function pitchPlayer(p: SheetPlayer, idx: number, slot: string, isGK: boolean, captainId: string): PitchPlayer {
  return { idx, id: p.id, name: p.name, number: p.number, position: p.position, slot, isViewer: p.isViewer, isGK, captain: p.id === captainId, overall: p.overall, heightCm: p.heightCm, look: p.look };
}

export function teamInfo(w: World, t: TeamSheet, side: Side, slots: readonly { label: string; pos: Position }[], row: StandingRow | null): TeamInfo {
  const c = w.clubs.get(t.clubId);
  const strength = Math.round(t.starters.reduce((s, p) => s + p.overall, 0) / t.starters.length);
  return {
    clubId: t.clubId, name: t.name, short: t.shortName, nickname: c?.nickname ?? 'Laga perdana netizen', colors: c?.colors ?? { primary: t.kit.shirt, secondary: t.kit.shirt2, accent: '#FFFFFF' },
    kit: t.kit, gkKit: t.gkKit, formation: t.formation, style: t.style, coach: c?.coach ?? 'Akademi NETIZEN', rank: row?.rank ?? null, points: row?.points ?? null,
    form: (row?.form ?? []) as FormMarkView[], strength,
    starters: t.starters.map((p, i) => pitchPlayer(p, side * 11 + i, slots[i]!.label, slots[i]!.pos === 'GK', t.captainId)),
    bench: t.bench.map((p) => ({ id: p.id, name: p.name, number: p.number, position: p.position, isViewer: p.isViewer })),
  };
}

export function tableView(w: World, rows: readonly StandingRow[], prev: ReadonlyMap<string, number>): TableRowView[] {
  return rows.map((r) => {
    const c = w.club(r.clubId);
    return { rank: r.rank, prev: prev.get(r.clubId) ?? r.rank, clubId: r.clubId, name: c.name, short: c.short, played: r.played, won: r.won, drawn: r.drawn, lost: r.lost, gd: r.gd, points: r.points, form: r.form };
  });
}

export function leaders(w: World, by: 'goals' | 'assists', limit = 10): LeaderView[] {
  return w.repo
    .seasonStats(w.season.id, by, limit)
    .filter((s) => s[by] > 0)
    .map((s) => {
      const p = w.players.get(s.playerId) ?? w.repo.player(s.playerId);
      const clubId = p?.clubId ?? s.clubId;
      return { playerId: s.playerId, name: p?.displayName ?? '?', clubId, clubShort: w.clubs.get(clubId)?.short ?? '-', value: s[by], apps: s.apps, isViewer: p?.isViewer ?? false };
    });
}

export function sheetIndex(cfg: MatchConfig): Map<string, { p: SheetPlayer; side: Side }> {
  const m = new Map<string, { p: SheetPlayer; side: Side }>();
  ([cfg.home, cfg.away] as const).forEach((t, side) => {
    for (const p of [...t.starters, ...t.bench]) m.set(p.id, { p, side: side as Side });
  });
  return m;
}
