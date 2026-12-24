import { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from 'react';
import { locked, setToken } from './api.ts';
import { useActiveInView, useNow } from './hooks.ts';
import { connectNow, useLive } from './live.ts';
import { AwardsPage } from './pages/awards.tsx';
import { BroadcastPage } from './pages/broadcast.tsx';
import { ChatPage } from './pages/chat.tsx';
import { ClubPage, ClubsPage } from './pages/clubs.tsx';
import { LeaguePage } from './pages/league.tsx';
import { MatchPage } from './pages/match.tsx';
import { PlayerPage } from './pages/player.tsx';
import { PlayersPage } from './pages/players.tsx';
import { StatsPage } from './pages/stats.tsx';
import { SummaryPage } from './pages/summary.tsx';
import { SystemPage } from './pages/system.tsx';
import { TransfersPage } from './pages/transfers.tsx';
import { type Route, useRoute } from './router.ts';
import { useStore } from './store.ts';
import { Button } from './ui/button.tsx';
import { Dialog } from './ui/dialog.tsx';
import { Empty, Toaster } from './ui/feedback.tsx';
import { TextField } from './ui/fields.tsx';
import { OnAirMini, OnAirStrip } from './ui/on-air.tsx';
import { PageHead } from './ui/page.tsx';

interface NavItem {
  key: string;
  label: string;
  /** Halaman ini sudah memuat papan skor besar. */
  board?: boolean;
}

const NAV: readonly (readonly NavItem[])[] = [
  [
    { key: '', label: 'Ringkasan', board: true }, { key: 'pertandingan', label: 'Pertandingan', board: true }, { key: 'chat', label: 'Chat simulator' },
    { key: 'statistik', label: 'Statistik pertandingan', board: true }, { key: 'siaran', label: 'Siaran' },
  ],
  [
    { key: 'pemain', label: 'Pemain' }, { key: 'klub', label: 'Klub' }, { key: 'liga', label: 'Liga' }, { key: 'transfer', label: 'Bursa transfer' }, { key: 'penghargaan', label: 'Penghargaan' },
  ],
  [{ key: 'sistem', label: 'Sistem' }],
];

function pageFor(route: Route): ReactNode {
  const [section = '', id] = route.parts;
  switch (section) {
    case '': return <SummaryPage />;
    case 'pertandingan': return <MatchPage />;
    case 'chat': return <ChatPage />;
    case 'statistik': return <StatsPage query={route.query} />;
    case 'pemain': return id ? <PlayerPage key={id} id={id} /> : <PlayersPage query={route.query} />;
    case 'klub': return id ? <ClubPage key={id} id={id} /> : <ClubsPage />;
    case 'liga': return <LeaguePage query={route.query} />;
    case 'transfer': return <TransfersPage query={route.query} />;
    case 'penghargaan': return <AwardsPage />;
    case 'siaran': return <BroadcastPage />;
    case 'sistem': return <SystemPage query={route.query} />;
    default: return (
      <>
        <PageHead title="Halaman tidak ada" />
        <Empty>Alamat ini tidak dikenal. Pilih halaman lain dari menu.</Empty>
      </>
    );
  }
}

/** Galat di satu halaman tidak boleh mematikan kendali laga. */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Halaman gagal ditampilkan', error, info.componentStack);
  }
  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return <Empty action={<Button onClick={() => this.setState({ error: null })}>Tampilkan ulang</Button>}>Halaman ini gagal ditampilkan: {this.state.error.message}. Laga di server tidak terpengaruh.</Empty>;
  }
}

function ConnectionBanner(): ReactNode {
  const conn = useLive((s) => s.conn);
  const retryAt = useLive((s) => s.retryAt);
  const resetting = useLive((s) => s.resetting);
  const down = conn === 'offline';
  const now = useNow(down);
  if (!down) return resetting ? <div className="banner" data-tone="info" role="status">Database sedang direset. Tunggu sebentar.</div> : null;
  const left = retryAt === null ? 0 : Math.max(0, Math.ceil((retryAt - now) / 1000));
  return (
    <div className="banner" role="alert" data-tone={resetting ? 'info' : 'error'}>
      <span>
        <strong>{resetting ? 'Server dimulai ulang dengan dunia baru.' : 'Server tidak terhubung.'}</strong>{' '}
        {resetting ? 'Halaman ini akan tersambung sendiri.' : 'Angka di bawah adalah data terakhir. Jalankan START-NETIZEN-FC.bat bila server memang mati.'}
      </span>
      <Button onClick={connectNow}>{left > 0 ? `Sambungkan sekarang (${left} dtk)` : 'Menyambungkan…'}</Button>
    </div>
  );
}

function TokenGate(): ReactNode {
  const need = useStore(locked, (v) => v);
  const [value, setValue] = useState('');
  const [tried, setTried] = useState(false);
  if (!need) return null;
  const submit = (): void => {
    setToken(value.trim());
    setTried(true);
    setValue('');
    locked.set(false);
    connectNow();
  };
  return (
    <Dialog title="Masukkan token admin" onClose={() => undefined}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) submit();
        }}
      >
        <div className="dialog-text">
          <p>{tried ? 'Token ditolak server. Periksa lagi lalu coba sekali lagi.' : 'Server ini hanya bisa dikendalikan dengan token.'}</p>
          <p>Isinya sama dengan NFC_ADMIN_TOKEN di berkas .env. Token hanya disimpan selama tab ini terbuka.</p>
        </div>
        <TextField label="Token admin" type="password" value={value} onChange={setValue} autoComplete="off" required />
        <div className="actions"><Button type="submit" tone="primary">Buka dashboard</Button></div>
      </form>
    </Dialog>
  );
}

function Menu({ section }: { section: string }): ReactNode {
  const ref = useActiveInView(section);
  return (
    <nav ref={ref} className="menu" aria-label="Menu utama">
      {NAV.map((group, i) => (
        <ul key={i}>
          {group.map((n) => <li key={n.key}><a href={`#/${n.key}`} aria-current={n.key === section ? 'page' : undefined}>{n.label}</a></li>)}
        </ul>
      ))}
    </nav>
  );
}

const CONN_TEXT = { online: 'Server terhubung', connecting: 'Menyambungkan…', offline: 'Server terputus', locked: 'Menunggu token' } as const;

export function App(): ReactNode {
  const route = useRoute();
  const conn = useLive((s) => s.conn);
  const main = useRef<HTMLElement>(null);
  const section = route.parts[0] ?? '';
  const item = NAV.flat().find((n) => n.key === section);
  const first = useRef(true);

  useEffect(() => {
    document.title = `${item?.label ?? 'Halaman tidak ada'}, kendali NETIZEN FC`;
    if (first.current) {
      first.current = false;
      return;
    }
    // Pindah halaman: mulai dari atas dan beri tahu pembaca layar lewat judul.
    window.scrollTo(0, 0);
    main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [route.path, item?.label]);

  return (
    <div className="shell">
      <button type="button" className="skip" onClick={() => main.current?.focus()}>Lewati menu</button>
      <aside className="side">
        <a className="logo" href="#/"><img className="logo-wide" src="/assets/ui/logo-full.svg" alt="NETIZEN FC, ke ringkasan" /><img className="logo-mark" src="/assets/ui/logo-mark.svg" alt="NETIZEN FC, ke ringkasan" /></a>
        <OnAirMini />
        <Menu section={section} />
        <div className="side-foot">
          <a href="/broadcast/" target="_blank" rel="noreferrer">Buka layar siaran</a>
          <span className="conn" data-state={conn}>{CONN_TEXT[conn]}</span>
        </div>
      </aside>
      <div className="content">
        <ConnectionBanner />
        {!item?.board && <OnAirStrip />}
        <main ref={main} tabIndex={-1}><Guard key={route.path}>{pageFor(route)}</Guard></main>
      </div>
      <TokenGate />
      <Toaster />
    </div>
  );
}
