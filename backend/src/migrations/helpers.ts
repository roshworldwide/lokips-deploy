import type { Database as DB } from 'better-sqlite3';

export interface Migration {
  /** Monotonic version; baseline schema.sql is version 1, so migrations start at 2. */
  version: number;
  name: string;
  up: (db: DB) => void;
}

export function hasColumn(db: DB, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((c) => c.name === column);
}

/** Idempotent ADD COLUMN (SQLite has no IF NOT EXISTS for columns). */
export function addColumn(db: DB, table: string, column: string, decl: string): void {
  if (!hasColumn(db, table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl};`);
  }
}
