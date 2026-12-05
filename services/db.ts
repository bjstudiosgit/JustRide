import { hosted } from './hosting.ts';
import pg from 'pg';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
export type Row = Record<string, any>;
export type DB = { query: (sql: string, args?: any[]) => Promise<{ rows: Row[] }> };
const directory = resolve(process.env.DATA_DIR || 'var/demo');
if (hosted && !process.env.DATABASE_URL) throw Error('Hosted mode requires DATABASE_URL.');
if (!process.env.DATABASE_URL) await mkdir(directory, { recursive: true });
const embedded = process.env.DATABASE_URL
  ? null
  : new (await import('@electric-sql/pglite')).PGlite(directory);
const pool = embedded
  ? null
  : new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: hosted ? 3 : 8,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
export const db: DB = (embedded || pool)!;
export const rows = async (d: DB, s: string, a: any[] = []) => (await d.query(s, a)).rows;
export const one = async (d: DB, s: string, a: any[] = []) => (await rows(d, s, a))[0];
export const uid = () => randomUUID();
export const secret = () => randomBytes(32).toString('base64url');
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export const passhash = (p: string) => {
  const salt = randomBytes(16).toString('hex');
  return salt + '.' + scryptSync(p, salt, 64).toString('hex');
};
export const matches = (p: string, s: string) => {
  const [salt, key] = s.split('.');
  return timingSafeEqual(scryptSync(p, salt, 64), Buffer.from(key, 'hex'));
};
export async function tx<T>(fn: (d: DB) => Promise<T>): Promise<T> {
  // Also serialises competing writers from separate API processes on PostgreSQL.
  const run = async (d: DB) => {
    await d.query("SELECT key FROM settings WHERE key='dispatch' FOR UPDATE");
    return fn(d);
  };
  if (embedded) return embedded.transaction((t) => run(t));
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    const result = await run(c);
    await c.query('COMMIT');
    return result;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}
const migrations = [
  '001-platform.sql',
  '002-accounts.sql',
  '004-pricing.sql',
  '005-hosting.sql',
  '006-just-ride-brand.sql',
];
async function applyMigrations(d: DB, exec: (s: string) => Promise<unknown>) {
  // Preserve the migration history of an existing installation.
  await d.query('ALTER TABLE IF EXISTS directride_migrations RENAME TO justride_migrations');
  await d.query(
    'CREATE TABLE IF NOT EXISTS justride_migrations (name text PRIMARY KEY, applied timestamptz NOT NULL DEFAULT now())',
  );
  const done = new Set((await rows(d, 'SELECT name FROM justride_migrations')).map((m) => m.name));
  const files = [...migrations];
  if (process.env.DB_POSTGIS === '1') {
    if (embedded) throw Error('PostGIS mode requires DATABASE_URL.');
    files.push('003-postgis.optional.sql');
  }
  for (const file of files) {
    if (done.has(file)) continue;
    // Older local installations already have the original schema.
    if (
      file !== '001-platform.sql' ||
      !(await one(d, "SELECT to_regclass('public.settings') AS found")).found
    ) {
      const sql = await readFile(
        new URL('../database/migrations/' + file, import.meta.url),
        'utf8',
      );
      await exec(sql);
    }
    await d.query('INSERT INTO justride_migrations(name) VALUES($1)', [file]);
  }
}
export async function initialise() {
  if (embedded) {
    await embedded.transaction((t) => applyMigrations(t, (sql) => t.exec(sql)));
    return;
  }
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(49184, 1)');
    await applyMigrations(c, (sql) => c.query(sql));
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
export async function closeDB() {
  if (embedded) await embedded.close();
  else await pool!.end();
}
