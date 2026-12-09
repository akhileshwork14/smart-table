// Minimal forward-only migration runner: applies infra/migrations/*.sql in order.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

await client.connect();
await client.query(
  'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
);
const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
  if (done.has(file)) continue;
  console.log('applying', file);
  try {
    await client.query('begin');
    await client.query(await readFile(path.join(dir, file), 'utf8'));
    await client.query('insert into schema_migrations(name) values ($1)', [file]);
    await client.query('commit');
  } catch (e) {
    await client.query('rollback');
    console.error('failed', file, e);
    process.exit(1);
  }
}
await client.end();
console.log('migrations up to date');
