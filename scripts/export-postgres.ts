/**
 * Memindahkan database SQLite ke PostgreSQL: menghasilkan satu berkas SQL berisi skema dan semua data.
 * Pakai: npx tsx scripts/export-postgres.ts [berkas.db] [keluaran.sql]
 * Muat: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f keluaran.sql
 */
import { createWriteStream, existsSync } from 'node:fs';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { type ColType, createSchemaSql, MIGRATIONS, TABLES } from '@nfc/database';

const src = process.argv[2] ?? 'data/netizenfc.db';
const dst = process.argv[3] ?? 'netizenfc-postgres.sql';
if (!existsSync(src)) {
  console.error(`Database tidak ditemukan: ${src}`);
  process.exit(1);
}

const quote = (s: string): string => `'${s.replaceAll('\u0000', '').replaceAll("'", "''")}'`;
function literal(v: unknown, t: ColType): string {
  if (v === null || v === undefined) return 'NULL';
  switch (t) {
    case 'bool': return Number(v) ? 'TRUE' : 'FALSE';
    case 'json': return `${quote(String(v))}::jsonb`;
    case 'text': return quote(String(v));
    default: return Number.isFinite(Number(v)) ? String(v) : 'NULL';
  }
}

const db = new DatabaseSync(src, { readOnly: true });
const out = createWriteStream(dst);
const put = async (s: string): Promise<void> => {
  if (!out.write(`${s}\n`)) await once(out, 'drain');
};
await put('SET standard_conforming_strings = on;\nBEGIN;');
for (const sql of createSchemaSql('postgres')) await put(`${sql};`);
await put('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at BIGINT NOT NULL);');
for (const m of MIGRATIONS) await put(`INSERT INTO schema_migrations VALUES (${m.version}, ${quote(m.name)}, ${Date.now()});`);

let total = 0;
for (const t of TABLES) {
  const cols = Object.entries(t.columns);
  const names = cols.map(([n]) => n).join(', ');
  let batch: string[] = [];
  let n = 0;
  const flush = async (): Promise<void> => {
    if (batch.length) await put(`INSERT INTO ${t.name} (${names}) VALUES\n${batch.join(',\n')};`);
    batch = [];
  };
  for (const r of db.prepare(`SELECT ${names} FROM ${t.name}`).iterate() as Iterable<Record<string, unknown>>) {
    batch.push(`(${cols.map(([c, d]) => literal(r[c], d.type)).join(', ')})`);
    n++;
    if (batch.length >= 250) await flush();
  }
  await flush();
  const serial = cols.find(([, c]) => c.type === 'serial')?.[0];
  if (serial) await put(`SELECT setval(pg_get_serial_sequence('${t.name}', '${serial}'), GREATEST(1, (SELECT COALESCE(MAX(${serial}), 1) FROM ${t.name})));`);
  console.log(`${t.name.padEnd(22)} ${n} baris`);
  total += n;
}
await put('COMMIT;');
out.end();
await once(out, 'finish');
db.close();
console.log(`${total} baris ditulis ke ${dst}`);
