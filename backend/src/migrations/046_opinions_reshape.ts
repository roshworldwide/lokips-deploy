import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 046 — bring databases that ran the *first* version of 044 up to
 * the shape the opinions routes expect.
 *
 * 044 was rewritten in place after it had already run on some databases
 * (commit 1649494). Those databases have `schema_version` 44 recorded, so the
 * new body never ran: `ltopics` still has `title`/`body` instead of
 * `slug`/`description`/`logo`/`views`, `opinions` lacks `avatar_seed`/`views`,
 * and the votes/saves/view-log tables don't exist ("column t.slug does not
 * exist"). On a database that ran the current 044 every statement here is a
 * no-op. Lesson: never edit a migration that has shipped — add a new one.
 */
export const m046: Migration = {
  version: 46,
  name: 'opinions_reshape',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE OR REPLACE FUNCTION gen_opinion_id() RETURNS text LANGUAGE plpgsql VOLATILE AS $$
      DECLARE
        chars constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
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

      ALTER TABLE ltopics ADD COLUMN IF NOT EXISTS slug citext;
      ALTER TABLE ltopics ADD COLUMN IF NOT EXISTS description text;
      ALTER TABLE ltopics ADD COLUMN IF NOT EXISTS logo text;
      ALTER TABLE ltopics ADD COLUMN IF NOT EXISTS views integer NOT NULL DEFAULT 0;

      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = current_schema() AND table_name = 'ltopics' AND column_name = 'title') THEN
          -- Old ids were lowercase; the current format is uppercase. A bijection
          -- over the old (all-lowercase) set, so it can't collide.
          UPDATE users SET opinion_id = 'opinion' || upper(substr(opinion_id, 8)) WHERE opinion_id ~ '[a-z]' AND opinion_id LIKE 'opinion%';

          -- slug = title stripped to [A-Za-z0-9] (the SLUG rule, <= 50 chars);
          -- duplicates and titles with no usable chars get an id-derived suffix.
          -- Title + body are kept verbatim in description, so no text is lost.
          EXECUTE $q$
            UPDATE ltopics t SET
              slug = x.base || CASE WHEN x.rn > 1 OR x.base = '' THEN upper(substr(md5(t.id), 1, 6)) ELSE '' END,
              description = CASE WHEN coalesce(btrim(t.body), '') = '' THEN t.title ELSE t.title || E'\\n\\n' || t.body END
            FROM (
              SELECT id, base, row_number() OVER (PARTITION BY lower(base) ORDER BY created_at, id) AS rn
                FROM (SELECT id, created_at, left(regexp_replace(title, '[^A-Za-z0-9]', '', 'g'), 44) AS base FROM ltopics) b
            ) x
            WHERE x.id = t.id AND t.slug IS NULL
          $q$;
          ALTER TABLE ltopics DROP COLUMN title;
          ALTER TABLE ltopics DROP COLUMN IF EXISTS body;
        END IF;
      END $$;

      ALTER TABLE ltopics ALTER COLUMN slug SET NOT NULL;
      ALTER TABLE ltopics ALTER COLUMN description SET NOT NULL;
      -- Same name Postgres gives 044's inline UNIQUE, so this no-ops there.
      CREATE UNIQUE INDEX IF NOT EXISTS ltopics_slug_key ON ltopics (slug);

      ALTER TABLE opinions ADD COLUMN IF NOT EXISTS avatar_seed text;
      UPDATE opinions SET avatar_seed = 'seed-' || substr(md5(id), 1, 8) WHERE avatar_seed IS NULL;
      ALTER TABLE opinions ALTER COLUMN avatar_seed SET NOT NULL;
      ALTER TABLE opinions ADD COLUMN IF NOT EXISTS views integer NOT NULL DEFAULT 0;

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
    `);
  },
};
