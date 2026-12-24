import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '../config.ts';
import type { Logger } from '../logger.ts';

export interface Ctx {
  req: IncomingMessage;
  url: URL;
  params: Record<string, string>;
  body: Record<string, unknown>;
}
type Handler = (c: Ctx) => unknown | Promise<unknown>;

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8',
};

export const isLoopback = (h: string): boolean => h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';

/** Router kecil: rute API berbentuk "GET /api/players/:id" dan penyaji berkas statis. */
export class Http {
  readonly server: Server;
  private readonly routes: { method: string; parts: string[]; fn: Handler; open: boolean }[] = [];
  private readonly mounts: { prefix: string; dir: string; spa: boolean }[] = [];

  constructor(private readonly cfg: AppConfig, private readonly log: Logger) {
    this.server = createServer((req, res) => {
      this.handle(req, res).catch((err) => {
        this.log.error('http', `${req.method} ${req.url}`, err);
        if (!res.headersSent) this.json(res, 500, { error: 'Galat internal server' });
        else res.end();
      });
    });
    this.server.keepAliveTimeout = 8000;
  }

  /** `open` = boleh tanpa token walau server dibuka ke jaringan (hanya untuk pemeriksaan kesehatan). */
  on(route: string, fn: Handler, open = false): void {
    const [method, path] = route.split(' ') as [string, string];
    this.routes.push({ method, parts: path.split('/').filter(Boolean), fn, open });
  }

  mount(prefix: string, dir: string, spa = false): void {
    this.mounts.push({ prefix, dir, spa });
  }

  /**
   * Penjaga akses. Server lokal hanya melayani nama host lokal (mencegah DNS rebinding) dan menolak
   * permintaan lintas situs, sehingga halaman web lain di browser tidak bisa mengendalikan permainan.
   */
  allowed(req: IncomingMessage): boolean {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
    const local = isLoopback(this.cfg.host);
    if (local && !isLoopback(host)) return false;
    const origin = req.headers.origin;
    if (origin && origin !== 'null') {
      try {
        if (new URL(origin).host.toLowerCase() !== (req.headers.host ?? '').toLowerCase()) return false;
      } catch {
        return false;
      }
    } else if (origin === 'null') return false;
    return true;
  }

  private authorized(req: IncomingMessage, url: URL): boolean {
    if (!this.cfg.adminToken) return isLoopback(this.cfg.host);
    const h = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? url.searchParams.get('token') ?? '';
    const a = Buffer.from(h);
    const b = Buffer.from(this.cfg.adminToken);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** WebSocket admin membawa log dan metrik, jadi butuh izin yang sama dengan API. */
  allowSocket(req: IncomingMessage): boolean {
    const url = new URL(req.url ?? '/', 'http://x');
    return this.allowed(req) && (url.pathname !== '/ws/admin' || this.authorized(req, url));
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    const s = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(s), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(s);
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!this.allowed(req)) {
      this.json(res, 403, { error: 'Asal permintaan tidak diizinkan' });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      await this.api(req, res, url);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      this.json(res, 405, { error: 'Metode tidak didukung' });
      return;
    }
    this.file(req, res, url.pathname);
  }

  private async api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const parts = url.pathname.split('/').filter(Boolean);
    for (const r of this.routes) {
      if (r.method !== req.method || r.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const ok = r.parts.every((p, i) => {
        if (p.startsWith(':')) {
          params[p.slice(1)] = decodeURIComponent(parts[i]!);
          return true;
        }
        return p === parts[i];
      });
      if (!ok) continue;
      if (!r.open && !this.authorized(req, url)) {
        this.json(res, 401, { error: 'Butuh token admin' });
        return;
      }
      try {
        let body: Record<string, unknown> = {};
        if (req.method !== 'GET') {
          // Formulir lintas situs tidak bisa mengirim jenis isi ini tanpa izin, jadi sekaligus menolak CSRF.
          if (!(req.headers['content-type'] ?? '').includes('application/json')) throw new HttpError(415, 'Kirim JSON');
          body = await readJson(req);
        }
        this.json(res, 200, (await r.fn({ req, url, params, body })) ?? { ok: true });
      } catch (err) {
        if (err instanceof HttpError) this.json(res, err.status, { error: err.message });
        else {
          this.log.error('api', `${req.method} ${url.pathname}`, err);
          this.json(res, 400, { error: err instanceof Error ? err.message : 'Permintaan gagal' });
        }
      }
      return;
    }
    this.json(res, 404, { error: 'Rute tidak ditemukan' });
  }

  private file(req: IncomingMessage, res: ServerResponse, pathname: string): void {
    const m = this.mounts.filter((x) => pathname === x.prefix.replace(/\/$/, '') || pathname.startsWith(x.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
    if (!m) {
      this.json(res, 404, { error: 'Tidak ditemukan' });
      return;
    }
    if (pathname === m.prefix.replace(/\/$/, '') && m.prefix !== '/') {
      res.writeHead(302, { location: m.prefix });
      res.end();
      return;
    }
    let rel: string;
    try {
      rel = normalize(decodeURIComponent(pathname.slice(m.prefix.length)));
    } catch {
      this.json(res, 400, { error: 'Alamat tidak sah' });
      return;
    }
    let file = join(m.dir, rel === '.' || rel === '' ? 'index.html' : rel);
    // Jalur harus tetap berada di dalam folder yang disajikan.
    if (file !== m.dir && !file.startsWith(m.dir + sep)) {
      this.json(res, 403, { error: 'Jalur tidak diizinkan' });
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) {
      const index = join(m.dir, 'index.html');
      if (m.spa && !extname(file) && existsSync(index)) file = index;
      else {
        this.json(res, 404, { error: 'Berkas tidak ditemukan' });
        return;
      }
    }
    const st = statSync(file);
    const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const hashed = /-[A-Za-z0-9_-]{8}\.\w+$/.test(file);
    const headers: Record<string, string | number> = {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', etag, 'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    };
    if (extname(file) === '.html') {
      headers['content-security-policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-src 'self'; object-src 'none'; base-uri 'self'";
    }
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    res.writeHead(200, { ...headers, 'content-length': st.size });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
  }
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 65_536) {
        reject(new HttpError(413, 'Isi permintaan terlalu besar'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (size === 0) {
        resolve({});
        return;
      }
      try {
        const v: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('bukan objek');
        resolve(v as Record<string, unknown>);
      } catch {
        reject(new HttpError(400, 'JSON tidak sah'));
      }
    });
    req.on('error', reject);
  });
}
