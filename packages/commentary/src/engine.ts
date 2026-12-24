import { type MatchEvent, Rng, type Side } from '@nfc/shared';
import { TEMPLATES, type TemplateKey } from './templates.ts';

export type LineTone = 'info' | 'build' | 'chance' | 'save' | 'goal' | 'card' | 'news';

export interface CommentaryLine {
  id: number;
  text: string;
  /** 0 = pengisi, 1 = biasa, 2 = penting, 3 = selalu tampil. */
  priority: 0 | 1 | 2 | 3;
  tone: LineTone;
  side: Side | null;
  tick: number;
  key: TemplateKey;
}

export interface CommentaryPlayer {
  name: string;
  side: Side;
  isViewer: boolean;
  goals: number;
}

export interface CommentaryContext {
  teams: readonly [string, string];
  score: readonly [number, number];
  minute: number;
  added: number;
  tick: number;
  possession: readonly [number, number];
  onPitch: readonly [number, number];
  player: (id: string | undefined) => CommentaryPlayer | null;
  /** Arah serang tiap sisi: +1 bila menyerang ke +x. */
  dir: readonly [number, number];
  derby: boolean;
  /** Laga liga yang memperebutkan poin. */
  points: boolean;
  /** Sisi yang akan juara bila skor bertahan. */
  titleSide: Side | null;
  /** Pemain penonton yang sedang di lapangan, untuk sorotan saat sepi. */
  viewerOnPitch: CommentaryPlayer | null;
}

const TICKS = 30;
/** Jarak minimum antarkalimat per prioritas, dalam tick. */
const GAP = [3.2 * TICKS, 2.1 * TICKS, 1 * TICKS, 0];

/**
 * Mesin komentar lokal. Setiap kalimat berasal dari event yang benar-benar terjadi;
 * prioritas menentukan apa yang boleh menyela, dan riwayat template mencegah pengulangan.
 */
export class CommentaryEngine {
  private readonly rng: Rng;
  private lastTick = -9999;
  private lastPriority = 0;
  private nextId = 1;
  private readonly recent: string[] = [];
  private readonly lastByKey = new Map<TemplateKey, number>();
  private lastIdle = 0;

  constructor(seed: string) {
    // PRNG terpisah dari simulasi: variasi kalimat tidak pernah memengaruhi pertandingan.
    this.rng = new Rng(`commentary-${seed}`);
  }

  onEvent(e: MatchEvent, c: CommentaryContext): CommentaryLine[] {
    const p = c.player(e.playerId);
    const q = c.player(e.player2Id);
    const side = e.side;
    const out: CommentaryLine[] = [];
    const say = (key: TemplateKey, priority: CommentaryLine['priority'], tone: LineTone, extra: Record<string, string> = {}, forSide: Side | null = side): void => {
      const l = this.line(key, priority, tone, c, p, q, forSide, extra);
      if (l) out.push(l);
    };

    switch (e.type) {
      case 'kickoff':
        if (e.minute <= 1) say('kickoff', 3, 'info');
        break;
      case 'second_half':
        say('second_half', 3, 'info', {}, 0);
        break;
      case 'half_time':
        say(c.score[0] + c.score[1] === 0 ? 'half_time_goalless' : 'half_time', 3, 'info');
        break;
      case 'full_time': {
        const [h, a] = c.score;
        if (h === a) say('full_time_draw', 3, 'info');
        else say('full_time_win', 3, 'info', {}, h > a ? 0 : 1);
        break;
      }
      case 'added_time':
        say('added', 2, 'info', { x: String(e.value ?? 1) });
        break;
      case 'goal':
        this.goal(e, c, p, q, out);
        break;
      case 'shot': {
        const big = (e.value ?? 0) >= 0.4;
        const d = e.detail;
        if (d === 'penalty') say('penalty_run', 3, 'chance');
        else if (d === 'freekick') say('shot_freekick', 2, 'chance');
        else if (big) say('shot_big', 2, 'chance');
        else if (d === 'header') say('shot_header', 2, 'chance');
        else if (d === 'long') say('shot_long', 2, 'chance', { x: String(Math.round(this.distance(e))) });
        else if (d === 'volley') say('shot_volley', 2, 'chance');
        else say('shot', 2, 'chance');
        break;
      }
      case 'shot_saved':
        say(e.detail === 'catch' ? 'save_catch' : e.detail === 'fingertip' ? 'save_fingertip' : 'save_parry', e.detail === 'catch' ? 1 : 2, 'save');
        break;
      case 'penalty_saved':
        say('penalty_saved', 3, 'save');
        break;
      case 'shot_wide':
        if ((e.value ?? 0) >= 0.42) say('wide_big', 2, 'chance');
        else say(e.detail === 'over' ? 'over' : 'wide', 1, 'chance');
        break;
      case 'shot_post':
        say(e.detail === 'bar' ? 'bar' : 'post', 3, 'chance');
        break;
      case 'shot_blocked':
        say(e.detail === 'cross' ? 'cross_blocked' : 'blocked', 1, 'build');
        break;
      case 'pass': {
        // Narasi aliran bola; hanya sebagian umpan yang disebut agar tidak cerewet.
        if (!q || !this.rng.chance(0.4)) break;
        const adv = this.advance(e, c);
        say(adv < -16 ? 'build_own' : adv < 20 ? 'build_mid' : 'build_final', 0, 'build');
        break;
      }
      case 'through_ball':
        say('through', 1, 'build');
        break;
      case 'cross':
        say('cross', 1, 'build');
        break;
      case 'switch_play':
        say('switch', 0, 'build');
        break;
      case 'long_ball':
        say('long_ball', 0, 'build');
        break;
      case 'dribble':
        say(p?.isViewer ? 'dribble_viewer' : 'dribble', 1, 'build');
        break;
      case 'tackle':
        say(e.detail === 'slide' ? 'tackle_slide' : 'tackle', e.detail === 'slide' ? 1 : 0, 'build');
        break;
      case 'interception':
        say('interception', 0, 'build');
        break;
      case 'press_win':
        say('press_win', 1, 'build');
        break;
      case 'counter':
        say('counter', 1, 'build');
        break;
      case 'claim':
        say(e.detail ? 'punch' : 'claim', 1, 'save');
        break;
      case 'clearance':
        say('clearance', 0, 'build');
        break;
      case 'bad_touch':
        say('bad_touch', 0, 'build');
        break;
      case 'foul':
        say(e.detail === 'slide' ? 'foul_slide' : 'foul', 1, 'card');
        break;
      case 'yellow':
        say('yellow', 2, 'card');
        break;
      case 'red':
        say(e.detail === 'second' ? 'red_second' : 'red', 3, 'card', { x: String(side === null ? 10 : c.onPitch[side]) });
        break;
      case 'penalty':
        say('penalty', 3, 'chance');
        break;
      case 'free_kick':
        if (e.detail === 'direct') say('freekick_direct', 2, 'chance');
        break;
      case 'corner':
        say('corner', 1, 'build');
        break;
      case 'offside':
        say('offside', 1, 'info');
        break;
      case 'injury':
        say('injury', 2, 'card');
        break;
      case 'substitution':
        say(p?.isViewer ? 'sub_viewer' : 'sub', p?.isViewer ? 3 : 1, 'info');
        break;
      default:
        break;
    }
    return out;
  }

  private goal(e: MatchEvent, c: CommentaryContext, p: CommentaryPlayer | null, q: CommentaryPlayer | null, out: CommentaryLine[]): void {
    const side = (e.side ?? 0) as Side;
    const us = c.score[side];
    const them = c.score[(1 - side) as Side];
    const late = c.minute >= 86 && Math.abs(us - them) <= 1;
    let key: TemplateKey = 'goal';
    if (e.detail === 'own') key = 'goal_own';
    else if (late) key = 'goal_late';
    else if (p && p.goals === 3) key = 'goal_hattrick';
    else if (p?.isViewer) key = 'goal_viewer';
    else if (e.detail === 'penalty') key = 'goal_penalty';
    else if (e.detail === 'freekick') key = 'goal_freekick';
    else if (e.detail === 'header') key = 'goal_header';
    else if (e.detail === 'long') key = 'goal_long';
    const push = (k: TemplateKey, pr: CommentaryLine['priority'], extra: Record<string, string> = {}): void => {
      const l = this.line(k, pr, 'goal', c, p, q, side, extra, true);
      if (l) out.push(l);
    };
    push(key, 3, { x: String(Math.round((e.value ?? 0) * 100)) });
    const ctx: TemplateKey = us + them === 1 ? 'goal_open_score' : us === them ? 'goal_equal' : us === them + 1 ? 'goal_lead' : us > them ? 'goal_extend' : 'goal_reply';
    push(ctx, 3);
    if (q && e.detail !== 'own') push('assist', 2);
    if (p && p.goals === 2 && e.detail !== 'own') push('goal_brace', 2);
  }

  /** Posisi bola dalam ruang tim penyerang, dari arah serang yang diberikan konteks. */
  private advance(e: MatchEvent, c: CommentaryContext): number {
    return e.x * (e.side === null ? 1 : c.dir[e.side]);
  }

  private distance(e: MatchEvent): number {
    const dx = 52.5 - Math.abs(e.x);
    return Math.sqrt(dx * dx + e.y * e.y);
  }

  /** Isi keheningan dengan konteks: skor, waktu, perebutan gelar, atau pemain penonton. */
  onIdle(c: CommentaryContext): CommentaryLine | null {
    if (c.tick - this.lastTick < 4.5 * TICKS || c.tick - this.lastIdle < 16 * TICKS) return null;
    const [h, a] = c.score;
    const lead: Side | null = h === a ? null : h > a ? 0 : 1;
    const opts: [TemplateKey, number, Side | null, Record<string, string>][] = [];
    if (c.titleSide !== null && c.minute > 60) opts.push(['idle_title', 5, c.titleSide, {}]);
    if (c.viewerOnPitch) opts.push(['idle_viewer', 3, c.viewerOnPitch.side, {}]);
    if (lead !== null && c.minute > 78 && Math.abs(h - a) === 1) opts.push(['idle_late_chase', 6, lead, {}]);
    if (lead !== null) opts.push(['idle_lead', 2, lead, {}]);
    if (lead === null) opts.push([h === 0 ? 'idle_goalless' : 'idle_level', 2.5, 0, {}]);
    if (c.derby) opts.push(['idle_derby', 1.5, 0, {}]);
    const dom: Side = c.possession[0] >= c.possession[1] ? 0 : 1;
    if (c.possession[dom] >= 54 && c.minute > 15) opts.push(['idle_possession', 1.5, dom, { x: String(c.possession[dom]) }]);
    const ready = opts.filter((o) => c.tick - (this.lastByKey.get(o[0]) ?? -99999) > 55 * TICKS);
    if (ready.length === 0) return null;
    const [key, , side, extra] = this.rng.weighted(ready, (o) => o[1]);
    this.lastIdle = c.tick;
    return this.line(key, 1, 'info', c, c.viewerOnPitch, null, side, extra);
  }

  /** Kabar gol dari pertandingan lain. */
  elsewhere(text: string, c: CommentaryContext): CommentaryLine | null {
    return this.line('elsewhere', 1, 'news', c, null, null, null, { x: text });
  }

  private line(
    key: TemplateKey, priority: CommentaryLine['priority'], tone: LineTone, c: CommentaryContext,
    p: CommentaryPlayer | null, q: CommentaryPlayer | null, side: Side | null, extra: Record<string, string>, force = false,
  ): CommentaryLine | null {
    if (!force) {
      const since = c.tick - this.lastTick;
      // Kalimat penting boleh menyela kalimat yang lebih rendah, tidak sebaliknya.
      const gap = priority > this.lastPriority ? GAP[priority]! * 0.6 : GAP[priority]!;
      if (since >= 0 && since < gap) return null;
      if (priority < this.lastPriority && since >= 0 && since < 1.9 * TICKS) return null;
      const last = this.lastByKey.get(key);
      const cool = key.startsWith('build') ? 7 : priority === 0 ? 16 : priority === 1 ? 8 : 0;
      if (last !== undefined && c.tick - last >= 0 && c.tick - last < cool * TICKS) return null;
    }
    const text = this.render(key, c, p, q, side, extra);
    if (!text) return null;
    this.lastTick = c.tick;
    this.lastPriority = priority;
    this.lastByKey.set(key, c.tick);
    return { id: this.nextId++, text, priority, tone, side, tick: c.tick, key };
  }

  private render(
    key: TemplateKey, c: CommentaryContext, p: CommentaryPlayer | null, q: CommentaryPlayer | null, side: Side | null, extra: Record<string, string>,
  ): string | null {
    const team = side === null ? '' : c.teams[side];
    const opp = side === null ? '' : c.teams[(1 - side) as Side];
    const vars: Record<string, string> = {
      p: p?.name ?? '', P: (p?.name ?? '').toUpperCase(), PPP: shout(p?.name ?? ''), q: q?.name ?? '', gk: p?.name ?? '', GK: (p?.name ?? '').toUpperCase(),
      t: team, T: team.toUpperCase(), o: opp, skor: `${c.score[0]}-${c.score[1]}`, unggul: side === null ? '' : `${c.score[side]}-${c.score[(1 - side) as Side]}`, min: c.added > 0 ? `${c.minute}+${c.added}` : String(c.minute), ...extra,
    };
    const usable = TEMPLATES[key].filter((t) => (c.points || !t.startsWith('*')) && [...t.matchAll(/\{(\w+)\}/g)].every((m) => (vars[m[1]!] ?? '') !== ''));
    if (usable.length === 0) return null;
    const fresh = usable.filter((t) => !this.recent.includes(t));
    const tpl = this.rng.pick(fresh.length > 0 ? fresh : usable);
    this.recent.push(tpl);
    if (this.recent.length > 26) this.recent.shift();
    return tpl.replace(/^\*/, '').replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
  }
}

/** ALVIN menjadi ALVINNNN, tanpa memanjangkan nama yang sudah panjang. */
export function shout(name: string): string {
  const n = name.toUpperCase();
  const last = n.at(-1);
  if (!last || !/[A-Z]/.test(last) || n.length > 12) return n;
  return n + last.repeat(3);
}
