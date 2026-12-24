/**
 * Efek hiasan untuk pendukung dan pengumuman. Bentuknya sengaja hanya berisi tampilan: tidak ada id
 * pemain, atribut, atau laga di dalamnya, sehingga sebuah gift mustahil mengubah pertandingan.
 */
export type CosmeticEvent =
  | { kind: 'stadium'; power: number }
  | { kind: 'confetti'; power: number }
  | { kind: 'thanks'; name: string; text: string }
  | { kind: 'spotlight'; name: string }
  | { kind: 'announcement'; title: string; text: string };

export const BOARD_SLOTS = 4;
export const BOARD_LENGTH = 24;

/** Efek untuk satu gift. Jumlahnya hanya menambah kemeriahan, dan itu pun dibatasi. */
export function giftEffects(name: string, what: string, count: number): CosmeticEvent[] {
  const power = Math.min(1.4, 0.6 + Math.log10(Math.max(1, count)) * 0.3);
  return [{ kind: 'thanks', name, text: `Terima kasih atas ${what}` }, { kind: 'confetti', power }, { kind: 'stadium', power }, { kind: 'spotlight', name }];
}

/** Rapikan tulisan papan LED: satu baris, tanpa karakter kontrol, panjang dibatasi. */
export function cleanBoard(text: string): string {
  return text.normalize('NFKC').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, BOARD_LENGTH);
}
