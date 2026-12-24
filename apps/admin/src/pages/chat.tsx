import { type FormEvent, type ReactNode, useState } from 'react';
import { post } from '../api.ts';
import { clockTime, num } from '../format.ts';
import { useRun } from '../hooks.ts';
import { isAccepted, moderationReason, OUTCOME_LABELS } from '../labels.ts';
import { useLive } from '../live.ts';
import type { ChatLogEntry } from '../types.ts';
import { Button } from '../ui/button.tsx';
import { Empty } from '../ui/feedback.tsx';
import { NumberField, type Option, Segmented, SelectField, TextField } from '../ui/fields.tsx';
import { Facts, PageHead, Section } from '../ui/page.tsx';

/** Perintah yang dikenal server, urut seperti perjalanan seorang penonton. Lihat packages/chat-adapter/src/commands.ts. */
const COMMANDS = [
  '!join', '!join ST', '!join GK', '!profil', '!stat', '!latihan shooting', '!latihan refleks', '!posisi', '!posisi LW', '!klub', '!transfer Bandung City', '!transfer batal', '!kontrak', '!karier', '!trofi', '!topskor',
  '!klasemen', '!jadwal', '!bantuan',
];

type BurstKind = 'mixed' | 'join' | 'profile' | 'training' | 'follow' | 'gift';
const BURSTS: readonly Option<BurstKind>[] = [
  { value: 'mixed', label: 'Campuran' }, { value: 'join', label: 'Pendaftaran' }, { value: 'profile', label: 'Lihat profil' }, { value: 'training', label: 'Latihan' }, { value: 'follow', label: 'Follow' },
  { value: 'gift', label: 'Gift' },
];
const BURST_HINT: Record<BurstKind, string> = {
  mixed: 'Pendaftaran, profil, latihan, dan obrolan biasa bercampur seperti siaran ramai.',
  join: 'Setiap komentar datang dari penonton baru yang mengetik !join. Pemain yang terdaftar tersimpan permanen.',
  profile: 'Penonton yang sudah terdaftar meminta profil, statistik, klub, dan trofi. Kirim pendaftaran dulu bila belum ada.',
  training: 'Penonton yang sudah terdaftar melatih pemainnya. Satu orang bisa berlatih lagi setelah 3 menit.',
  follow: 'Setiap kiriman menampilkan ucapan terima kasih.',
  gift: 'Nama dan jumlah gift acak.',
};
const GIFTS: readonly Option<string>[] = ['Mawar', 'Kopi', 'Bola Emas', 'Kembang Api'].map((g) => ({ value: g, label: g }));

/** Balasan server, dengan kode moderasi diterjemahkan. */
function answer(e: ChatLogEntry): string {
  if (e.outcome === 'chat') return 'Bukan perintah, jadi hanya lewat sebagai obrolan.';
  const why = e.outcome === 'filtered' ? moderationReason(e.reply) : null;
  return why ? `Komentar ${why}, jadi tidak tampil di mana pun.` : e.reply;
}

function Reply({ since, text }: { since: number; text: string }): ReactNode {
  // Komentar yang disensor kehilangan teks aslinya di log, jadi dicocokkan lewat hasilnya.
  const match = useLive((s) => s.chat.find((e) => e.at >= since && (e.text === text || e.outcome === 'filtered')));
  // Balasan pertama disimpan: orang lain bisa mengetik perintah yang sama sesudahnya.
  const [kept, setKept] = useState<ChatLogEntry | null>(null);
  if (match && !kept) setKept(match);
  const entry = kept ?? match;
  if (!entry) return <p className="reply">Menunggu balasan server…</p>;
  return (
    <p className="reply" data-ok={isAccepted(entry.outcome) ? '' : undefined}>
      <strong>{OUTCOME_LABELS[entry.outcome]}</strong>
      <span>{answer(entry)}</span>
    </p>
  );
}

function OneViewer(): ReactNode {
  const skew = useLive((s) => s.skew);
  const [username, setUsername] = useState('Alvin');
  const [text, setText] = useState('!join ST');
  const [gift, setGift] = useState('Mawar');
  const [count, setCount] = useState(1);
  const [sent, setSent] = useState<{ since: number; text: string } | null>(null);
  const [busy, run] = useRun();
  const who = username.trim();

  const comment = (e: FormEvent): void => {
    e.preventDefault();
    const body = text.trim();
    if (!who || !body) return;
    void run('comment', async () => {
      const since = Date.now() + skew - 250;
      await post('/api/chat/send', { username: who, text: body, kind: 'comment' });
      setSent({ since, text: body });
      return `Komentar ${who} terkirim`;
    }, 'Gagal mengirim komentar');
  };

  return (
    <>
      <Section title="Satu penonton">
        <form className="stack" onSubmit={comment}>
          <TextField label="Username" value={username} onChange={setUsername} maxLength={64} required />
          <TextField label="Komentar" value={text} onChange={setText} maxLength={200} required hint="Pilih perintah di bawah atau tulis komentar bebas." />
          <div className="chips" role="group" aria-label="Isi komentar dengan perintah">
            {COMMANDS.map((c) => <button key={c} type="button" className="chip" aria-pressed={c === text} onClick={() => setText(c)}>{c}</button>)}
          </div>
          <div className="actions">
            <Button type="submit" tone="primary" busy={busy === 'comment'} disabled={!who || !text.trim()}>Kirim komentar</Button>
            <Button busy={busy === 'follow'} disabled={!who} onClick={() => void run('follow', async () => { await post('/api/chat/send', { username: who, kind: 'follow' }); return `Follow dari ${who} terkirim`; }, 'Gagal mengirim follow')}>Kirim follow</Button>
          </div>
          {sent && <Reply key={sent.since} since={sent.since} text={sent.text} />}
        </form>
      </Section>
      <Section title="Gift" lead="Gift hanya kosmetik. Tidak menaikkan atribut, tidak mengubah hasil laga, dan tidak menjamin penghargaan. Tanpa efek pendukung di halaman Siaran, yang muncul hanya ucapan terima kasih.">
        <div className="form-row">
          <SelectField label="Nama gift" value={gift} options={GIFTS} onChange={setGift} />
          <NumberField label="Jumlah" value={count} min={1} max={999} step={1} onChange={setCount} />
          <Button busy={busy === 'gift'} disabled={!who} onClick={() => void run('gift', async () => { await post('/api/chat/send', { username: who, kind: 'gift', gift, count }); return `${num(count)} ${gift} dari ${who} terkirim`; }, 'Gagal mengirim gift')}>Kirim gift</Button>
        </div>
      </Section>
    </>
  );
}

function ManyViewers(): ReactNode {
  const [kind, setKind] = useState<BurstKind>('mixed');
  const [busy, run] = useRun();
  const burst = (count: number): void => {
    void run(String(count), async () => {
      const r = await post<{ sent: number }>('/api/chat/burst', { kind, count });
      return `${num(r.sent)} komentar terkirim`;
    }, 'Gagal mengirim komentar');
  };
  return (
    <Section title="Banyak penonton sekaligus" lead="Untuk menguji antrean dan tampilan saat siaran ramai.">
      <div className="stack">
        <Segmented label="Isi komentar" value={kind} options={BURSTS} onChange={setKind} showLabel columns={3} hint={BURST_HINT[kind]} />
        <div className="actions">
          {[10, 100, 1000].map((n) => <Button key={n} busy={busy === String(n)} onClick={() => burst(n)}>Kirim {num(n)} komentar</Button>)}
        </div>
      </div>
    </Section>
  );
}

function Providers(): ReactNode {
  const list = useLive((s) => s.base?.chat.providers);
  if (!list) return null;
  return (
    <Section title="Sumber chat">
      <ul className="providers">
        {list.map((p) => (
          <li key={p.name}>
            <strong>{p.name === 'simulated' ? 'Simulator' : p.name === 'tiktok' ? 'TikTok LIVE' : p.name}</strong>
            <span className="conn" data-state={p.connected ? 'online' : 'off'}>{p.connected ? 'Aktif' : 'Mati'}</span>
            <p className="hint">
              {p.name === 'tiktok' && !p.connected
                ? 'Masih berupa kerangka dan sengaja dimatikan. Tidak ada login, cookie, atau token TikTok yang dipakai.'
                : `${p.detail}, ${num(p.received)} komentar diterima.`}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function QueueFacts(): ReactNode {
  const pushed = useLive((s) => s.queue);
  const first = useLive((s) => s.base?.chat.queue);
  const q = pushed ?? first;
  if (!q) return null;
  const r = q.rejected;
  const no = r.duplicate + r.full + r.rate + r.spam + r.muted;
  return (
    <>
      <Facts items={[['Menunggu', num(q.size)], ['Diterima antrean', num(q.accepted)], ['Selesai diproses', num(q.processed)], ['Dibuang antrean', num(no)]]} />
      {no > 0 && <p className="hint">Dibuang karena terlalu cepat {num(r.rate)}, spam {num(r.spam)}, dibisukan {num(r.muted)}, duplikat {num(r.duplicate)}, antrean penuh {num(r.full)}.</p>}
    </>
  );
}

type Show = 'all' | 'yes' | 'no';
const SHOW: readonly Option<Show>[] = [{ value: 'all', label: 'Semua' }, { value: 'yes', label: 'Diterima' }, { value: 'no', label: 'Tidak diterima' }];

function Entry({ e }: { e: ChatLogEntry }): ReactNode {
  return (
    <li data-ok={isAccepted(e.outcome) ? '' : undefined}>
      <time>{clockTime(e.at)}</time>
      <p><strong>{e.username}</strong> {e.text || <span className="muted">(kosong)</span>}</p>
      <p className="chat-result"><b>{OUTCOME_LABELS[e.outcome]}</b>{e.reply && <span>{answer(e)}</span>}</p>
    </li>
  );
}

function ChatLog(): ReactNode {
  const chat = useLive((s) => s.chat);
  const [show, setShow] = useState<Show>('all');
  const rows = chat.filter((e) => show === 'all' || isAccepted(e.outcome) === (show === 'yes')).slice(-150).reverse();
  return (
    <Section title="Log chat" side={<Segmented label="Tampilkan" value={show} options={SHOW} onChange={setShow} />}>
      <QueueFacts />
      {rows.length
        ? <ol className="chat-log">{rows.map((e, i) => <Entry key={`${e.at}-${rows.length - i}`} e={e} />)}</ol>
        : <Empty>{chat.length ? 'Tidak ada komentar dengan hasil ini. Pilih filter lain.' : 'Belum ada komentar. Kirim satu dari formulir di halaman ini.'}</Empty>}
    </Section>
  );
}

export function ChatPage(): ReactNode {
  return (
    <>
      <PageHead title="Chat simulator" />
      <div className="split split-form">
        <div>
          <OneViewer />
          <ManyViewers />
          <Providers />
        </div>
        <ChatLog />
      </div>
    </>
  );
}
