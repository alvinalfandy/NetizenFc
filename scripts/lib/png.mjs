/** Pembaca PNG 8-bit minimal, cukup untuk memeriksa isi screenshot tanpa dependency tambahan. */
import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

export function readPng(path) {
  const b = readFileSync(path);
  let o = 8;
  let width = 0;
  let height = 0;
  let ch = 4;
  const data = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o);
    const type = b.toString('latin1', o + 4, o + 8);
    const c = b.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') {
      width = c.readUInt32BE(0);
      height = c.readUInt32BE(4);
      ch = c[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') data.push(c);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * ch;
  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= ch ? px[y * stride + x - ch] : 0;
      const u = y > 0 ? px[(y - 1) * stride + x] : 0;
      const d = y > 0 && x >= ch ? px[(y - 1) * stride + x - ch] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = u;
      else if (f === 3) p = (a + u) >> 1;
      else if (f === 4) {
        const q = a + u - d;
        const pa = Math.abs(q - a);
        const pb = Math.abs(q - u);
        const pc = Math.abs(q - d);
        p = pa <= pb && pa <= pc ? a : pb <= pc ? u : d;
      }
      px[y * stride + x] = (v + p) & 255;
    }
  }
  return { width, height, ch, px };
}

/** Ringkasan isi gambar: banyaknya warna berbeda dan bagian yang berwarna rumput. */
export function describePng(path) {
  const { width, height, ch, px } = readPng(path);
  const colors = new Set();
  let green = 0;
  let n = 0;
  for (let y = 0; y < height; y += 7) {
    for (let x = 0; x < width; x += 7) {
      const i = (y * width + x) * ch;
      const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
      colors.add((r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3));
      if (g > r * 1.35 && g > b * 1.2 && g > 45) green++;
      n++;
    }
  }
  return { width, height, colors: colors.size, green: green / n };
}
