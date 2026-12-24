import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Server permainan yang dipakai saat pengembangan; portnya sama dengan NFC_PORT milik server. */
const host = `127.0.0.1:${process.env.NFC_PORT || 4310}`;

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, '../../dist/web/admin'),
    emptyOutDir: true,
    target: 'es2022',
  },
  server: { port: 4321, strictPort: true, proxy: { '/api': `http://${host}`, '/assets': `http://${host}`, '/broadcast': `http://${host}`, '/ws': { target: `ws://${host}`, ws: true } } },
});
