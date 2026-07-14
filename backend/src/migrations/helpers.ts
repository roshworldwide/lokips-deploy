import type { Db } from '../db.js';

export interface Migration {
  /** Monotonic version. The consolidated schema.pg.sql baseline is version 16. */
  version: number;
  name: string;
  up: (db: Db) => Promise<void>;
}

/** Does a column exist? (Postgres introspection; replaces SQLite PRAGMA table_info.) */
export async function hasColumn(db: Db, table: string, column: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = ? AND column_name = ?`,
    )
    .get(table, column);
  return !!row;
}

/** Idempotent ADD COLUMN. */
export async function addColumn(db: Db, table: string, column: string, decl: string): Promise<void> {
  await db.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${decl};`);
}
