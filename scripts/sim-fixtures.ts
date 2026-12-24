/** Tim sintetis untuk uji engine tanpa database. */
import { generateName, generateNpc } from '@nfc/career-system';
import { FORMATION_NAMES, FORMATIONS, type FormationName, type KitColors, type MatchConfig, PLAY_STYLES, type PlayStyle, type Position, Rng, type SheetPlayer, type TeamSheet } from '@nfc/shared';

const KIT: KitColors = { shirt: '#22c55e', shirt2: '#ffffff', pattern: 'solid', shorts: '#0b1530', socks: '#0b1530', number: '#ffffff' };

export function makePlayer(rng: Rng, id: string, pos: Position, ovr: number, num: number, taken: Set<string>): SheetPlayer {
  const n = generateNpc(rng, pos, ovr, rng.int(18, 33));
  const nm = generateName(rng, taken);
  return {
    id, name: nm.display, number: num, position: pos, altPositions: [], foot: n.foot, weakFoot: n.weakFoot, heightCm: n.heightCm,
    attributes: n.attributes, overall: n.overall, fitness: rng.int(88, 100), morale: rng.int(45, 80), isViewer: false, look: n.look,
  };
}

export function makeTeam(rng: Rng, id: string, level: number, formation?: FormationName, style?: PlayStyle): TeamSheet {
  const f = formation ?? rng.pick(FORMATION_NAMES);
  const taken = new Set<string>();
  const starters = FORMATIONS[f].map((s, i) => makePlayer(rng, `${id}-${i}`, s.pos, level + rng.gauss(0, 3), i + 1, taken));
  const benchPos: Position[] = ['GK', 'CB', 'LB', 'RB', 'CM', 'CDM', 'CAM', 'LW', 'ST'];
  const bench = benchPos.map((p, i) => makePlayer(rng, `${id}-b${i}`, p, level - 4 + rng.gauss(0, 2.5), 12 + i, taken));
  return {
    clubId: id, name: id, shortName: id.slice(0, 3).toUpperCase(), kit: KIT, gkKit: KIT, formation: f,
    style: style ?? rng.pick(PLAY_STYLES), starters, bench, captainId: starters[5]!.id,
  };
}

export function makeConfig(seed: string, opts: { home?: number; away?: number; hf?: FormationName; af?: FormationName; hs?: PlayStyle; as?: PlayStyle; halfSeconds?: number } = {}): MatchConfig {
  const rng = new Rng(`fixture-${seed}`);
  const h = opts.home ?? rng.range(60, 74);
  const a = opts.away ?? rng.range(60, 74);
  return {
    matchId: `m-${seed}`, seed, home: makeTeam(rng, 'HOME', h, opts.hf, opts.hs), away: makeTeam(rng, 'AWAY', a, opts.af, opts.as),
    halfSeconds: opts.halfSeconds ?? 210, homeAdvantage: 1, maxSubs: 5, friendly: false,
  };
}
