import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(import.meta.dirname, '../../dist/web/broadcast'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { index: resolve(import.meta.dirname, 'index.html'), sandbox: resolve(import.meta.dirname, 'sandbox.html'), bench: resolve(import.meta.dirname, 'bench.html') } },
  },
  server: { port: 4320, strictPort: true, proxy: { '/api': 'http://127.0.0.1:4310', '/assets': 'http://127.0.0.1:4310', '/ws': { target: 'ws://127.0.0.1:4310', ws: true } } },
});
