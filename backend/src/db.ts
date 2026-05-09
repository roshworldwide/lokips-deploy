import Database, { type Database as DB } from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './env.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(__dirname, './schema.sql');
const SCHEMA_VERSION = 1;

let _db: DB | null = null;

export function getDb(): DB {
  if (_db) return _db;
  const dbFile = resolve(process.cwd(), env.DB_PATH);
  mkdirSync(dirname(dbFile), { recursive: true });
  const db = new Database(dbFile);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  _db = db;
  migrate(db);
  return db;
}

function migrate(db: DB): void {
  const sql = readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(sql);
  const row = db
    .prepare('SELECT version FROM schema_version ORDER BY version DESC LIMIT 1')
    .get() as { version: number } | undefined;
  if (!row || row.version < SCHEMA_VERSION) {
    db.prepare(
      'INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (?, ?)',
    ).run(SCHEMA_VERSION, Date.now());
  }
}

/** Open an isolated in-memory DB (used for tests). */
export function openMemoryDb(): DB {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  const sql = readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(sql);
  return db;
}
