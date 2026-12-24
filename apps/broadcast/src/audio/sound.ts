import type { ServerMessage } from '@nfc/shared';

type Fx = Extract<ServerMessage, { t: 'fx' }>['kind'];

/**
 * Suara stadion yang seluruhnya disintesis di browser: gemuruh penonton, sorak, peluit, tendangan.
 * Tidak ada berkas audio, jadi tidak ada urusan lisensi.
 */
export class StadiumSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private crowd: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.6;
  private enabled = true;
  private base = 0.16;

  /** Browser biasa baru mengizinkan suara setelah klik; OBS mengizinkan langsung. */
  async start(): Promise<boolean> {
    if (!this.ctx) {
      const C = window.AudioContext;
      if (!C) return false;
      this.ctx = new C();
      this.build(this.ctx);
    }
    if (this.ctx.state === 'suspended') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 300))]);
    return this.ctx.state === 'running';
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  set(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = volume;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(enabled ? volume : 0, this.ctx.currentTime, 0.1);
  }

  /** Suasana dasar: ramai saat laga, tenang saat jeda. */
  mood(live: boolean): void {
    this.base = live ? 0.16 : 0.09;
    if (this.crowd && this.ctx) this.crowd.gain.setTargetAtTime(this.base, this.ctx.currentTime, 1.2);
  }

  private build(c: AudioContext): void {
    const len = c.sampleRate * 6;
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      // Derau merah jambu sederhana, disambung mulus di ujungnya.
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        d[i] = (b0 + b1 + b2 + w * 0.02) * 1.6;
      }
      const f = Math.floor(c.sampleRate * 0.4);
      for (let i = 0; i < f; i++) d[i] = d[i]! * (i / f) + d[len - f + i]! * (1 - i / f);
    }
    this.noise = buf;
    this.master = c.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -14;
    lim.ratio.value = 8;
    this.master.connect(lim).connect(c.destination);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopEnd = 5.5;
    this.tone = c.createBiquadFilter();
    this.tone.type = 'bandpass';
    this.tone.frequency.value = 520;
    this.tone.Q.value = 0.45;
    this.crowd = c.createGain();
    this.crowd.gain.value = this.base;
    // Gelombang pelan supaya gemuruh terasa hidup.
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.11;
    const lg = c.createGain();
    lg.gain.value = 0.035;
    lfo.connect(lg).connect(this.crowd.gain);
    lfo.start();
    src.connect(this.tone).connect(this.crowd).connect(this.master);
    src.start();
  }

  private swell(peak: number, attack: number, hold: number, release: number, freq: number): void {
    const { ctx: c, crowd, tone } = this;
    if (!c || !crowd || !tone) return;
    const t = c.currentTime;
    crowd.gain.cancelScheduledValues(t);
    crowd.gain.setTargetAtTime(peak, t, attack);
    crowd.gain.setTargetAtTime(this.base, t + hold, release);
    tone.frequency.cancelScheduledValues(t);
    tone.frequency.setTargetAtTime(freq, t, attack);
    tone.frequency.setTargetAtTime(520, t + hold, release);
  }

  private burst(freq: number, q: number, gain: number, dur: number, type: BiquadFilterType = 'bandpass'): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    s.connect(f).connect(g).connect(this.master!);
    s.start(c.currentTime, Math.random() * 4, dur + 0.05);
  }

  private thump(freq: number, gain: number, dur: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(freq, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * 0.4, c.currentTime + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g).connect(this.master!);
    o.start();
    o.stop(c.currentTime + dur + 0.02);
  }

  private whistle(times: number): void {
    const c = this.ctx!;
    for (let k = 0; k < times; k++) {
      const t = c.currentTime + k * 0.42;
      const dur = k === times - 1 && times > 1 ? 0.75 : 0.3;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.02);
      g.gain.setValueAtTime(0.16, t + dur - 0.05);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const trem = c.createOscillator();
      trem.frequency.value = 38;
      const tg = c.createGain();
      tg.gain.value = 70;
      for (const f of [2780, 2960]) {
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        trem.connect(tg).connect(o.frequency);
        o.connect(g);
        o.start(t);
        o.stop(t + dur + 0.02);
      }
      trem.start(t);
      trem.stop(t + dur + 0.02);
      g.connect(this.master!);
    }
  }

  play(kind: Fx, power: number): void {
    if (!this.running || !this.enabled) return;
    switch (kind) {
      case 'kick':
        this.thump(150, 0.32 * power, 0.09);
        this.burst(1500, 0.8, 0.3 * power, 0.05);
        break;
      case 'net':
        this.burst(3200, 0.6, 0.3, 0.35, 'highpass');
        break;
      case 'post':
        this.thump(880, 0.3, 0.5);
        this.thump(1320, 0.12, 0.3);
        break;
      case 'save':
        this.thump(110, 0.35, 0.12);
        this.swell(0.4 * power + 0.1, 0.06, 0.6, 0.7, 760);
        break;
      case 'groan':
        this.swell(0.22 + 0.24 * power, 0.08, 0.5, 0.8, 380);
        break;
      case 'roar':
        this.swell(0.95, 0.09, 4.2, 1.6, 860);
        break;
      case 'whistle':
        this.whistle(power >= 2 ? 3 : 1);
        break;
      default:
        break;
    }
  }
}

/** Komentar suara opsional memakai suara bawaan browser, mati secara default. */
export function speak(text: string, volume: number, urgent: boolean): void {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'id-ID';
  u.rate = urgent ? 1.18 : 1.08;
  u.pitch = urgent ? 1.12 : 1;
  u.volume = volume;
  const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith('id'));
  if (v) u.voice = v;
  if (urgent) speechSynthesis.cancel();
  // Jangan menumpuk kalimat lama ketika suara tertinggal dari permainan.
  if (speechSynthesis.pending) return;
  speechSynthesis.speak(u);
}
