export interface PlayedMatch {
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  matchday: number;
}

export type FormMark = 'W' | 'D' | 'L';

export interface StandingRow {
  rank: number;
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  form: FormMark[];
}

/** Klasemen: poin, selisih gol, gol memasukkan, lalu id klub agar urutannya stabil. */
export function computeStandings(clubIds: readonly string[], matches: readonly PlayedMatch[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const id of clubIds) {
    rows.set(id, { rank: 0, clubId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0, form: [] });
  }
  for (const m of [...matches].sort((a, b) => a.matchday - b.matchday)) {
    const h = rows.get(m.home);
    const a = rows.get(m.away);
    if (!h || !a) continue;
    apply(h, m.homeGoals, m.awayGoals);
    apply(a, m.awayGoals, m.homeGoals);
  }
  const out = [...rows.values()];
  out.sort((x, y) => y.points - x.points || y.gd - x.gd || y.gf - x.gf || (x.clubId < y.clubId ? -1 : 1));
  out.forEach((r, i) => {
    r.rank = i + 1;
    r.form = r.form.slice(-5);
  });
  return out;
}

function apply(r: StandingRow, gf: number, ga: number): void {
  r.played++;
  r.gf += gf;
  r.ga += ga;
  r.gd = r.gf - r.ga;
  if (gf > ga) {
    r.won++;
    r.points += 3;
    r.form.push('W');
  } else if (gf === ga) {
    r.drawn++;
    r.points += 1;
    r.form.push('D');
  } else {
    r.lost++;
    r.form.push('L');
  }
}

export interface TitleContext {
  /** Klub yang bisa memastikan gelar pada matchday ini. */
  clinchers: string[];
  /** Pertemuan dua klub papan atas pada paruh kedua musim. */
  topClash: (a: string, b: string) => boolean;
}

export function titleContext(table: readonly StandingRow[], matchday: number, totalMatchdays: number): TitleContext {
  const left = totalMatchdays - matchday + 1;
  const leader = table[0];
  const second = table[1];
  const clinchers: string[] = [];
  if (leader && second && matchday > totalMatchdays / 2) {
    // Menang sekarang membuat pesaing terdekat tidak bisa mengejar lagi.
    if (leader.points + 3 > second.points + (left - 1) * 3 + 0 && leader.points <= second.points + left * 3) clinchers.push(leader.clubId);
  }
  const rank = new Map(table.map((r) => [r.clubId, r.rank]));
  return {
    clinchers,
    topClash: (a, b) => matchday > 6 && (rank.get(a) ?? 99) <= 4 && (rank.get(b) ?? 99) <= 4,
  };
}
