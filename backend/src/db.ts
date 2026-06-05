import Database, { type Database as DB } from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './env.js';
import { runMigrations } from './migrations/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(__dirname, './schema.sql');
const BASELINE_VERSION = 1; // schema.sql defines the v1 baseline; migrations add 2+

let _db: DB | null = null;

export function getDb(): DB {
  if (_db) return _db;
  const dbFile = resolve(process.cwd(), env.DB_PATH);
  mkdirSync(dirname(dbFile), { recursive: true });
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  initSchema(db);
  _db = db;
  return db;
}

/** Apply the schema.sql baseline, then any pending ordered migrations. */
function initSchema(db: DB): void {
  const sql = readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(sql);
  const row = db
    .prepare('SELECT MAX(version) AS v FROM schema_version')
    .get() as { v: number | null };
  if ((row?.v ?? 0) < BASELINE_VERSION) {
    db.prepare('INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (?, ?)').run(
      BASELINE_VERSION,
      Date.now(),
    );
  }
  runMigrations(db);
}

/** Open an isolated in-memory DB with the full schema + migrations (tests). */
export function openMemoryDb(): DB {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  initSchema(db);
  return db;
}

/**
 * Test hook: inject the DB returned by getDb(). Pass openMemoryDb() before
 * building the server so routes run against an isolated database; pass null to
 * reset. Not used in production code paths.
 */
export function __setDbForTests(db: DB | null): void {
  _db = db;
}
