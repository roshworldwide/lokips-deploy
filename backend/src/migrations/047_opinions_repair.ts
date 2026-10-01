import type { Db } from '../db.js';
import { hasColumn, type Migration } from './helpers.js';

/**
 * Migration 047 — repair Opinions side tables that predate 044.
 *
 * Production already had an `opinion_votes` from an earlier, hand-built
 * Opinions design (`value`/`voted_at`, FK to an `opinions` table since moved
 * to a `legacy` schema). 044 and 046 use `CREATE TABLE IF NOT EXISTS`, so they
 * kept it, and every opinion query failed with "column v.dir does not exist".
 *
 * A side table that is missing a column the routes read, or that has a foreign
 * key leaving `public`, is moved to `legacy.<name>_pre047` (kept, not dropped)
 * and recreated with the 044 shape. Where 044 created the tables itself this
 * is a no-op.
 */
const EXPECTED: Record<string, string[]> = {
  opinion_votes: ['opinion_id', 'user_id', 'dir'],
  opinion_saves: ['opinion_id', 'user_id', 'created_at'],
  ltopic_saves: ['topic_id', 'user_id', 'created_at'],
  opinion_view_log: ['kind', 'target_id', 'user_id', 'viewed_at'],
  opinion_reports: ['id', 'target_id', 'reporter_id', 'reason', 'status', 'created_at'],
};

async function isDrifted(db: Db, table: string, columns: string[]): Promise<boolean> {
  const exists = await db
    .prepare(`SELECT 1 AS ok FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ?`)
    .get(table);
  if (!exists) return false; // the CREATE below makes it
  for (const column of columns) if (!(await hasColumn(db, table, column))) return true;
  const foreignFk = await db
    .prepare(
      `SELECT 1 AS ok FROM pg_constraint c
         JOIN pg_class r ON r.oid = c.confrelid
         JOIN pg_namespace n ON n.oid = r.relnamespace
        WHERE c.conrelid = ?::regclass AND c.contype = 'f' AND n.nspname <> 'public'`,
    )
    .get(`public.${table}`);
  return !!foreignFk;
}

export const m047: Migration = {
  version: 47,
  name: 'opinions_repair',
  async up(db: Db): Promise<void> {
    for (const [table, columns] of Object.entries(EXPECTED)) {
      if (!(await isDrifted(db, table, columns))) continue;
      // Indexes and constraints move with the table, so their names are free
      // for the recreated one.
      await db.exec(`
        CREATE SCHEMA IF NOT EXISTS legacy;
        ALTER TABLE public.${table} RENAME TO ${table}_pre047;
        ALTER TABLE public.${table}_pre047 SET SCHEMA legacy;
      `);
    }

    await db.exec(`
      CREATE TABLE IF NOT EXISTS opinion_votes (
        opinion_id  text NOT NULL REFERENCES opinions(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dir         smallint NOT NULL CHECK (dir IN (1, -1)),
        PRIMARY KEY (opinion_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS opinion_saves (
        opinion_id  text NOT NULL REFERENCES opinions(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  bigint NOT NULL,
        PRIMARY KEY (opinion_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS ltopic_saves (
        topic_id    text NOT NULL REFERENCES ltopics(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  bigint NOT NULL,
        PRIMARY KEY (topic_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS opinion_view_log (
        kind       text NOT NULL CHECK (kind IN ('topic', 'opinion')),
        target_id  text NOT NULL,
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        viewed_at  bigint NOT NULL,
        PRIMARY KEY (kind, target_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS opinion_reports (
        id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        target_id    text NOT NULL REFERENCES opinions(id) ON DELETE CASCADE,
        reporter_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reason       text NOT NULL,
        status       text NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','actioned','dismissed')),
        created_at   bigint NOT NULL,
        UNIQUE (target_id, reporter_id)
      );
    `);
  },
};
