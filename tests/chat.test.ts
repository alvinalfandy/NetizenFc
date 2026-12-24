import { describe, expect, it } from 'vitest';
import { type ChatEvent, CommandProcessor, CommandRejected, InteractionQueue, ModerationService, parseCommand, SimulatedChatProvider, TikTokChatProvider } from '@nfc/chat-adapter';

let n = 0;
const ev = (text: string, userId = 'budi', over: Partial<ChatEvent> = {}): ChatEvent => ({ id: `e${++n}`, kind: 'comment', platform: 'simulated', userId, username: userId, text, at: n * 1000, ...over });

describe('perintah', () => {
  it('mengenali perintah dan alias, mengabaikan obrolan biasa', () => {
    expect(parseCommand('!join ST')).toEqual({ name: 'join', args: 'ST' });
    expect(parseCommand('!Gabung kiper')).toEqual({ name: 'join', args: 'kiper' });
    expect(parseCommand('! klasemen')).toEqual({ name: 'klasemen', args: '' });
    for (const t of ['join ST', 'halo !join', '!hapus semua', '!', '!!join', '!rm -rf /']) expect(parseCommand(t)?.name ?? null, t).toBeNull();
  });

  it('cooldown per pengguna dan global', () => {
    let ran = 0;
    const p = new CommandProcessor({ klasemen: () => { ran++; return 'ok'; }, profil: () => 'ok' });
    expect(p.process(ev('!klasemen', 'a', { at: 0 })).outcome).toBe('ok');
    expect(p.process(ev('!klasemen', 'b', { at: 5000 })).outcome).toBe('cooldown');
    expect(p.process(ev('!klasemen', 'b', { at: 26_000 })).outcome).toBe('ok');
    expect(p.process(ev('!profil', 'a', { at: 0 })).outcome).toBe('ok');
    expect(p.process(ev('!profil', 'b', { at: 10 })).outcome).toBe('ok');
    expect(p.process(ev('!profil', 'a', { at: 20_000 })).outcome).toBe('cooldown');
    expect(p.process(ev('!profil', 'a', { at: 46_000 })).outcome).toBe('ok');
    expect(ran).toBe(2);
  });

  it('petunjuk pemakaian tidak menghabiskan cooldown perintahnya', () => {
    const p = new CommandProcessor({ posisi: (_e, a) => (a ? `pindah ke ${a}` : { free: true, message: 'Ketik !posisi <posisi>' }) });
    expect(p.process(ev('!posisi', 'a', { at: 0 }))).toMatchObject({ outcome: 'ok', message: 'Ketik !posisi <posisi>' });
    expect(p.process(ev('!posisi LW', 'a', { at: 500 }))).toMatchObject({ outcome: 'ok', message: 'pindah ke LW' });
    expect(p.process(ev('!posisi ST', 'a', { at: 9000 })).outcome).toBe('cooldown');
  });

  it('penolakan dan galat handler tidak menjatuhkan server', () => {
    const p = new CommandProcessor({
      join: () => { throw new CommandRejected('Posisi tidak dikenal'); },
      profil: () => { throw new Error('rusak'); },
    });
    expect(p.process(ev('!join XX'))).toMatchObject({ outcome: 'rejected', message: 'Posisi tidak dikenal' });
    const r = p.process(ev('!profil'));
    expect(r.outcome).toBe('error');
    expect(r.message).not.toContain('rusak');
  });
});

describe('antrean', () => {
  it('menolak event ganda, membatasi laju, dan membisukan spam', () => {
    const q = new InteractionQueue({ userBurst: 3, userWindowMs: 10_000, repeatLimit: 2, muteMs: 5000 });
    const e = ev('!profil', 'x', { at: 0 });
    expect(q.enqueue(e).ok).toBe(true);
    expect(q.enqueue(e)).toEqual({ ok: false, reason: 'duplicate' });
    expect(q.enqueue(ev('a', 'x', { at: 1 })).ok).toBe(true);
    expect(q.enqueue(ev('b', 'x', { at: 2 })).ok).toBe(true);
    expect(q.enqueue(ev('c', 'x', { at: 3 }))).toEqual({ ok: false, reason: 'rate' });
    expect(q.enqueue(ev('s', 'y', { at: 0 })).ok).toBe(true);
    expect(q.enqueue(ev('s', 'y', { at: 1 })).ok).toBe(true);
    expect(q.enqueue(ev('s', 'y', { at: 2 }))).toEqual({ ok: false, reason: 'spam' });
    expect(q.enqueue(ev('lain', 'y', { at: 100 }))).toEqual({ ok: false, reason: 'muted' });
    expect(q.enqueue(ev('lain', 'y', { at: 6000 })).ok).toBe(true);
  });

  it('!join didahulukan dan ukuran antrean dibatasi', () => {
    const q = new InteractionQueue({ maxSize: 50 });
    for (let i = 0; i < 40; i++) q.enqueue(ev(`halo ${i}`, `u${i}`));
    q.enqueue(ev('!join GK', 'baru'));
    expect(q.drain(1)[0]!.text).toBe('!join GK');
    for (let i = 0; i < 40; i++) q.enqueue(ev(`lagi ${i}`, `v${i}`));
    expect(q.size).toBe(50);
    expect(q.stats().rejected.full).toBeGreaterThan(0);
  });

  it('1.000 komentar bersamaan diterima tanpa kehilangan event sah', async () => {
    const q = new InteractionQueue();
    const sim = new SimulatedChatProvider();
    let got = 0;
    let ok = 0;
    await sim.start((e) => {
      got++;
      if (q.enqueue(e).ok) ok++;
    });
    sim.burst(1000, 'join');
    const s = q.stats();
    expect(got).toBe(1000);
    const lost = Object.values(s.rejected).reduce((a, b) => a + b, 0);
    expect(ok + lost).toBe(1000);
    expect(ok).toBeGreaterThan(800);
    let drained = 0;
    while (q.size > 0) drained += q.drain(64).length;
    expect(drained).toBe(ok);
  });
});

describe('moderasi', () => {
  const m = new ModerationService();
  it('nama wajar lolos, nama kasar, promosi, tautan, dan nama resmi diganti', () => {
    expect(m.displayName('Budi Santoso', 'u1')).toMatchObject({ ok: true, text: 'Budi Santoso' });
    for (const bad of ['k0nt0l', 'SlotGacor77', 'admin', 'ayo ke judol.com', 'g o b l o k']) {
      const r = m.displayName(bad, 'u2');
      expect(r.ok, bad).toBe(false);
      expect(r.text.toLowerCase()).not.toContain(bad.toLowerCase());
      expect(r.text.length).toBeGreaterThan(3);
    }
  });

  it('HTML dan karakter kontrol tidak pernah lolos sebagai kode', () => {
    const r = m.displayName('<img src=x onerror=alert(1)>', 'u3');
    expect(r.text).not.toMatch(/[<>"'`]/);
    expect(m.displayName('Bu\u202Edi\u0000', 'u4').text).not.toMatch(/[\u0000-\u001f\u202a-\u202e]/);
  });

  it('komentar berisi tautan ditolak', () => {
    expect(m.comment('cek www.situs.com').ok).toBe(false);
    expect(m.comment('semangat Bekasi!').ok).toBe(true);
  });
});

describe('provider TikTok', () => {
  it('sengaja belum aktif dan tidak membuka koneksi apa pun', async () => {
    const t = new TikTokChatProvider();
    await expect(t.start()).rejects.toThrow();
    expect(t.status().connected).toBe(false);
  });
});
