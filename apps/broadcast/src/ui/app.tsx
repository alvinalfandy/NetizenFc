import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BroadcastSettings, ServerMessage } from '@nfc/shared';
import { DEFAULT_SETTINGS } from '@nfc/shared';
import { speak, StadiumSound } from '../audio/sound.ts';
import { URL_CONFIG } from '../config.ts';
import { BroadcastClient } from '../net/client.ts';
import { GameView, type PerfSample } from '../stage/game-view.ts';
import { applyMessage, getUi, setUi, useUi } from '../store.ts';
import { CardSlot, Commentary, ReplayFrame, StageSlot, SubSlot, ToastSlot, Wipe } from './overlays.tsx';
import { RotatingPanel, Ticker } from './panels.tsx';
import { vars } from './parts.tsx';
import { SceneView } from './scenes.tsx';
import { ScoreboardLive, setClock } from './scoreboard.tsx';

const PORTRAIT = { w: 1080, h: 1920 } as const;
const LANDSCAPE = { w: 1920, h: 1080 } as const;

/** Area bebas grafis untuk kamera, dihitung dari safe area dan tinggi blok grafis. */
function clearArea(s: BroadcastSettings, land: boolean, scene: string): { top: number; bottom: number } {
  if (land) return scene === 'live' ? { top: 0.12, bottom: 0.2 } : scene === 'preview' || scene === 'lineup' ? { top: 0.62, bottom: 0.02 } : { top: 0.2, bottom: 0.2 };
  if (scene === 'live') return { top: (s.safeTop + 226) / 1920, bottom: (s.safeBottom + 440) / 1920 };
  if (scene === 'preview' || scene === 'lineup') return { top: 0.66, bottom: 0.1 };
  return { top: 0.2, bottom: 0.2 };
}

function Live(): ReactNode {
  const goal = useUi((u) => u.stage?.kind === 'goal');
  const card = useUi((u) => u.card !== null);
  const stage = useUi((u) => u.stage !== null);
  return (
    <>
      <ScoreboardLive />
      <ReplayFrame />
      <div className={`lower ${goal ? 'off' : ''}`}>
        <div className="above"><ToastSlot /><SubSlot /></div>
        <Commentary />
        <div className="panel-slot">{card ? <CardSlot /> : <RotatingPanel />}</div>
        <Ticker />
      </div>
      {stage && <StageSlot />}
    </>
  );
}

function Overlay(): ReactNode {
  const scene = useUi((u) => u.s?.scene.type ?? 'idle');
  const card = useUi((u) => u.card !== null);
  // Grafis gol dan kartu merah hanya masuk akal di atas laga yang sedang berjalan.
  const stage = useUi((u) => u.stage !== null && u.stage.kind !== 'goal' && u.stage.kind !== 'red');
  if (scene === 'live') return <Live />;
  return (
    <>
      <SceneView />
      {stage && <StageSlot />}
      {card && <div className="lower alone"><div className="panel-slot"><CardSlot /></div></div>}
    </>
  );
}

export function App(): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<GameView | null>(null);
  const sound = useRef(new StadiumSound());
  const [land, setLand] = useState(URL_CONFIG.landscape);
  const [phone, setPhone] = useState(URL_CONFIG.phone);
  const [muted, setMuted] = useState(URL_CONFIG.mute);
  const [audioOk, setAudioOk] = useState(false);
  const [perf, setPerf] = useState<PerfSample | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0, k: 1 });
  const settings = useUi((u) => u.s?.settings ?? DEFAULT_SETTINGS);
  const scene = useUi((u) => u.s?.scene.type ?? 'idle');
  const startedAt = useUi((u) => u.s?.scene.startedAt ?? 0);
  const online = useUi((u) => u.online);
  const design = land ? LANDSCAPE : PORTRAIT;
  const size = useRef({ w: 0, h: 0, land });

  useEffect(() => {
    const v = new GameView(host.current!);
    view.current = v;
    v.onClock = (f) => setClock(f.clock, f.half);
    const client = new BroadcastClient({
      message: (m: ServerMessage) => {
        applyMessage(m);
        v.message(m);
        if (m.t === 'state' || m.t === 'patch') v.setState(getUi().s!);
        if (m.t === 'fx') sound.current.play(m.kind, m.power);
        if (m.t === 'say') {
          const st = getUi().s?.settings;
          if (st?.speech && st.sound && m.line.priority > 0 && !URL_CONFIG.mute) speak(m.line.text, st.volume, m.line.tone === 'goal');
        }
      },
      frame: (b) => v.frameIn(b),
      replay: (id, b) => v.replayIn(id, b),
      status: (o) => setUi({ online: o }),
    });
    v.onPerf = (p) => {
      setPerf(p);
      client.send({ t: 'perf', ...p });
    };
    v.start();
    v.resize(size.current.w, size.current.h, size.current.land);
    client.connect();
    if (URL_CONFIG.debug) (window as unknown as { nfc: unknown }).nfc = { view: v, apply: (m: ServerMessage) => { applyMessage(m); v.message(m); }, getUi, setUi };
    return () => {
      client.close();
      v.stop();
    };
  }, []);

  useLayoutEffect(() => {
    const fit = (): void => {
      const pad = phone ? 40 : 0;
      const k = Math.min((innerWidth - pad) / design.w, (innerHeight - pad) / design.h);
      // Selisih satu dua piksel karena pembulatan ditutup supaya tidak ada garis hitam di tepi rekaman.
      const snap = (v: number, max: number): number => (Math.abs(max - v) <= 2 ? max : Math.round(v));
      const w = snap(design.w * k, innerWidth - pad);
      const h = snap(design.h * k, innerHeight - pad);
      setBox({ w, h, k: w / design.w });
      size.current = { w, h, land };
      view.current?.resize(w, h, land);
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [design, land, phone]);

  useEffect(() => {
    if (view.current) view.current.layout = clearArea(settings, land, scene);
  }, [settings, land, scene]);

  // Barisan pemain di belakang susunan mengikuti tim yang sedang ditampilkan.
  useEffect(() => {
    if (scene !== 'lineup' || !view.current) return;
    const v = view.current;
    v.lineupSide = 0;
    const s = getUi();
    const half = (s.s?.scene.duration ?? 0) / 2 - (Date.now() + s.skew - startedAt);
    const t = setTimeout(() => { v.lineupSide = 1; }, Math.max(0, half));
    return () => clearTimeout(t);
  }, [scene, startedAt]);

  useEffect(() => {
    sound.current.set(settings.sound && !muted, settings.volume);
  }, [settings.sound, settings.volume, muted]);
  useEffect(() => {
    sound.current.mood(scene === 'live');
  }, [scene, audioOk]);

  const unlock = useCallback(async () => {
    if (URL_CONFIG.mute) return;
    setAudioOk(await sound.current.start());
  }, []);
  useEffect(() => {
    // OBS memperbolehkan suara tanpa klik; browser biasa menunggu interaksi pertama.
    void unlock();
    const f = (): void => void unlock();
    addEventListener('pointerdown', f, { once: true });
    addEventListener('keydown', f, { once: true });
    return () => {
      removeEventListener('pointerdown', f);
      removeEventListener('keydown', f);
    };
  }, [unlock]);

  // Safe area TikTok hanya berlaku untuk potret; lanskap dipakai saat pengembangan.
  const st = vars(land ? { '--sT': '28px', '--sB': '28px', '--sS': '16px' } : { '--sT': `${settings.safeTop}px`, '--sB': `${settings.safeBottom}px`, '--sS': `${settings.safeSide}px` });
  return (
    <main className={`root ${land ? 'land' : 'port'} ${phone ? 'phone' : ''} ${URL_CONFIG.obs ? 'obs' : ''}`} data-scene={scene}>
      <div className="frame" style={{ width: box.w, height: box.h }}>
        <div className="game-host" ref={host} />
        <div className="shade" />
        <div className="stage" style={{ width: design.w, height: design.h, transform: `scale(${box.k})`, ...st }}>
          <Overlay />
          <Wipe />
          {!online && scene !== 'idle' && <div className="offline">Menyambung ulang ke server</div>}
          {phone && <PhoneGuide />}
          {(settings.showFps || URL_CONFIG.debug) && perf && <div className="fps">{perf.fps} FPS, {perf.p95Ms} ms (p95), {perf.quality}, {perf.width}x{perf.height}</div>}
        </div>
      </div>
      {!URL_CONFIG.clean && (
        <Controls
          land={land} phone={phone} muted={muted} audioOk={audioOk}
          onLand={() => { setLand(!land); setPhone(false); }} onPhone={() => { setPhone(!phone); setLand(false); }}
          onMute={() => { void unlock(); setMuted(!muted); }}
        />
      )}
    </main>
  );
}

/** Zona antarmuka aplikasi LIVE secara umum, untuk memeriksa safe area. Bukan bagian dari siaran. */
function PhoneGuide(): ReactNode {
  return (
    <div className="guide" aria-hidden="true">
      <div className="g-top">Profil dan jumlah penonton</div>
      <div className="g-chat">Kolom komentar</div>
      <div className="g-act">Tombol</div>
    </div>
  );
}

function Controls(p: { land: boolean; phone: boolean; muted: boolean; audioOk: boolean; onLand: () => void; onPhone: () => void; onMute: () => void }): ReactNode {
  const [on, setOn] = useState(true);
  const t = useRef(0);
  useEffect(() => {
    const show = (): void => {
      setOn(true);
      clearTimeout(t.current);
      t.current = window.setTimeout(() => setOn(false), 3200);
    };
    show();
    addEventListener('pointermove', show);
    addEventListener('keydown', show);
    return () => {
      removeEventListener('pointermove', show);
      removeEventListener('keydown', show);
      clearTimeout(t.current);
    };
  }, []);
  const full = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  };
  return (
    <nav className={`ctl ${on ? '' : 'hide'}`} aria-label="Pengaturan tampilan">
      <button type="button" onClick={p.onLand}>{p.land ? 'Tampilan potret' : 'Tampilan lanskap'}</button>
      <button type="button" aria-pressed={p.phone} onClick={p.onPhone}>Pratinjau HP</button>
      <button type="button" onClick={p.onMute}>{p.muted || !p.audioOk ? 'Nyalakan suara' : 'Matikan suara'}</button>
      <button type="button" onClick={full}>Layar penuh</button>
      <a href="/admin/">Admin</a>
    </nav>
  );
}
