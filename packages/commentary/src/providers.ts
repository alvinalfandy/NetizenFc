import type { CommentaryLine } from './engine.ts';

/**
 * Titik sambung untuk suara dan narasi di masa depan. Versi development tidak memakai
 * layanan berbayar: TTS memakai suara bawaan browser, narasi memakai template lokal.
 */
export interface TtsProvider {
  readonly name: string;
  /** Audio siap putar, atau null bila provider menyerahkan sintesis ke klien. */
  synthesize(text: string, opts: { urgent: boolean }): Promise<Uint8Array | null>;
}

export interface NarrationProvider {
  readonly name: string;
  /** Boleh memoles kalimat template. Harus mengembalikan null bila lambat atau gagal, agar siaran tidak tertahan. */
  polish(line: CommentaryLine, timeoutMs: number): Promise<string | null>;
}

/** Bawaan: teks saja, sintesis (bila diaktifkan) dilakukan Web Speech API di browser. */
export class ClientSideTts implements TtsProvider {
  readonly name = 'browser';
  synthesize(): Promise<null> {
    return Promise.resolve(null);
  }
}

export class LocalNarration implements NarrationProvider {
  readonly name = 'template';
  polish(): Promise<null> {
    return Promise.resolve(null);
  }
}
