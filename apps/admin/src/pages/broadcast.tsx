import { type ReactNode, useEffect, useRef, useState } from 'react';
import { BOARD_LENGTH, BOARD_SLOTS, type BroadcastSettings } from '@nfc/shared';
import { post } from '../api.ts';
import { num } from '../format.ts';
import { useApi, useRun } from '../hooks.ts';
import { QUALITY_LABELS } from '../labels.ts';
import type { SettingsPage } from '../types.ts';
import { toast } from '../toast.ts';
import { Button, LinkButton } from '../ui/button.tsx';
import { Await } from '../ui/feedback.tsx';
import { CheckField, RangeField, Segmented, SelectField, TextField } from '../ui/fields.tsx';
import { PageHead, Section } from '../ui/page.tsx';

type Shape = 'portrait' | 'landscape';
const NATIVE: Record<Shape, [width: number, height: number]> = { portrait: [1080, 1920], landscape: [1920, 1080] };

/** Layar siaran dirender pada ukuran aslinya lalu dikecilkan, sehingga tata letaknya sama persis dengan di OBS. */
function Preview({ shape, safe }: { shape: Shape; safe: BroadcastSettings | null }): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  const [w, h] = NATIVE[shape];
  useEffect(() => {
    const ob = new ResizeObserver((e) => setK(e[0]!.contentRect.width / w));
    ob.observe(ref.current!);
    return () => ob.disconnect();
  }, [w]);
  const px = (v: number): number => v * k;
  return (
    <div className="device" data-shape={shape}>
      <div ref={ref} className="device-screen" style={{ aspectRatio: `${w} / ${h}` }}>
        {k > 0 && <iframe title="Pratinjau layar siaran" src={`/broadcast/?preview=1${shape === 'landscape' ? '&landscape=1' : ''}`} width={w} height={h} style={{ transform: `scale(${k})` }} />}
        {safe && shape === 'portrait' && (
          <div className="safe" aria-hidden="true">
            <i style={{ top: 0, left: 0, right: 0, height: px(safe.safeTop) }} />
            <i style={{ bottom: 0, left: 0, right: 0, height: px(safe.safeBottom) }} />
            <i style={{ top: px(safe.safeTop), bottom: px(safe.safeBottom), left: 0, width: px(safe.safeSide) }} />
            <i style={{ top: px(safe.safeTop), bottom: px(safe.safeBottom), right: 0, width: px(safe.safeSide) }} />
          </div>
        )}
      </div>
    </div>
  );
}

function ObsAddress({ shape }: { shape: Shape }): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  const url = `${location.origin}/broadcast/?obs=1${shape === 'landscape' ? '&landscape=1' : ''}`;
  const [w, h] = NATIVE[shape];
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      toast.ok('Alamat OBS disalin');
    } catch {
      // Papan klip butuh localhost atau HTTPS. Di luar itu, pilihkan teksnya agar bisa disalin manual.
      input.current?.select();
      toast.info('Browser melarang menyalin otomatis. Alamat sudah dipilih, tekan Ctrl+C.');
    }
  };
  return (
    <Section title="Alamat untuk OBS">
      <div className="form-row">
        <div className="field grow">
          <label htmlFor="obs">URL browser source</label>
          <input id="obs" ref={input} value={url} readOnly onFocus={(e) => e.target.select()} />
        </div>
        <Button onClick={() => void copy()}>Salin alamat</Button>
      </div>
      <p className="hint">Di OBS, tambah Browser source, tempel alamat ini, lalu isi lebar {num(w)} dan tinggi {num(h)}. Tampilan ini tanpa tombol dan mengisi seluruh jendela.</p>
    </Section>
  );
}

const FPS = [0, 24, 30, 60] as const;

function SettingsForm({ draft, set }: { draft: BroadcastSettings; set: (p: Partial<BroadcastSettings>) => void }): ReactNode {
  const check = (key: { [K in keyof BroadcastSettings]: BroadcastSettings[K] extends boolean ? K : never }[keyof BroadcastSettings], label: string, hint?: string): ReactNode => (
    <CheckField label={label} hint={hint} checked={draft[key]} onChange={(v) => set({ [key]: v })} />
  );
  return (
    <div className="settings">
      <fieldset>
        <legend>Area aman TikTok</legend>
        <p className="hint">Ruang kosong agar skor dan grafis tidak tertutup tombol dan kolom komentar TikTok. Dihitung dalam piksel pada layar 1.080 x 1.920.</p>
        <RangeField label="Atas" value={draft.safeTop} min={0} max={700} step={4} unit="px" onChange={(v) => set({ safeTop: v })} />
        <RangeField label="Bawah" value={draft.safeBottom} min={0} max={700} step={4} unit="px" onChange={(v) => set({ safeBottom: v })} />
        <RangeField label="Samping" value={draft.safeSide} min={0} max={160} step={4} unit="px" onChange={(v) => set({ safeSide: v })} />
      </fieldset>
      <fieldset>
        <legend>Kualitas gambar</legend>
        <SelectField
          label="Kualitas" value={draft.quality} onChange={(quality) => set({ quality })} options={(Object.keys(QUALITY_LABELS) as BroadcastSettings['quality'][]).map((q) => ({ value: q, label: QUALITY_LABELS[q] }))}
          hint="Otomatis menurunkan kualitas sendiri bila komputer tidak sanggup. Kanvas 2D paling ringan."
        />
        <Segmented label="Batas FPS" showLabel value={String(draft.maxFps)} options={FPS.map((f) => ({ value: String(f), label: f === 0 ? 'Tanpa batas' : `${f}` }))} onChange={(v) => set({ maxFps: Number(v) as BroadcastSettings['maxFps'] })} />
        {check('showFps', 'Tampilkan FPS di layar siaran')}
      </fieldset>
      <fieldset>
        <legend>Lapangan</legend>
        {check('allNames', 'Tampilkan nama semua pemain', 'Bila mati, hanya pemain di sekitar bola dan pemain penonton yang bernama.')}
        {check('tacticalView', 'Kamera taktik dari atas')}
        {check('swapDirection', 'Tukar arah serangan di babak kedua', 'Bila mati, tuan rumah menyerang ke arah yang sama sepanjang laga.')}
        {check('confetti', 'Konfeti saat gol dan juara')}
      </fieldset>
      <fieldset>
        <legend>Suara</legend>
        {check('sound', 'Suara stadion')}
        <RangeField label="Volume" value={Math.round(draft.volume * 100)} min={0} max={100} step={5} unit="%" onChange={(v) => set({ volume: v / 100 })} />
        {check('speech', 'Bacakan komentar pertandingan', 'Memakai suara bahasa Indonesia bawaan browser. Bila tidak terpasang, komentar tetap tampil sebagai teks.')}
      </fieldset>
      <fieldset>
        <legend>Papan LED tepi lapangan</legend>
        <p className="hint">Menggantikan sebagian merek fiktif di papan iklan stadion. Kosongkan untuk memakai papan bawaan.</p>
        <div className="boards">
          {Array.from({ length: BOARD_SLOTS }, (_, i) => (
            <TextField
              key={i} label={`Papan ${i + 1}`} value={draft.boards[i] ?? ''} maxLength={BOARD_LENGTH}
              onChange={(v) => set({ boards: Array.from({ length: BOARD_SLOTS }, (__, j) => (j === i ? v : draft.boards[j] ?? '')) })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Pendukung</legend>
        {check('supporterFx', 'Efek pendukung untuk gift', 'Ucapan terima kasih besar, konfeti, sorak stadion, dan nama pendukung di papan LED sampai laga selesai. Sengaja mati sejak awal sampai kebijakan platform dipastikan. Efek ini murni hiasan: gift tidak pernah memperkuat pemain atau mengubah hasil laga.')}
      </fieldset>
    </div>
  );
}

/** Papan yang kosong tidak ikut disimpan, jadi tidak dihitung sebagai perubahan. */
const key = (v: BroadcastSettings[keyof BroadcastSettings]): string => (Array.isArray(v) ? v.filter((t: string) => t.trim()).join('\n') : String(v));

function Announce(): ReactNode {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, run] = useRun();
  return (
    <Section title="Pengumuman di layar" lead="Tampil sekitar enam detik di atas laga, menunggu jeda permainan bila sedang ada serangan.">
      <form
        className="form-row"
        onSubmit={(e) => {
          e.preventDefault();
          void run('announce', async () => {
            await post('/api/announce', { title, text });
            setTitle('');
            setText('');
            return 'Pengumuman masuk antrean layar siaran';
          }, 'Gagal mengirim pengumuman');
        }}
      >
        <TextField label="Judul" value={title} onChange={setTitle} maxLength={BOARD_LENGTH} required />
        <TextField label="Keterangan" value={text} onChange={setText} maxLength={120} grow />
        <Button type="submit" tone="primary" busy={busy === 'announce'} disabled={!title.trim()}>Tampilkan</Button>
      </form>
    </Section>
  );
}

export function BroadcastPage(): ReactNode {
  const from = useApi<SettingsPage>('/api/settings');
  const [edit, setEdit] = useState<Partial<BroadcastSettings>>({});
  const [shape, setShape] = useState<Shape>('portrait');
  const [playing, setPlaying] = useState(true);
  const [guides, setGuides] = useState(false);
  const [busy, run] = useRun();
  const saved = from.data?.broadcast ?? null;
  const draft = saved ? { ...saved, ...edit } : null;
  const dirty = saved !== null && draft !== null && (Object.keys(saved) as (keyof BroadcastSettings)[]).some((k) => key(saved[k]) !== key(draft[k]));

  const set = (p: Partial<BroadcastSettings>): void => {
    if ('safeTop' in p || 'safeBottom' in p || 'safeSide' in p) setGuides(true);
    setEdit((e) => ({ ...e, ...p }));
  };
  const save = (key: string, value: BroadcastSettings, done: string): void => {
    void run(key, async () => {
      await post('/api/settings', { ...value });
      from.reload();
      setEdit({});
      return done;
    }, 'Gagal menyimpan pengaturan');
  };

  return (
    <>
      <PageHead title="Siaran" />
      <div className="split split-broadcast" data-shape={shape}>
        <div className="preview">
          <Segmented label="Bentuk layar" value={shape} options={[{ value: 'portrait', label: 'Tegak 9:16' }, { value: 'landscape', label: 'Lebar 16:9' }]} onChange={setShape} />
          {playing ? <Preview key={shape} shape={shape} safe={guides ? draft : null} /> : <div className="device" data-shape={shape}><div className="device-screen device-off" style={{ aspectRatio: NATIVE[shape].join(' / ') }}>Pratinjau dimatikan</div></div>}
          <div className="actions">
            <Button onClick={() => setPlaying(!playing)}>{playing ? 'Matikan pratinjau' : 'Nyalakan pratinjau'}</Button>
            <LinkButton href={`/broadcast/${shape === 'landscape' ? '?landscape=1' : ''}`} target="_blank" rel="noreferrer">Buka layar siaran</LinkButton>
          </div>
          {shape === 'portrait' && <CheckField label="Tandai area aman di pratinjau" checked={guides} onChange={setGuides} />}
          <p className="hint">Pratinjau menggambar laga sungguhan tanpa suara. Matikan bila komputer terasa berat.</p>
        </div>
        <div>
          <ObsAddress shape={shape} />
          <Announce />
          <Section
            title="Pengaturan siaran" lead="Berlaku langsung di semua layar siaran begitu disimpan."
            side={from.data && <Button busy={busy === 'reset'} onClick={() => save('reset', from.data!.defaults, 'Pengaturan siaran kembali ke bawaan')}>Kembalikan ke bawaan</Button>}
          >
            <Await from={from} what="pengaturan">
              {() => (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save('save', draft!, 'Pengaturan siaran disimpan');
                  }}
                >
                  <SettingsForm draft={draft!} set={set} />
                  <div className={dirty ? 'actions actions-stick' : 'actions actions-end'}>
                    <Button type="submit" tone={dirty ? 'primary' : 'plain'} disabled={!dirty} busy={busy === 'save'}>Simpan pengaturan</Button>
                    {dirty && <Button onClick={() => setEdit({})}>Batalkan perubahan</Button>}
                  </div>
                </form>
              )}
            </Await>
          </Section>
        </div>
      </div>
    </>
  );
}
