import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 044 — Opinions: L.Topics + anonymous opinions.
 *
 * An L.Topic is a public prompt (its creator is shown, and it lists on their
 * profile). An opinion is an anonymous answer to one: clients only ever see
 * the author's `users.opinion_id` pseudonym, never who they are — so
 * `opinion_id` goes out in `selfUser()` only, never `publicUser()`.
 *
 * `opinion_id` is filled by a column DEFAULT rather than app code so every
 * `INSERT INTO users` site (signup, bots, seed, the system accounts, test
 * helpers) gets one without being touched, and the backfill below covers
 * every account that predates this migration. Format: `opinion` + 6 of
 * [a-z0-9]; the function retries on the (rare) collision so the unique index
 * never fails an insert.
 */
export const m044: Migration = {
  version: 44,
  name: 'opinions',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE OR REPLACE FUNCTION gen_opinion_id() RETURNS text LANGUAGE plpgsql VOLATILE AS $$
      DECLARE
        chars constant text := 'abcdefghijklmnopqrstuvwxyz0123456789';
        candidate text;
      BEGIN
        LOOP
          candidate := 'opinion';
          FOR i IN 1..6 LOOP
            candidate := candidate || substr(chars, 1 + floor(random() * 36)::int, 1);
          END LOOP;
          EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE opinion_id = candidate);
        END LOOP;
        RETURN candidate;
      END $$;

      ALTER TABLE users ADD COLUMN IF NOT EXISTS opinion_id text;
      UPDATE users SET opinion_id = gen_opinion_id() WHERE opinion_id IS NULL;
      ALTER TABLE users ALTER COLUMN opinion_id SET DEFAULT gen_opinion_id();
      ALTER TABLE users ALTER COLUMN opinion_id SET NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS users_opinion_id_idx ON users (opinion_id);

      CREATE TABLE IF NOT EXISTS ltopics (
        id          text PRIMARY KEY,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title       text NOT NULL,
        body        text,
        created_at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ltopics_created ON ltopics (created_at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_ltopics_user ON ltopics (user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS opinions (
        id          text PRIMARY KEY,
        topic_id    text NOT NULL REFERENCES ltopics(id) ON DELETE CASCADE,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body        text NOT NULL,
        created_at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_opinions_topic ON opinions (topic_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_opinions_user ON opinions (user_id, created_at DESC);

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
