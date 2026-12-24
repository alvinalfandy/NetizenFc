import type { AdminMessage, ChatLogEntry, ClientPerf, ClubSummary, DirectorStatus, LogEntry, MetricSample, QueueStats, ServerStatus, SpeedMode } from './types.ts';
import { ApiError, get, getToken, post } from './api.ts';
import { createStore, useStore } from './store.ts';
import { toast } from './toast.ts';

export type Conn = 'connecting' | 'online' | 'offline' | 'locked';

export interface LiveState {
  conn: Conn;
  /** Waktu percobaan sambung berikutnya, null selagi mencoba. */
  retryAt: number | null;
  /** Naik ketika data liga mungkin berubah; halaman memuat ulang datanya. */
  rev: number;
  /** Jam server dikurangi jam browser, milidetik. */
  skew: number;
  /** Reset sedang berjalan: server memang akan mati sebentar. */
  resetting: boolean;
  status: DirectorStatus | null;
  /** Bagian status yang tidak dikirim lewat WebSocket: musim, jumlah penonton, sumber chat. */
  base: ServerStatus | null;
  clubs: readonly ClubSummary[];
  logs: readonly LogEntry[];
  chat: readonly ChatLogEntry[];
  metrics: readonly MetricSample[];
  perf: readonly ClientPerf[];
  /** FPS terendah dari semua layar siaran, dikumpulkan sejak dashboard dibuka. */
  fps: readonly { at: number; v: number | null }[];
  queue: QueueStats | null;
}

const KEEP_LOGS = 500;
const KEEP_CHAT = 400;
const KEEP_SAMPLES = 600;
/** Server mengirim metrik tiap detik; diam selama ini berarti sambungan mati diam-diam. */
const SILENT_MS = 15_000;

const live = createStore<LiveState>({
  conn: 'connecting', retryAt: null, rev: 0, skew: 0, resetting: false, status: null, base: null, clubs: [], logs: [], chat: [], metrics: [], perf: [], fps: [], queue: null,
});

export const useLive = <S>(pick: (s: LiveState) => S): S => useStore(live, pick);

// Seribu komentar bisa tiba dalam satu detik. Pesan digabung agar React cukup menggambar beberapa kali.
let draft: LiveState | null = null;
const peek = (): LiveState => draft ?? live.get();

function patch(p: Partial<LiveState>, now = false): void {
  if (!draft) setTimeout(flush, 60);
  draft = { ...peek(), ...p };
  if (now) flush();
}

function flush(): void {
  if (!draft) return;
  const next = draft;
  draft = null;
  live.set(next);
}

const tail = <T>(list: readonly T[], keep: number): readonly T[] => (list.length > keep ? list.slice(-keep) : list);

// --- Sambungan ------------------------------------------------------------------------------------

let ws: WebSocket | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let tries = 0;
let heardAt = 0;
/** Nomor percobaan terakhir; percobaan yang kedahuluan percobaan baru berhenti sendiri. */
let attempt = 0;

export function connectNow(): void {
  clearTimeout(timer);
  void connect();
}

async function connect(): Promise<void> {
  clearTimeout(timer);
  drop();
  patch({ retryAt: null }, true);
  const mine = ++attempt;
  let base: ServerStatus;
  try {
    // Lewat HTTP dulu: penolakan token dan server mati tidak bisa dibedakan dari kegagalan WebSocket.
    base = await get<ServerStatus>('/api/status');
  } catch (err) {
    if (mine !== attempt) return;
    if (err instanceof ApiError && err.status === 401) patch({ conn: 'locked' }, true);
    else retry();
    return;
  }
  if (mine !== attempt) return;
  const token = getToken();
  const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/admin${token ? `?token=${encodeURIComponent(token)}` : ''}`);
  ws = sock;
  sock.onmessage = (e) => {
    if (ws === sock) receive(JSON.parse(String(e.data)) as AdminMessage, base);
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    retry();
  };
}

function drop(): void {
  const old = ws;
  ws = null;
  old?.close();
}

function retry(): void {
  const wait = Math.min(8000, 500 * 1.7 ** tries++) + Math.random() * 250;
  patch({ conn: 'offline', retryAt: Date.now() + wait }, true);
  timer = setTimeout(() => void connect(), wait);
}

function receive(m: AdminMessage, base: ServerStatus): void {
  heardAt = Date.now();
  const s = peek();
  switch (m.t) {
    case 'hello': {
      const reborn = s.base !== null && s.base.instance !== base.instance;
      if (s.conn === 'offline') toast.ok(s.resetting && reborn ? 'Dunia baru siap' : 'Server tersambung lagi');
      tries = 0;
      announced = m.status.sim.active ? 0 : m.status.sim.startedAt;
      patch({ conn: 'online', retryAt: null, resetting: false, rev: s.rev + 1, status: m.status, base, logs: m.logs, chat: m.chat, metrics: m.metrics, ...(reborn ? { fps: [] } : {}) }, true);
      void refreshClubs();
      break;
    }
    case 'log':
      patch({ logs: tail([...s.logs, m.e], KEEP_LOGS) });
      break;
    case 'chat':
      patch({ chat: tail([...s.chat, m.e], KEEP_CHAT) });
      break;
    case 'metrics': {
      const low = m.perf.length ? Math.min(...m.perf.map((p) => p.fps)) : null;
      patch({
        skew: m.s.at - Date.now(), queue: m.queue, perf: m.perf, metrics: tail([...s.metrics, m.s], KEEP_SAMPLES), fps: tail([...s.fps, { at: m.s.at, v: low }], KEEP_SAMPLES),
      });
      if (applyStatus(m.status)) void refreshStatus();
      break;
    }
  }
}

/** Waktu mulai simulasi terakhir yang hasilnya sudah dikabarkan. */
let announced = 0;

/**
 * Catat status baru. true bila klasemen, jadwal, atau karier pemain mungkin ikut berubah.
 * Simulasi pendek bisa mulai dan selesai di antara dua kiriman, jadi akhirnya dikenali dari waktu mulainya.
 */
function applyStatus(next: DirectorStatus): boolean {
  const s = peek();
  const prev = s.status;
  const { sim } = next;
  const ended = !sim.active && sim.startedAt > announced;
  if (ended) {
    announced = sim.startedAt;
    if (sim.done >= sim.total) toast.ok(`${sim.label} selesai`);
    else toast.error(`${sim.label} berhenti di ${sim.done} dari ${sim.total} matchday. Penyebabnya ada di log server.`);
  }
  const changed = ended || !prev || prev.match?.id !== next.match?.id || prev.sim.done !== sim.done || (next.scene.type === 'fulltime' && prev.scene.type !== 'fulltime');
  patch({ status: next, ...(changed ? { rev: s.rev + 1 } : {}) });
  followFinish(next);
  return changed;
}

/** Ambil status penuh sekarang juga, misalnya tepat setelah sebuah tombol ditekan. */
export async function refreshStatus(): Promise<void> {
  try {
    const base = await get<ServerStatus>('/api/status');
    const old = peek().base;
    applyStatus(base);
    // Langsung digambar supaya layar sudah berubah saat kabar berhasil muncul.
    patch({ base }, true);
    if (!old || old.season.id !== base.season.id || old.season.matchday !== base.season.matchday || old.viewers !== base.viewers) void refreshClubs();
  } catch {
    // Kegagalan sambungan sudah ditangani lewat WebSocket.
  }
}

export async function refreshClubs(): Promise<void> {
  try {
    patch({ clubs: await get<ClubSummary[]>('/api/clubs') });
  } catch {
    // Daftar lama tetap dipakai sampai sambungan pulih.
  }
}

export function markResetting(): void {
  patch({ resetting: true }, true);
}

/** Gabungkan riwayat log dari API dengan entri yang masuk lewat WebSocket selagi permintaan berjalan. */
export function mergeLogs(history: readonly LogEntry[]): void {
  const last = history.at(-1);
  const fresh = last ? peek().logs.filter((e) => e.at > last.at) : peek().logs;
  patch({ logs: tail([...history, ...fresh], KEEP_LOGS) });
}

export function mergeMetrics(history: readonly MetricSample[]): void {
  const first = peek().metrics[0];
  const older = first ? history.filter((s) => s.at < first.at) : history;
  if (older.length) patch({ metrics: tail([...older, ...peek().metrics], KEEP_SAMPLES) });
}

// --- Kendali laga yang butuh beberapa langkah -------------------------------------------------------

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Satu permintaan hanya melewati satu adegan, jadi ulangi sampai bola benar-benar bergulir. */
export async function kickOff(): Promise<void> {
  await post('/api/match/start');
  for (let i = 0; i < 40; i++) {
    await wait(150);
    const s = await get<ServerStatus>('/api/status');
    applyStatus(s);
    patch({ base: s });
    if (s.scene.type === 'live' || s.sim.active) return;
    if (s.scene.type === 'preview' || s.scene.type === 'lineup' || s.scene.type === 'halftime') await post('/api/match/skip');
  }
}

let finishing: { matchId: string; back: SpeedMode | null; busy: boolean } | null = null;

/** Selesaikan laga yang tampil secepatnya. Server tidak mengembalikan kecepatan, jadi dilakukan di sini. */
export async function finishMatch(): Promise<void> {
  const s = peek().status;
  if (!s?.match) throw new Error('tidak ada laga di layar');
  const back = s.speed === 'max' ? null : s.speed === 'broadcast' && s.realtimeNext ? 'realtime' : s.speed;
  if (s.paused) await post('/api/match/pause', { paused: false });
  await post('/api/sim/match');
  finishing = { matchId: s.match.id, back, busy: false };
  await refreshStatus();
}

function followFinish(s: DirectorStatus): void {
  const job = finishing;
  if (!job || job.busy) return;
  const over = s.match?.id !== job.matchId || s.scene.type === 'fulltime';
  if (!over && s.scene.type === 'live') return;
  if (over) finishing = null;
  // Kecepatan sudah diganti orang lain selagi menunggu: jangan ditimpa.
  if (over && (!job.back || s.speed !== 'max')) return;
  job.busy = true;
  const step = over ? post('/api/match/speed', { mode: job.back }) : post('/api/match/skip');
  step.catch(() => undefined).finally(() => {
    job.busy = false;
    if (over) void refreshStatus();
  });
}

// --- Mulai ------------------------------------------------------------------------------------------

let started = false;
export function startLive(): void {
  if (started) return;
  started = true;
  void connect();
  setInterval(() => {
    const s = peek();
    if (s.conn !== 'online') return;
    if (Date.now() - heardAt > SILENT_MS) {
      drop();
      retry();
    } else if (!document.hidden && !s.resetting) void refreshStatus();
  }, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && peek().conn === 'offline') connectNow();
  });
}
