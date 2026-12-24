import {
  type ChatEvent, type ChatProvider, type ChatProviderStatus, CommandProcessor, CommandRejected, type FreeReply, InteractionQueue, ModerationService, type CommandOutcome,
} from '@nfc/chat-adapter';
import { findClub } from '@nfc/league-system';
import { ATTRIBUTE_LABELS, AWARD_LABELS, formatMoney, type PlayerRecord } from '@nfc/shared';
import type { Logger } from '../logger.ts';
import type { World } from '../world/world.ts';
import type { Director } from './director.ts';

export interface ChatLogEntry {
  at: number;
  kind: ChatEvent['kind'];
  username: string;
  text: string;
  outcome: CommandOutcome | 'filtered' | 'dropped' | 'chat';
  reply: string;
}

/** Jumlah event yang diproses per ketukan 60 ms: 1.000 komentar tuntas dalam sekitar satu detik setengah. */
const BATCH = 40;

/** Menghubungkan penyedia chat, moderasi, antrean, dan perintah ke dunia permainan. */
export class ChatService {
  readonly queue = new InteractionQueue();
  readonly log: ChatLogEntry[] = [];
  onLog: ((e: ChatLogEntry) => void) | null = null;
  private readonly mod = new ModerationService();
  private readonly processor: CommandProcessor;
  private timer: NodeJS.Timeout | null = null;
  processedMs = 0;

  constructor(private readonly world: World, private readonly director: Director, private readonly providers: readonly ChatProvider[], private readonly logger: Logger) {
    this.processor = new CommandProcessor({
      join: (e, a) => this.join(e, a),
      profil: (e) => {
        const p = this.me(e);
        director.profile(p);
        return `${p.displayName}: ${p.position} OVR ${p.overall}, potensi ${p.potential}`;
      },
      stat: (e) => {
        const p = this.me(e);
        director.profile(p, `Statistik ${world.season.name}`);
        const s = world.repo.playerSeason(p.id, world.season.id);
        return s ? `${s.apps} laga, ${s.goals} gol, ${s.assists} assist, rating ${s.avgRating.toFixed(1)}` : 'Belum tampil di liga musim ini';
      },
      latihan: (e, a) => {
        const p = this.me(e);
        const r = world.trainPlayer(p, a, e.at);
        const now = Math.round(p.attributes[r.focus]);
        const text = r.gain > 0 ? `latihan ${ATTRIBUTE_LABELS[r.focus]} +${r.gain.toFixed(2)} (kini ${now})` : `${ATTRIBUTE_LABELS[r.focus]} sudah di batas potensi (${now})`;
        director.toast(p.displayName, text, 'ok');
        return text;
      },
      posisi: (e, a) => {
        const p = this.me(e);
        if (!a) return { free: true, message: `Posisi utama ${p.position}${p.altPositions.length ? `, juga menguasai ${p.altPositions.join(', ')}` : ''}. Ketik !posisi <posisi> untuk pindah` };
        const r = world.switchPosition(p, a, e.at);
        director.profile(p, 'Posisi baru');
        return `${r.learned ? 'Posisi baru dipelajari' : 'Pindah posisi'}: ${r.from} ke ${p.position}, OVR ${r.overallAfter}. Berlaku mulai laga berikutnya`;
      },
      klub: (e) => {
        const p = this.me(e);
        if (!p.clubId) return 'Sedang tanpa klub, menunggu tawaran';
        const c = world.club(p.clubId);
        const row = world.standings().find((r) => r.clubId === c.id);
        const text = `${c.name}, peringkat ${row?.rank ?? '-'} dengan ${row?.points ?? 0} poin`;
        director.toast(p.displayName, text);
        return text;
      },
      transfer: (e, a) => this.transfer(e, a),
      kontrak: (e) => {
        const p = this.me(e);
        const text = p.clubId ? `kontrak ${world.club(p.parentClubId ?? p.clubId).name} sampai Musim ${p.contractUntilSeason}, gaji ${formatMoney(p.wage)} per musim` : 'tanpa kontrak';
        director.toast(p.displayName, text);
        return text;
      },
      topskor: () => {
        director.panel('scorers');
        const t = director.state.scorers[0];
        return t ? `Top skor: ${t.name} (${t.value} gol)` : 'Belum ada gol musim ini';
      },
      klasemen: () => {
        director.panel('table');
        const t = director.state.table[0];
        return t ? `Puncak klasemen: ${t.name} (${t.points} poin)` : 'Klasemen belum tersedia';
      },
      jadwal: (e) => {
        director.panel('next');
        const u = world.repo.findUser(e.platform, e.userId);
        const p = u ? world.repo.playerByUser(u.id) : null;
        const f = p?.clubId ? world.fixtures.find((x) => x.status !== 'finished' && (x.homeId === p.clubId || x.awayId === p.clubId)) : world.fixtures.find((x) => x.status !== 'finished');
        return f ? `Matchday ${f.matchday}: ${world.club(f.homeId).name} vs ${world.club(f.awayId).name}` : 'Musim baru segera dimulai';
      },
      karier: (e) => {
        const p = this.me(e);
        const t = world.repo.careerTotals(p.id);
        director.profile(p, 'Karier');
        return `${t.seasons} musim, ${t.apps} laga, ${t.goals} gol, ${t.assists} assist`;
      },
      trofi: (e) => {
        const p = this.me(e);
        const aw = world.repo.awards({ playerId: p.id, limit: 200 });
        const by = new Map<string, number>();
        for (const x of aw) by.set(AWARD_LABELS[x.type], (by.get(AWARD_LABELS[x.type]) ?? 0) + 1);
        const motm = world.repo.careerTotals(p.id).motm;
        if (motm) by.set('Pemain Terbaik Laga', motm);
        const text = by.size ? [...by].map(([k, n]) => `${k} ${n}x`).join(', ') : 'belum ada trofi, tetap semangat!';
        director.toast(p.displayName, text, by.size ? 'ok' : 'info');
        return text;
      },
      bantuan: () => {
        director.panel('howto');
        return 'Perintah: !join, !profil, !stat, !latihan, !posisi, !klub, !transfer, !kontrak, !topskor, !klasemen, !jadwal, !karier, !trofi';
      },
    });
  }

  async start(): Promise<void> {
    for (const p of this.providers) {
      try {
        await p.start((e) => this.receive(e));
      } catch (err) {
        this.logger.info('chat', `${p.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.timer = setInterval(() => this.pump(), 60);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await Promise.all(this.providers.map((p) => p.stop()));
  }

  status(): ChatProviderStatus[] {
    return this.providers.map((p) => p.status());
  }

  receive(e: ChatEvent): void {
    const r = this.queue.enqueue(e);
    if (!r.ok) {
      const why = { duplicate: 'Duplikat', full: 'Antrean penuh', rate: 'Terlalu cepat', spam: 'Spam', muted: 'Dibisukan sementara' }[r.reason];
      this.record(e, e.text, 'dropped', why);
    }
  }

  private pump(): void {
    if (this.queue.size === 0) return;
    const t0 = performance.now();
    const batch = this.queue.drain(BATCH);
    // Satu transaksi per kelompok: ratusan pendaftaran tetap ringan untuk disk.
    try {
      this.world.repo.db.tx(() => {
        for (const e of batch) this.handle(e);
      });
    } catch (err) {
      this.logger.error('chat', 'Gagal memproses kelompok komentar', err);
      // Transaksi batal: muat ulang cache agar memori sama dengan database.
      this.world.reload();
    }
    this.processedMs = performance.now() - t0;
  }

  /** Publik agar uji otomatis dapat memproses tanpa menunggu timer. */
  handle(e: ChatEvent): void {
    if (!this.world.repo.markProcessed(`${e.platform}:${e.id}`, e.at)) {
      this.record(e, e.text, 'dropped', 'Duplikat');
      return;
    }
    if (e.kind !== 'comment') {
      const name = this.mod.displayName(e.username, e.userId).text;
      const u = this.world.repo.findUser(e.platform, e.userId);
      if (u) this.world.repo.touchUser(u.id, e.at, e.kind === 'follow' ? 'follows' : 'gifts', e.gift?.count ?? 1);
      this.director.supporter(name, e.kind, e.gift ? `${e.gift.count} ${this.mod.comment(e.gift.name).ok ? e.gift.name : 'hadiah'}` : '', e.gift?.count);
      this.record(e, e.gift ? `${e.gift.count}x ${e.gift.name}` : 'mengikuti', 'ok', 'Terima kasih');
      return;
    }
    const m = this.mod.comment(e.text);
    if (!m.ok) {
      this.record(e, m.reason === 'empty' ? '' : '(disensor)', 'filtered', `Ditolak: ${m.reason}`);
      return;
    }
    const r = this.processor.process({ ...e, text: m.text });
    if (r.outcome === 'error') this.logger.warn('chat', `Perintah !${r.command} gagal: ${r.detail}`);
    this.record(e, m.text, r.command === null ? 'chat' : r.outcome, r.message);
  }

  private record(e: ChatEvent, text: string, outcome: ChatLogEntry['outcome'], reply: string): void {
    const entry: ChatLogEntry = { at: e.at, kind: e.kind, username: this.mod.displayName(e.username, e.userId).text, text, outcome, reply };
    this.log.push(entry);
    if (this.log.length > 400) this.log.shift();
    this.onLog?.(entry);
  }

  private me(e: ChatEvent): PlayerRecord {
    return this.world.playerOf(e.platform, e.userId);
  }

  private join(e: ChatEvent, args: string): string {
    const r = this.world.register({ platform: e.platform, platformUserId: e.userId, username: e.username, position: args, at: e.at, onAir: this.director.onAirClubs() });
    if (!r.created) {
      if (r.player.status === 'retired') throw new CommandRejected('Pemainmu sudah pensiun');
      throw new CommandRejected(`Kamu sudah terdaftar: ${r.player.displayName}, ${r.player.position} di ${r.club.name}`);
    }
    const note = this.director.onJoin(r.player);
    return `Selamat datang ${r.player.displayName}! ${r.player.position} di ${r.club.name}, OVR ${r.player.overall}. ${note}`;
  }

  private transfer(e: ChatEvent, args: string): string | FreeReply {
    const p = this.me(e);
    if (!args) {
      const t = this.world.repo.transfers({ playerId: p.id, limit: 1 })[0];
      const hint = 'Ketik !transfer <nama klub> untuk meminta pindah';
      return { free: true, message: p.wishClubId ? `Keinginan pindah: ${this.world.club(p.wishClubId).name}. Diproses saat bursa dibuka` : t ? `Terakhir: ${t.reason}. ${hint}` : hint };
    }
    if (/^batal$/i.test(args)) {
      this.world.wishTransfer(p, null, e.at);
      return 'Permintaan transfer dibatalkan';
    }
    const c = findClub(args);
    if (!c || !this.world.season.clubIds.includes(c.id)) throw new CommandRejected(`Klub "${args.slice(0, 20)}" tidak ditemukan`);
    if (c.id === p.clubId) throw new CommandRejected(`Kamu sudah bermain di ${c.name}`);
    this.world.wishTransfer(p, this.world.club(c.id), e.at);
    this.director.toast(p.displayName, `ingin pindah ke ${c.name}`, 'info');
    return `Permintaan ke ${c.name} dicatat, dinilai saat bursa transfer berikutnya`;
  }
}
