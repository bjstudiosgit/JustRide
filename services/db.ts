import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
export type Row = Record<string, any>;
export type DB = { query: (sql: string, args?: any[]) => Promise<{ rows: Row[] }> };
const directory = resolve(process.env.DATA_DIR || 'var/demo');
if (!process.env.DATABASE_URL) await mkdir(directory, { recursive: true });
const embedded = process.env.DATABASE_URL ? null : new PGlite(directory);
const pool = embedded ? null : new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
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
export async function initialise() {
  if (!(await one(db, "SELECT to_regclass('public.settings') AS found")).found) {
    const sql = await readFile(
      new URL('../database/migrations/001-platform.sql', import.meta.url),
      'utf8',
    );
    if (embedded) await embedded.exec('BEGIN;' + sql + 'COMMIT;');
    else await pool!.query('BEGIN;' + sql + 'COMMIT;');
  }
  const second = await readFile(
    new URL('../database/migrations/002-accounts.sql', import.meta.url),
    'utf8',
  );
  if (embedded) await embedded.exec(second);
  else await pool!.query(second);
  const pricing = await readFile(
    new URL('../database/migrations/004-pricing.sql', import.meta.url),
    'utf8',
  );
  if (embedded) await embedded.exec(pricing);
  else await pool!.query(pricing);
  if (process.env.DB_POSTGIS === '1') {
    if (embedded) throw Error('PostGIS mode requires DATABASE_URL.');
    await pool!.query(
      await readFile(
        new URL('../database/migrations/003-postgis.optional.sql', import.meta.url),
        'utf8',
      ),
    );
  }
}
export async function closeDB() {
  if (embedded) await embedded.close();
  else await pool!.end();
}
