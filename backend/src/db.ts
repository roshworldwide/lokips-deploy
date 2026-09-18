import { Pool, types, type PoolClient, type QueryResult } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

types.setTypeParser(20, (v) => parseInt(v, 10));
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './env.js';
import { runMigrations } from './migrations/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PG_PATH = resolve(__dirname, './schema.pg.sql');

export function toPg(sql: string): string {
  let out = '';
  let i = 0;
  let n = 0;
  const len = sql.length;
  while (i < len) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      i++;
      while (i < len) {
        out += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '"') {
      out += ch;
      i++;
      while (i < len) {
        out += sql[i];
        if (sql[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '$') {
      const m = /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i));
      if (m) {
        const tag = m[0];
        const end = sql.indexOf(tag, i + tag.length);
        const stop = end === -1 ? len : end + tag.length;
        out += sql.slice(i, stop);
        i = stop;
        continue;
      }
    }
    if (ch === '?') {
      n++;
      out += '$' + n;
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

let _pool: Pool | null = null;

function sslConfig(): { rejectUnauthorized: boolean } | undefined {
  if (env.PGSSL === false) return undefined;
  try {
    const host = new URL(env.DATABASE_URL).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return undefined;
  } catch {
  }
  return { rejectUnauthorized: false };
}

function pool(): Pool {
  if (!_pool) {
    _pool = new Pool({
      connectionString: env.DATABASE_URL,
      ssl: sslConfig(),
      max: env.PG_POOL_MAX,
    });
  }
  return _pool;
}

const txStore = new AsyncLocalStorage<PoolClient>();

function query(text: string, values?: unknown[]): Promise<QueryResult> {
  const client = txStore.getStore();
  if (client) return client.query(text, values as unknown[] | undefined);
  return pool().query(text, values as unknown[] | undefined);
}

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface Stmt {
  get<T = any>(...args: unknown[]): Promise<T | undefined>;
  all<T = any>(...args: unknown[]): Promise<T[]>;
  run(...args: unknown[]): Promise<RunResult>;
}

export interface Db {
  prepare(sql: string): Stmt;
  exec(sql: string): Promise<void>;
  transaction<A extends unknown[]>(
    fn: (...args: A) => void | Promise<void>,
  ): (...args: A) => Promise<void>;
}

function makeStmt(sql: string): Stmt {
  const text = toPg(sql);
  return {
    async get<T = any>(...args: unknown[]): Promise<T | undefined> {
      const r = await query(text, args);
      return r.rows[0] as T | undefined;
    },
    async all<T = any>(...args: unknown[]): Promise<T[]> {
      const r = await query(text, args);
      return r.rows as T[];
    },
    async run(...args: unknown[]): Promise<RunResult> {
      const r = await query(text, args);
      return { changes: r.rowCount ?? 0, lastInsertRowid: 0 };
    },
  };
}

const dbFacade: Db = {
  prepare(sql: string): Stmt {
    return makeStmt(sql);
  },
  async exec(sql: string): Promise<void> {
    const client = txStore.getStore();
    if (client) await client.query(sql);
    else await pool().query(sql);
  },
  transaction<A extends unknown[]>(fn: (...args: A) => void | Promise<void>) {
    return async (...args: A): Promise<void> => {
      if (txStore.getStore()) {
        await fn(...args);
        return;
      }
      const client = await pool().connect();
      try {
        await client.query('BEGIN');
        await txStore.run(client, async () => {
          await fn(...args);
        });
        await client.query('COMMIT');
      } catch (e) {
        try {
          await client.query('ROLLBACK');
        } catch {
        }
        throw e;
      } finally {
        client.release();
      }
    };
  },
};

export function getDb(): Db {
  return dbFacade;
}

let _initialized = false;

export async function initDb(): Promise<void> {
  if (_initialized) return;
  const sql = readFileSync(SCHEMA_PG_PATH, 'utf-8');
  await dbFacade.exec(sql);
  await runMigrations(dbFacade);
  _initialized = true;
}

export async function resetSchema(): Promise<void> {
  await dbFacade.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  _initialized = false;
  await initDb();
}

export async function closeDb(): Promise<void> {
  if (_pool) {
    await _pool.end();
    _pool = null;
    _initialized = false;
  }
}
