import { clamp, type PlayerMatchStats, type Position, round, type SheetPlayer, type Side, type TeamMatchStats } from '@nfc/shared';

export function emptyPlayerStats(p: SheetPlayer, side: Side, position: Position, slot: string, started: boolean): PlayerMatchStats {
  return {
    playerId: p.id, name: p.name, side, position, slot, started, minutes: 0,
    goals: 0, assists: 0, shots: 0, shotsOnTarget: 0, xg: 0, xa: 0, keyPasses: 0,
    passes: 0, passesCompleted: 0, crosses: 0, crossesCompleted: 0, dribbles: 0, dribblesWon: 0,
    tackles: 0, tacklesWon: 0, interceptions: 0, clearances: 0, blocks: 0, aerialsWon: 0, aerials: 0,
    fouls: 0, fouled: 0, offsides: 0, yellow: 0, red: 0, saves: 0, goalsConceded: 0,
    touches: 0, possessionLost: 0, recoveries: 0, errorsLeadingToGoal: 0,
    distance: 0, sprintDistance: 0, topSpeed: 0, rating: 6, injured: false, fitnessEnd: 100,
  };
}

/**
 * Rating 1..10. Setiap posisi punya sumber nilai sendiri, sehingga bek dan kiper yang
 * tampil bagus bisa mengungguli penyerang yang mencetak satu gol.
 */
export function computeRating(s: PlayerMatchStats, goalsAgainst: number, goalsFor: number, finished: boolean): number {
  const share = clamp(s.minutes / 90, 0, 1);
  let r = 6.05;
  const def = s.position === 'CB' || s.position === 'LB' || s.position === 'RB';
  const mid = s.position === 'CDM' || s.position === 'CM' || s.position === 'CAM';

  r += s.goals * (def ? 1.25 : mid ? 1.1 : 0.98);
  r += s.assists * 0.72;
  r += s.keyPasses * 0.13;
  r += (s.shotsOnTarget - s.goals) * 0.1;
  r -= Math.max(0, s.xg - s.goals) * 0.45;

  if (s.passes >= 4) r += clamp((s.passesCompleted / s.passes - 0.74) * 1.9, -0.55, 0.45);
  r += Math.min(0.3, s.passesCompleted * 0.011);
  r += s.crossesCompleted * 0.11;
  r += s.dribblesWon * 0.12 - (s.dribbles - s.dribblesWon) * 0.05;

  const dw = def ? 1.25 : mid ? 1 : 0.75;
  r += s.tacklesWon * 0.15 * dw;
  r += s.interceptions * 0.12 * dw;
  r += s.clearances * 0.06 * dw;
  r += s.blocks * 0.17 * dw;
  r += s.aerialsWon * 0.05;
  r += s.recoveries * 0.025;

  r -= s.fouls * 0.1;
  r += Math.min(0.24, s.fouled * 0.06);
  r -= s.offsides * 0.06;
  r -= s.yellow * 0.28;
  r -= s.red * 1.7;
  r -= Math.min(0.6, s.possessionLost * 0.022);
  r -= s.errorsLeadingToGoal * 0.8;

  if (s.position === 'GK') {
    r += s.saves * 0.38;
    r -= s.goalsConceded * 0.34;
    if (finished && s.goalsConceded === 0) r += 0.75 * share;
  } else if (def) {
    r -= goalsAgainst * 0.17 * share;
    if (finished && goalsAgainst === 0) r += 0.62 * share;
  } else if (s.position === 'CDM') {
    r -= goalsAgainst * 0.09 * share;
    if (finished && goalsAgainst === 0) r += 0.25 * share;
  }
  if (finished) r += clamp(goalsFor - goalsAgainst, -2, 2) * 0.11 * share;
  // Pemain pengganti yang baru masuk tidak langsung mendapat nilai ekstrem.
  const w = 0.45 + 0.55 * clamp(s.minutes / 40, 0, 1);
  const base = 6.05;
  const impact = s.goals + s.assists > 0 || s.red > 0 ? 1 : w;
  return round(clamp(base + (r - base) * impact, 1, 10), 1);
}

export function emptyTeamStats(): TeamMatchStats {
  return {
    goals: 0, possession: 50, shots: 0, shotsOnTarget: 0, shotsBlocked: 0, shotsOffTarget: 0, xg: 0,
    passes: 0, passesCompleted: 0, passAccuracy: 0, crosses: 0, dribblesWon: 0, tackles: 0, interceptions: 0,
    fouls: 0, corners: 0, offsides: 0, yellow: 0, red: 0, saves: 0, throwIns: 0, distance: 0,
  };
}
