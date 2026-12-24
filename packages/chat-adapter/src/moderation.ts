/**
 * Moderasi nama dan komentar. Semua teks penonton melewati kelas ini sebelum disimpan
 * atau ditampilkan. Hasilnya teks polos; tidak pernah diperlakukan sebagai HTML atau perintah.
 */
const BLOCKED = [
  'anjing', 'anjg', 'anjir', 'bangsat', 'bgst', 'kontol', 'kntl', 'memek', 'mmk', 'ngentot', 'ngntt', 'entot', 'jancok', 'jancuk', 'bajingan',
  'goblok', 'gblk', 'tolol', 'pepek', 'jembut', 'pelacur', 'lonte', 'bokep', 'ngocok', 'coli', 'bugil', 'telanjang', 'setan', 'iblis', 'kafir',
  'fuck', 'fck', 'shit', 'bitch', 'cunt', 'pussy', 'dick', 'nigger', 'nigga', 'faggot', 'rape', 'porn', 'hitler', 'nazi', 'isis',
];
/** Promosi yang tidak boleh muncul di siaran. */
const PROMO = ['slotgacor', 'gacor', 'judol', 'judionline', 'togel', 'maxwin', 'depo', 'pinjol', 'bonanza', 'scatter'];
const RESERVED = ['admin', 'moderator', 'official', 'netizenfc', 'tiktok', 'system', 'sistem', 'wasit'];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', $: 's', '!': 'i' };

export const LIMITS = { comment: 200, name: 16, username: 32 } as const;

export interface ModerationResult {
  ok: boolean;
  text: string;
  reason: 'profanity' | 'promo' | 'link' | 'reserved' | 'empty' | null;
}

/** Bentuk pembanding: huruf kecil, tanpa aksen, angka pengganti huruf dikembalikan, huruf berulang dirapatkan. */
function skeleton(s: string): string {
  let t = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  t = t.replace(/[0134578 9@$!]/g, (c) => LEET[c] ?? c);
  t = t.replace(/[^a-z]/g, '');
  return t.replace(/(.)\1+/g, '$1');
}
const squeeze = (w: string): string => w.replace(/(.)\1+/g, '$1');
const BAD = BLOCKED.map(squeeze);
const AD = PROMO.map(squeeze);
// Kata pendek mudah muncul di dalam kata wajar, jadi hanya dicocokkan sebagai kata utuh.
const contains = (sk: string, words: readonly string[]): boolean => words.some((w) => (w.length >= 5 ? sk.includes(w) : sk === w));

/** Buang karakter kontrol, penanda arah teks, zero-width, dan spasi ganda. */
export function sanitizeText(s: string, max: number): string {
  const clean = s
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff0-\uffff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...clean].slice(0, max).join('');
}

export class ModerationService {
  private readonly extra = new Set<string>();

  addBlockedWord(w: string): void {
    const s = squeeze(skeleton(w));
    if (s.length >= 3) this.extra.add(s);
  }

  comment(raw: string): ModerationResult {
    const text = sanitizeText(raw, LIMITS.comment);
    if (!text) return { ok: false, text: '', reason: 'empty' };
    if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|id|xyz|site|online|link|bet|win|vip|io|me)\b)/i.test(text)) return { ok: false, text, reason: 'link' };
    const reason = this.scan(text);
    return { ok: reason === null, text, reason };
  }

  /** Nama tampilan yang aman di layar. Bila ditolak, dipakai nama pengganti yang stabil dari id pengguna. */
  displayName(raw: string, userId: string): ModerationResult {
    const base = sanitizeText(raw, 64).replace(/^@+/, '');
    // Hanya huruf, angka, dan beberapa tanda baca; emoji dan simbol dibuang.
    const text = [...base.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/[._-]{2,}/g, '_').trim()].slice(0, LIMITS.name).join('').replace(/^[ ._-]+|[ ._-]+$/g, '');
    const fallback = `Netizen${String(hashId(userId) % 9000 + 1000)}`;
    if (text.length < 2 || !/\p{L}/u.test(text)) return { ok: false, text: fallback, reason: 'empty' };
    const reason = this.scan(text) ?? (RESERVED.some((r) => skeleton(text).includes(squeeze(r))) ? 'reserved' : null);
    return reason ? { ok: false, text: fallback, reason } : { ok: true, text, reason: null };
  }

  private scan(text: string): 'profanity' | 'promo' | null {
    const whole = skeleton(text);
    const parts = text.split(/[\s._-]+/).map(skeleton);
    if (contains(whole, BAD) || parts.some((p) => contains(p, BAD)) || [...this.extra].some((w) => whole.includes(w))) return 'profanity';
    if (contains(whole, AD) || parts.some((p) => contains(p, AD))) return 'promo';
    return null;
  }
}

function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
