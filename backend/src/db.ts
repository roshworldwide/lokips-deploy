/**
 * Postgres data layer (Supabase-compatible).
 *
 * Ported from better-sqlite3. To keep the ~429 existing call sites intact, this
 * exposes the SAME shape as the old synchronous driver — `getDb().prepare(sql)`
 * with `.get()/.all()/.run()` and `db.transaction(fn)()` — except every method
 * is now ASYNC (Postgres has no synchronous driver). The per-call-site change is
 * therefore just adding `await`.
 *
 * Two pieces of machinery live here so the rest of the codebase stays clean:
 *   1. `toPg()` rewrites SQLite positional `?` placeholders to Postgres `$1..$n`.
 *   2. An AsyncLocalStorage carries the active transaction client, so a plain
 *      `getDb().prepare(...).run(...)` inside a `db.transaction(...)` body
 *      automatically runs on the transaction connection.
 */
import { Pool, types, type PoolClient, type QueryResult } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';

// Parse Postgres int8 (bigint) as a JS number rather than the default string.
// This codebase stores epoch-millis timestamps and all counts/sums as integers
// that comfortably fit in a JS safe integer (< 2^53), and reads them back as
// numbers (matching better-sqlite3). Without this, COUNT(*)/SUM() and every
// *_at column would surface as strings and break arithmetic + JSON output.
types.setTypeParser(20, (v) => parseInt(v, 10));
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './env.js';
import { runMigrations } from './migrations/index.js';
import { BOT_SCHEMA_SQL } from './bots/schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PG_PATH = resolve(__dirname, './schema.pg.sql');

// ─── ? → $n placeholder translation ─────────────────────────────────────────
// SQLite binds positionally with `?`; Postgres uses `$1..$n`. Every `?` that is
// not inside a single-quoted string, double-quoted identifier, or dollar-quote
// is a placeholder. (Our queries never contain a literal `?` inside a string,
// but the tokenizer is defensive anyway.)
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

// ─── Connection pool ────────────────────────────────────────────────────────
let _pool: Pool | null = null;

/** SSL is required for Supabase/managed hosts, but off for a local cluster. */
function sslConfig(): { rejectUnauthorized: boolean } | undefined {
  if (env.PGSSL === false) return undefined;
  try {
    const host = new URL(env.DATABASE_URL).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return undefined;
  } catch {
    /* fall through */
  }
  return { rejectUnauthorized: false };
}

function pool(): Pool {
  if (!_pool) {
    _pool = new Pool({
      connectionString: env.DATABASE_URL,
      ssl: sslConfig(),
      max: env.PG_POOL_MAX,
      // pg's default is no timeout: with the database unreachable (a security
      // group change, an instance that's gone), a connect hangs until the OS
      // gives up, minutes later, and so does every request. Failing after 10s
      // turns that into an error that switches the API to cache mode
      // (lib/staleCache.ts). The wait for a free pooled client counts against
      // it too: a request queued 10s behind a saturated pool fails rather than
      // waiting on, which the apps' own 30–60s timeouts would only prolong.
      connectionTimeoutMillis: 10_000,
    });
  }
  return _pool;
}

// The active transaction client, if we're inside db.transaction(...).
const txStore = new AsyncLocalStorage<PoolClient>();

/**
 * Run `fn` detached from any active db.transaction() client. AsyncLocalStorage
 * propagates across every async boundary (including a fire-and-forget `void
 * someAsyncFn()` started inside a transaction body), so a query issued from
 * inside one without this wrapper is silently routed to the transaction's
 * client — even after that client has been COMMIT-ed and released back to the
 * pool. `.exit()` is the only mechanism that actually escapes the context;
 * setImmediate/setTimeout/queueMicrotask all still propagate it.
 */
export function outsideTransaction<T>(fn: () => T): T {
  return txStore.exit(fn);
}

function query(text: string, values?: unknown[]): Promise<QueryResult> {
  const client = txStore.getStore();
  if (client) return client.query(text, values as unknown[] | undefined);
  return pool().query(text, values as unknown[] | undefined);
}

// ─── better-sqlite3-shaped async facade ─────────────────────────────────────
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
  /** Run raw SQL (DDL / multi-statement). No placeholder translation. */
  exec(sql: string): Promise<void>;
  /**
   * Mirror of better-sqlite3's `db.transaction(fn)` → returns a function that,
   * when awaited, runs `fn` inside BEGIN/COMMIT (ROLLBACK on throw). Nested
   * calls join the outer transaction.
   */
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
    // Simple-query protocol (no values) so multi-statement DDL + dollar-quoted
    // plpgsql bodies run as one batch.
    const client = txStore.getStore();
    if (client) await client.query(sql);
    else await pool().query(sql);
  },
  transaction<A extends unknown[]>(fn: (...args: A) => void | Promise<void>) {
    return async (...args: A): Promise<void> => {
      if (txStore.getStore()) {
        // Already in a transaction — just run inline (no nested BEGIN).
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
          /* ignore rollback failure */
        }
        throw e;
      } finally {
        client.release();
      }
    };
  },
};

/** The database handle. Synchronous to obtain; every query on it is async. */
export function getDb(): Db {
  return dbFacade;
}

// ─── Schema lifecycle ───────────────────────────────────────────────────────
let _initialized = false;

/**
 * Apply the consolidated Postgres schema (idempotent) and run any pending
 * forward migrations. Call once at server startup before listening, and in
 * test setup. Safe to call repeatedly.
 */
export async function initDb(): Promise<void> {
  if (_initialized) return;
  const sql = readFileSync(SCHEMA_PG_PATH, 'utf-8');

  // Serialise schema application ACROSS PROCESSES with a Postgres advisory
  // lock.
  //
  // `_initialized` only guards one process. On Fly (and any rolling deploy or
  // multi-machine setup) several instances boot against the same database at
  // once and all run this. `CREATE TABLE/INDEX IF NOT EXISTS` is *not* atomic
  // against a concurrent creator — Postgres raises
  // "duplicate key value violates unique constraint pg_type_typname_nsp_index"
  // — so without this, a second machine can crash-loop at boot during an
  // otherwise healthy deploy. Migrations have the same problem: two instances
  // both read MAX(version) and both try to apply the next one.
  //
  // The lock is session-scoped on its own connection, so it is released even
  // if the process is killed mid-migration (the backend dies, the lock goes
  // with it). The key is an arbitrary constant, shared by every instance.
  const LOCK_KEY = 4_812_0725;
  const client = await pool().connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await dbFacade.exec(sql);
    await runMigrations(dbFacade);
    // Bot house accounts (src/bots). Unconditional and idempotent, like the
    // baseline above — never gated on schema_version.
    await dbFacade.exec(BOT_SCHEMA_SQL);
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    } catch {
      /* the session is going away anyway — the lock dies with it */
    }
    client.release();
  }
  _initialized = true;
}

/**
 * Run `fn` only if this process can take the session-level advisory lock `key`
 * right now; otherwise return `{ ran: false }` at once. The lock lives on its
 * own pooled connection for the duration of `fn` (whose queries use other
 * connections), and dies with that connection if the process is killed.
 *
 * The bot runner's stand-in for Lambda's "reserved concurrency = 1": however
 * many backend instances run, one tick executes at a time.
 */
export async function withSessionLock<T>(
  key: number,
  fn: () => Promise<T>,
): Promise<{ ran: true; value: T } | { ran: false }> {
  const client = await pool().connect();
  try {
    const r = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [key]);
    if (!r.rows[0]?.ok) return { ran: false };
    try {
      return { ran: true, value: await fn() };
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [key]);
      } catch {
        /* the session is going away anyway — the lock dies with it */
      }
    }
  } finally {
    client.release();
  }
}

/** Test helper: drop everything and re-apply the schema for an isolated run. */
export async function resetSchema(): Promise<void> {
  await dbFacade.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  _initialized = false;
  await initDb();
}

/** Close the pool (graceful shutdown / test teardown). */
export async function closeDb(): Promise<void> {
  if (_pool) {
    await _pool.end();
    _pool = null;
    _initialized = false;
  }
}
