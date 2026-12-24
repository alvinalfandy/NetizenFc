import type { ChatEvent } from './types.ts';

export const COMMANDS = [
  'join', 'profil', 'stat', 'latihan', 'posisi', 'klub', 'transfer', 'kontrak', 'topskor', 'klasemen', 'jadwal', 'karier', 'trofi', 'bantuan',
] as const;
export type CommandName = (typeof COMMANDS)[number];

const ALIAS: Record<string, CommandName> = {
  gabung: 'join', ikut: 'join', main: 'join', daftar: 'join', profile: 'profil', stats: 'stat', statistik: 'stat', latih: 'latihan', training: 'latihan', position: 'posisi', pos: 'posisi',
  club: 'klub', tim: 'klub', pindah: 'transfer', contract: 'kontrak', topscore: 'topskor', topscorer: 'topskor', tabel: 'klasemen', table: 'klasemen',
  schedule: 'jadwal', career: 'karier', karir: 'karier', trophy: 'trofi', piala: 'trofi', help: 'bantuan', info: 'bantuan',
};

export interface ParsedCommand {
  name: CommandName;
  args: string;
}

/** Hanya komentar yang diawali "!" dan cocok dengan daftar putih yang dianggap perintah. Sisanya teks biasa. */
export function parseCommand(text: string): ParsedCommand | null {
  const m = /^!\s?([a-zA-Z]{2,12})(?:\s+(.{1,60}))?/.exec(text.trim());
  if (!m) return null;
  const raw = m[1]!.toLowerCase();
  const name = (COMMANDS as readonly string[]).includes(raw) ? (raw as CommandName) : ALIAS[raw];
  if (!name) return null;
  return { name, args: (m[2] ?? '').trim() };
}

/** Jeda per pengguna dan jeda global (untuk perintah yang memenuhi layar), milidetik. */
export const COOLDOWNS: Record<CommandName, { user: number; global: number }> = {
  join: { user: 3_000, global: 0 },
  profil: { user: 45_000, global: 0 },
  stat: { user: 45_000, global: 0 },
  latihan: { user: 180_000, global: 0 },
  posisi: { user: 300_000, global: 0 },
  klub: { user: 45_000, global: 0 },
  transfer: { user: 60_000, global: 0 },
  kontrak: { user: 60_000, global: 0 },
  topskor: { user: 30_000, global: 25_000 },
  klasemen: { user: 30_000, global: 25_000 },
  jadwal: { user: 30_000, global: 25_000 },
  karier: { user: 60_000, global: 0 },
  trofi: { user: 60_000, global: 0 },
  bantuan: { user: 30_000, global: 30_000 },
};

export type CommandOutcome = 'ok' | 'cooldown' | 'rejected' | 'ignored' | 'error';

export interface CommandResult {
  outcome: CommandOutcome;
  command: CommandName | null;
  message: string;
  /** Rincian galat internal untuk log server, tidak ditampilkan ke penonton. */
  detail?: string;
}

/** Balasan yang tidak menghabiskan cooldown, misalnya petunjuk pemakaian sebuah perintah. */
export interface FreeReply {
  message: string;
  free: true;
}

export type CommandHandler = (e: ChatEvent, args: string) => string | FreeReply;

/** Menjalankan perintah lewat handler yang didaftarkan server, dengan cooldown dan isolasi galat. */
export class CommandProcessor {
  private readonly last = new Map<string, number>();
  private readonly global = new Map<CommandName, number>();

  constructor(
    private readonly handlers: Partial<Record<CommandName, CommandHandler>>,
    private readonly cooldowns: Record<CommandName, { user: number; global: number }> = COOLDOWNS,
  ) {}

  process(e: ChatEvent): CommandResult {
    const cmd = parseCommand(e.text);
    if (!cmd) return { outcome: 'ignored', command: null, message: '' };
    const h = this.handlers[cmd.name];
    if (!h) return { outcome: 'ignored', command: cmd.name, message: 'Perintah belum tersedia' };
    const cd = this.cooldowns[cmd.name];
    const key = `${e.platform}:${e.userId}:${cmd.name}`;
    const since = e.at - (this.last.get(key) ?? -Infinity);
    if (since < cd.user) return { outcome: 'cooldown', command: cmd.name, message: `Tunggu ${Math.ceil((cd.user - since) / 1000)} detik lagi` };
    if (cd.global > 0 && e.at - (this.global.get(cmd.name) ?? -Infinity) < cd.global) {
      return { outcome: 'cooldown', command: cmd.name, message: 'Baru saja ditampilkan' };
    }
    this.last.delete(key);
    this.last.set(key, e.at);
    if (this.last.size > 50_000) this.last.delete(this.last.keys().next().value!);
    if (cd.global > 0) this.global.set(cmd.name, e.at);
    try {
      const r = h(e, cmd.args);
      if (typeof r === 'string') return { outcome: 'ok', command: cmd.name, message: r };
      this.last.delete(key);
      return { outcome: 'ok', command: cmd.name, message: r.message };
    } catch (err) {
      if (err instanceof CommandRejected) {
        // Penolakan yang wajar tidak menghabiskan cooldown.
        this.last.delete(key);
        return { outcome: 'rejected', command: cmd.name, message: err.message };
      }
      return { outcome: 'error', command: cmd.name, message: 'Perintah gagal diproses', detail: err instanceof Error ? (err.stack ?? err.message) : String(err) };
    }
  }
}

/** Dilempar handler ketika permintaan sah tetapi tidak bisa dipenuhi. */
export class CommandRejected extends Error {}
