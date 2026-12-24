/** Papan LED di tepi lapangan. Semua merek fiktif. */
type Ad = readonly [text: string, background: string, color: string];

const ADS: readonly Ad[] = [
  ['NETIZEN FC', '#1DF27A', '#07101F'], ['KETIK !JOIN SEKARANG', '#0A1428', '#1DF27A'], ['KOPI SATSET', '#7C3F1D', '#FFF3DC'], ['GASKEUN ENERGI', '#FACC15', '#111111'], ['BAKSO METEOR', '#DC2626', '#FFFFFF'],
  ['SINYAL KUAT 7G', '#0EA5E9', '#FFFFFF'], ['OJEK ANTARIKSA', '#4C1D95', '#C4B5FD'], ['SAMBAL GALAK', '#EA580C', '#FFFFFF'], ['KASUR AMBRUK', '#F8FAFC', '#1E3A8A'], ['DARI KOMENTAR JADI LEGENDA', '#0F1D38', '#F5C542'],
];
/** Tempat tulisan khusus menggantikan merek fiktif, tersebar supaya selalu ada yang terlihat kamera. */
const SLOTS = [2, 7, 4, 9, 6, 3, 8] as const;

/** Gambar satu putaran papan ke `c`. `custom` berisi tulisan dari admin atau nama pendukung. */
export function drawAds(c: HTMLCanvasElement, custom: readonly string[] = []): void {
  const g = c.getContext('2d')!;
  const list: Ad[] = [...ADS];
  custom.slice(0, SLOTS.length).forEach((t, i) => {
    list[SLOTS[i]!] = [t.toUpperCase(), i % 2 ? '#0F1D38' : '#F5C542', i % 2 ? '#F5C542' : '#0F1D38'];
  });
  const w = c.width / list.length;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  list.forEach(([text, bg, fg], i) => {
    g.fillStyle = bg;
    g.fillRect(i * w, 0, w + 1, c.height);
    g.fillStyle = fg;
    let size = c.height * 0.78;
    do {
      g.font = `900 ${size}px "Big Shoulders Variable", "Arial Narrow", sans-serif`;
      size -= 2;
    } while (g.measureText(text).width > w - 36 && size > 14);
    g.fillText(text, i * w + w / 2, c.height * 0.55);
  });
}
