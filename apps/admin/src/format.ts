const cache = new Map<number, Intl.NumberFormat>();

export function num(v: number, digits = 0): string {
  let f = cache.get(digits);
  if (!f) {
    f = new Intl.NumberFormat('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    cache.set(digits, f);
  }
  return f.format(v);
}

export const signed = (v: number): string => (v > 0 ? `+${num(v)}` : num(v));

const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const shortTimeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
const dateTimeFmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const clockTime = (at: number): string => timeFmt.format(at);
export const shortTime = (at: number): string => shortTimeFmt.format(at);
export const dateTime = (at: number): string => dateTimeFmt.format(at);

export function bytes(n: number): string {
  if (n >= 1048576) return `${num(n / 1048576, 1)} MB`;
  return `${num(Math.max(1, Math.round(n / 1024)))} KB`;
}

/** "2 jam 14 mnt", "3 mnt 20 dtk", "12 dtk". */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} dtk`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} mnt ${s % 60} dtk` : `${m} mnt`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h} jam ${m % 60} mnt` : `${h} jam`;
  return `${Math.floor(h / 24)} hari ${h % 24} jam`;
}

/** Menit tampilan: 67' atau 45+2'. */
export const matchMinute = (m: { minute: number; added: number }): string => (m.added > 0 ? `${m.minute}+${m.added}'` : `${m.minute}'`);
