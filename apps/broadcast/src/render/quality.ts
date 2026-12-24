import type { GraphicsQuality } from '@nfc/shared';

export type QualityLevel = Exclude<GraphicsQuality, 'auto'>;

export interface QualityPreset {
  level: QualityLevel;
  label: string;
  antialias: boolean;
  /** Batas lebar kanvas sebenarnya dalam piksel (portrait). Kanvas diperbesar CSS bila layar lebih besar. */
  maxWidth: number;
  shadowPasses: 0 | 1 | 2;
  detail: 'high' | 'medium' | 'low';
  confetti: number;
  rain: number;
  maxFps: 0 | 30;
}

export const PRESETS: Record<QualityLevel, QualityPreset> = {
  high: { level: 'high', label: 'Tinggi', antialias: true, maxWidth: 1080, shadowPasses: 2, detail: 'high', confetti: 420, rain: 500, maxFps: 0 },
  medium: { level: 'medium', label: 'Sedang', antialias: true, maxWidth: 1080, shadowPasses: 1, detail: 'medium', confetti: 260, rain: 260, maxFps: 0 },
  low: { level: 'low', label: 'Rendah', antialias: false, maxWidth: 720, shadowPasses: 0, detail: 'low', confetti: 120, rain: 90, maxFps: 30 },
  canvas: { level: 'canvas', label: 'Canvas 2D', antialias: false, maxWidth: 720, shadowPasses: 0, detail: 'low', confetti: 90, rain: 0, maxFps: 30 },
};

export interface GpuInfo {
  webgl: boolean;
  /** Nama perangkat dari driver, misalnya "Intel UHD Graphics" atau "SwiftShader". */
  name: string;
  /** true bila gambar dihitung CPU (tanpa GPU). */
  software: boolean;
}

/** Baca nama GPU untuk memilih mode dan untuk laporan benchmark. */
export function detectGpu(): GpuInfo {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return { webgl: false, name: 'WebGL2 tidak tersedia', software: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { webgl: true, name, software: /swiftshader|llvmpipe|software|softpipe|basic render/i.test(name) };
  } catch {
    return { webgl: false, name: 'WebGL gagal dibuat', software: true };
  }
}

export function autoQuality(gpu: GpuInfo): QualityLevel {
  if (!gpu.webgl) return 'canvas';
  if (gpu.software) return 'low';
  return /intel|uhd|iris|radeon\(tm\) graphics|vega|mali|adreno/i.test(gpu.name) ? 'medium' : 'high';
}

export function lowerQuality(q: QualityLevel): QualityLevel | null {
  return q === 'high' ? 'medium' : q === 'medium' ? 'low' : q === 'low' ? 'canvas' : null;
}
