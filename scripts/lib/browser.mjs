/**
 * Pengendali browser kecil lewat Chrome DevTools Protocol.
 * Memakai Chrome atau Edge yang sudah ada di komputer, jadi tidak perlu mengunduh browser untuk uji.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

export function findBrowser() {
  if (process.env.NFC_BROWSER) return process.env.NFC_BROWSER;
  const env = process.env;
  const list = process.platform === 'win32'
    ? [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((d) => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe'), join(d, 'Chromium/Application/chrome.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium'];
  return list.find((p) => existsSync(p)) ?? null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Page {
  errors = [];
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.wait = new Map();
    ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      if (m.id) {
        const w = this.wait.get(m.id);
        this.wait.delete(m.id);
        if (m.error) w?.reject(new Error(m.error.message));
        else w?.resolve(m.result);
        return;
      }
      if (m.method === 'Runtime.exceptionThrown') this.errors.push(`exception: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') this.errors.push(`console: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') this.errors.push(`log: ${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) this.errors.push(`http ${m.params.response.status}: ${m.params.response.url}`);
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.wait.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"', 20_000);
  }

  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }

  async waitFor(expression, ms = 30_000) {
    const t = Date.now();
    for (;;) {
      const v = await this.evaluate(`Boolean(${expression})`).catch(() => false);
      if (v) return v;
      if (Date.now() - t > ms) throw new Error(`Waktu habis menunggu: ${expression}`);
      await sleep(100);
    }
  }

  viewport(width, height) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }

  async screenshot(path) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
  }

  close() {
    this.ws.close();
  }
}

/** mode 'software' memaksa penggambaran CPU, seperti VPS tanpa GPU; 'hardware' memakai GPU bila ada. */
export async function launch({ mode = 'hardware', width = 1080, height = 1920, headless = true } = {}) {
  const exe = findBrowser();
  if (!exe) throw new Error('Chrome atau Edge tidak ditemukan. Isi NFC_BROWSER dengan lokasi chrome.exe atau msedge.exe.');
  const profile = mkdtempSync(join(tmpdir(), 'nfc-browser-'));
  const args = [
    ...(headless ? ['--headless=new'] : []), '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required',
    ...(mode === 'software' ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--ignore-gpu-blocklist']),
    // Chrome menolak sandbox saat dijalankan sebagai root di dalam container Linux.
    ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank',
  ];
  const proc = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error(`Browser tidak merespons: ${buf.slice(-400)}`)), 30_000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) {
        clearTimeout(t);
        resolve(m[1]);
      }
    });
    proc.once('exit', () => reject(new Error(`Browser berhenti: ${buf.slice(-400)}`)));
  });
  const base = `http://${new URL(endpoint).host}`;
  return {
    exe,
    pid: proc.pid,
    async newPage(w = width, h = height) {
      const t = await (await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl, { maxPayload: 256 * 1024 * 1024 });
      await new Promise((r, j) => {
        ws.once('open', r);
        ws.once('error', j);
      });
      const p = new Page(ws);
      for (const d of ['Page', 'Runtime', 'Log', 'Network']) await p.send(`${d}.enable`);
      await p.viewport(w, h);
      return p;
    },
    async version() {
      return (await (await fetch(`${base}/json/version`)).json()).Browser;
    },
    async close() {
      // Hanya browser yang dimulai skrip ini, dikenali dari PID-nya sendiri.
      proc.kill();
      await new Promise((r) => (proc.exitCode !== null || proc.signalCode ? r() : proc.once('exit', r)));
      await sleep(300);
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Windows kadang masih mengunci berkas profil sementara; folder temp akan dibersihkan sistem.
      }
    },
  };
}

/** CPU kumulatif (detik) dan RAM (MB) seluruh pohon proses. */
export function treeUsage(rootPid) {
  if (process.platform === 'win32') {
    const ps = `$a=Get-CimInstance Win32_Process|Select-Object ProcessId,ParentProcessId,KernelModeTime,UserModeTime,WorkingSetSize;$a|ConvertTo-Json -Compress`;
    const all = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', ps], { maxBuffer: 32 * 1024 * 1024 }).toString());
    const ids = descend(rootPid, all.map((p) => [p.ProcessId, p.ParentProcessId]));
    const mine = all.filter((p) => ids.has(p.ProcessId));
    return { cpuSec: mine.reduce((s, p) => s + (Number(p.KernelModeTime) + Number(p.UserModeTime)) / 1e7, 0), rssMb: mine.reduce((s, p) => s + Number(p.WorkingSetSize), 0) / 1048576, processes: mine.length };
  }
  if (process.platform !== 'linux') return { cpuSec: 0, rssMb: 0, processes: 0 };
  const list = readdirSync('/proc').filter((d) => /^\d+$/.test(d)).flatMap((d) => {
    try {
      const s = readFileSync(`/proc/${d}/stat`, 'utf8');
      const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
      let pss = 0;
      try {
        // PSS membagi memori bersama secara adil antar proses, tidak menghitung ganda.
        pss = Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${d}/smaps_rollup`, 'utf8'))?.[1] ?? 0) / 1024;
      } catch {
        pss = (Number(f[21]) * 4096) / 1048576;
      }
      return [{ pid: Number(d), ppid: Number(f[1]), cpu: (Number(f[11]) + Number(f[12])) / 100, rss: pss }];
    } catch {
      return [];
    }
  });
  const ids = descend(rootPid, list.map((p) => [p.pid, p.ppid]));
  const mine = list.filter((p) => ids.has(p.pid));
  return { cpuSec: mine.reduce((s, p) => s + p.cpu, 0), rssMb: mine.reduce((s, p) => s + p.rss, 0), processes: mine.length };
}

function descend(root, pairs) {
  const ids = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [id, parent] of pairs) if (!ids.has(id) && ids.has(parent)) {
      ids.add(id);
      grew = true;
    }
  }
  return ids;
}
