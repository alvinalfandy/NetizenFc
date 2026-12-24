import { type GraphicsQuality, type MatchKindView, PhaseCode, type PhaseCodeValue, type SceneType, type TeamMatchStats } from '@nfc/shared';
import type { ChatOutcome, LeaderKey, LogLevel, SpeedMode } from './types.ts';

export const SCENE_LABELS: Record<SceneType, string> = {
  idle: 'Layar jeda', preview: 'Pratinjau laga', lineup: 'Susunan pemain', live: 'Laga berjalan', halftime: 'Turun minum', fulltime: 'Laga selesai', season: 'Penutup musim',
};

export const PHASE_LABELS: Record<PhaseCodeValue, string> = {
  [PhaseCode.PreKickoff]: 'Menunggu kick-off', [PhaseCode.Play]: 'Bola bergulir', [PhaseCode.DeadBall]: 'Bola mati', [PhaseCode.Goal]: 'Gol', [PhaseCode.HalfTime]: 'Turun minum',
  [PhaseCode.FullTime]: 'Peluit akhir',
};

export const KIND_LABELS: Record<MatchKindView, string> = { league: 'Liga', exhibition: 'Persahabatan', rookie: 'Rookie' };

export const SPEEDS: readonly { mode: SpeedMode; label: string }[] = [
  { mode: 'broadcast', label: 'Siaran' },
  { mode: 'realtime', label: 'Waktu nyata' },
  { mode: 'fast2', label: '2x' },
  { mode: 'fast4', label: '4x' },
  { mode: 'fast8', label: '8x' },
  { mode: 'max', label: 'Maksimum' },
];
export const speedLabel = (m: SpeedMode): string => SPEEDS.find((s) => s.mode === m)!.label;

export const LEVEL_LABELS: Record<LogLevel, string> = { debug: 'Rinci', info: 'Info', warn: 'Peringatan', error: 'Galat' };

export const OUTCOME_LABELS: Record<ChatOutcome, string> = {
  ok: 'Diterima', chat: 'Obrolan', cooldown: 'Masih jeda', rejected: 'Ditolak', filtered: 'Disensor', dropped: 'Dibuang', ignored: 'Diabaikan', error: 'Galat',
};
/** Server mengirim alasan moderasi sebagai kode, misalnya "Ditolak: promo" atau "Nama ditolak: profanity". */
const MODERATION: Record<string, string> = {
  profanity: 'mengandung kata kasar', promo: 'mengandung kata promosi', reserved: 'memakai nama yang dilindungi', empty: 'kosong atau tanpa huruf', link: 'mengandung tautan',
};
export function moderationReason(message: string): string | null {
  const code = /itolak: (\w+)$/.exec(message)?.[1];
  return (code && MODERATION[code]) || null;
}

/** Hasil yang berarti komentar sampai ke permainan. */
export const isAccepted = (o: ChatOutcome): boolean => o === 'ok' || o === 'chat';

export const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  auto: 'Otomatis', high: 'Tinggi', medium: 'Sedang', low: 'Rendah', canvas: 'Kanvas 2D',
};

export const LEADER_LABELS: Record<LeaderKey, string> = { goals: 'Gol', assists: 'Assist', cleanSheets: 'Clean sheet', rating: 'Rating', motm: 'Pemain terbaik laga' };

export interface StatDef {
  key: keyof TeamMatchStats;
  label: string;
  digits?: number;
  unit?: string;
  /** Nilai sudah berupa persen, jadi panjang batang memakai skala 0 sampai 100. */
  percent?: boolean;
}

/** Semua angka TeamMatchStats, dikelompokkan seperti cara orang membaca laga. */
export const STAT_GROUPS: readonly { title: string; stats: readonly StatDef[] }[] = [
  {
    title: 'Serangan',
    stats: [
      { key: 'goals', label: 'Gol' }, { key: 'xg', label: 'Peluang gol (xG)', digits: 2 }, { key: 'shots', label: 'Tembakan' }, { key: 'shotsOnTarget', label: 'Tepat sasaran' },
      { key: 'shotsOffTarget', label: 'Meleset' }, { key: 'shotsBlocked', label: 'Diblok' }, { key: 'corners', label: 'Sepak pojok' }, { key: 'offsides', label: 'Offside' },
    ],
  },
  {
    title: 'Penguasaan',
    stats: [
      { key: 'possession', label: 'Penguasaan bola', unit: '%', percent: true }, { key: 'passes', label: 'Umpan' }, { key: 'passesCompleted', label: 'Umpan sukses' },
      { key: 'passAccuracy', label: 'Akurasi umpan', unit: '%', percent: true }, { key: 'crosses', label: 'Umpan silang' }, { key: 'dribblesWon', label: 'Dribel sukses' },
      { key: 'throwIns', label: 'Lemparan ke dalam' },
    ],
  },
  { title: 'Bertahan', stats: [{ key: 'tackles', label: 'Tekel menang' }, { key: 'interceptions', label: 'Intersep' }, { key: 'saves', label: 'Penyelamatan' }] },
  {
    title: 'Disiplin dan tenaga',
    stats: [{ key: 'fouls', label: 'Pelanggaran' }, { key: 'yellow', label: 'Kartu kuning' }, { key: 'red', label: 'Kartu merah' }, { key: 'distance', label: 'Jarak tempuh', digits: 1, unit: ' km' }],
  },
];
