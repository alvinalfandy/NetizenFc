import type { ChatEvent, ChatEventKind, ChatHandler, ChatProvider, ChatProviderStatus } from './types.ts';

const NAMES = [
  'Alvin', 'Budi', 'Citra', 'Dewa', 'Eka', 'Farhan', 'Gita', 'Hafiz', 'Intan', 'Jojo', 'Kiki', 'Lala', 'Mira', 'Nando', 'Oka', 'Putri', 'Qori', 'Reno',
  'Sasa', 'Tegar', 'Umar', 'Vira', 'Wawan', 'Xena', 'Yanto', 'Zidan', 'Bang Jago', 'Mas Bro', 'Si Kancil', 'Raja Dribel', 'Tukang Gol', 'Kiper Galau',
  'Anak Kos', 'Mbak Yuni', 'Pakde Joko', 'Bocil Epep', 'Sultan Bekasi', 'Neng Geulis', 'Ucok Baba', 'Bli Wayan',
];
const POS = ['', '', 'ST', 'GK', 'CB', 'CM', 'LW', 'RW', 'CAM', 'LB', 'RB', 'CDM'];
const PROFILE = ['!profil', '!stat', '!klub', '!karier', '!kontrak', '!trofi'];
const TRAIN = ['!latihan finishing', '!latihan passing', '!latihan pace', '!latihan', '!latihan tackling', '!latihan stamina', '!latihan refleks'];
const TALK = ['gas terus!', 'semangat min', 'GOOOL', 'kapan main ya', 'keren banget ini', 'ayo Bekasi!', 'wasit gimana tuh', 'mantap bang', 'pertama nonton nih'];

export type SimulatedKind = 'join' | 'profile' | 'training' | 'mixed' | 'follow' | 'gift';

/** Simulator live chat: menghasilkan event lewat jalur yang sama persis dengan provider sungguhan. */
export class SimulatedChatProvider implements ChatProvider {
  readonly name = 'simulated';
  private handler: ChatHandler | null = null;
  private seq = 0;
  private received = 0;
  private readonly known: { id: string; name: string }[] = [];

  constructor(private readonly random: () => number = Math.random, private readonly now: () => number = Date.now) {}

  start(handler: ChatHandler): Promise<void> {
    this.handler = handler;
    return Promise.resolve();
  }

  stop(): Promise<void> {
    this.handler = null;
    return Promise.resolve();
  }

  status(): ChatProviderStatus {
    return { name: this.name, connected: this.handler !== null, detail: 'Simulator lokal', received: this.received };
  }

  /** Satu komentar manual dari dashboard. */
  send(username: string, text: string, kind: ChatEventKind = 'comment', gift?: ChatEvent['gift']): ChatEvent {
    const userId = `sim-${username.trim().toLowerCase().replace(/\s+/g, '-')}`;
    const e: ChatEvent = {
      id: `sim-${this.now().toString(36)}-${(++this.seq).toString(36)}`,
      kind, platform: 'simulated', userId, username, text, at: this.now(), ...(gift ? { gift } : {}),
    };
    this.emit(e);
    return e;
  }

  /** Ledakan komentar acak untuk uji beban. */
  burst(count: number, kind: SimulatedKind): number {
    for (let i = 0; i < count; i++) {
      const fresh = kind === 'join' || kind === 'mixed' || this.known.length === 0;
      const u = fresh && (kind !== 'mixed' || this.random() < 0.5 || this.known.length === 0) ? this.newUser() : this.pick(this.known);
      switch (kind) {
        case 'join':
          this.send(u.name, `!join ${this.pick(POS)}`.trim());
          break;
        case 'profile':
          this.send(u.name, this.pick(PROFILE));
          break;
        case 'training':
          this.send(u.name, this.pick(TRAIN));
          break;
        case 'follow':
          this.send(u.name, '', 'follow');
          break;
        case 'gift':
          this.send(u.name, '', 'gift', { name: this.pick(['Mawar', 'Kopi', 'Bola Emas', 'Kembang Api']), count: 1 + Math.floor(this.random() * 5) });
          break;
        default: {
          const r = this.random();
          this.send(u.name, r < 0.35 ? `!join ${this.pick(POS)}`.trim() : r < 0.55 ? this.pick(PROFILE) : r < 0.68 ? this.pick(TRAIN) : r < 0.74 ? '!klasemen' : this.pick(TALK));
        }
      }
    }
    return count;
  }

  private newUser(): { id: string; name: string } {
    const n = `${this.pick(NAMES)}${this.random() < 0.8 ? Math.floor(this.random() * 9999) : ''}`;
    const u = { id: n, name: n };
    this.known.push(u);
    if (this.known.length > 500) this.known.shift();
    return u;
  }

  private pick<T>(a: readonly T[]): T {
    return a[Math.floor(this.random() * a.length)]!;
  }

  private emit(e: ChatEvent): void {
    this.received++;
    this.handler?.(e);
  }
}

/**
 * Titik sambung TikTok LIVE. Sengaja belum terhubung: integrasi menunggu metode resmi dan
 * kebijakan platform diverifikasi. Kelas ini tidak login, tidak meminta cookie, dan tidak
 * menyimpan token. Implementasi nanti cukup mengubah event resmi menjadi ChatEvent.
 */
export class TikTokChatProvider implements ChatProvider {
  readonly name = 'tiktok';
  start(): Promise<void> {
    return Promise.reject(new Error('Integrasi TikTok LIVE belum diaktifkan. Lihat ROADMAP.md.'));
  }
  stop(): Promise<void> {
    return Promise.resolve();
  }
  status(): ChatProviderStatus {
    return { name: this.name, connected: false, detail: 'Belum diaktifkan, menunggu verifikasi kebijakan platform', received: 0 };
  }
}
