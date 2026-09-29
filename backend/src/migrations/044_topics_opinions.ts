import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 044 — L.Topics and anonymous Opinions.
 *
 * Two tables with deliberately opposite privacy models, which is the whole
 * point of the feature:
 *
 *   topics    — a discussion prompt. The creator IS public: L.Topics appear on
 *               the creator's profile and are attributed to them.
 *   opinions  — a reply to a topic. The author is NEVER public. `author_id`
 *               exists only so (a) the author can retrieve their own opinions
 *               on the "My Opinions" page, (b) they can delete their own, and
 *               (c) we can rate-limit/ban abuse. It must not leave the server
 *               on any public response — `publicOpinion()` in
 *               lib/serializers.ts is the only serializer for opinions and it
 *               omits the author entirely. Do not add an author to it.
 *
 * **Superseded in part by migration 045.** Opinions are now *pseudonymous*
 * rather than anonymous: each carries the author's Opinion ID, a stable
 * per-account handle. `author_id` is still never published — the rule above
 * holds exactly as written — but opinions by the same account are now linkable
 * to each other. See `045_user_opinion_handle.ts`.
 *
 * Counters are trigger-maintained, matching the posts.*_count convention in
 * schema.pg.sql: reading a count must never require a COUNT(*) over a hot table.
 */
export const m044: Migration = {
  version: 44,
  name: 'topics_opinions',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS topics (
        id             text PRIMARY KEY,
        creator_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title          text NOT NULL,
        description    text NOT NULL DEFAULT '',
        category       text,
        opinions_count integer NOT NULL DEFAULT 0,
        created_at     bigint NOT NULL
      );
      -- The profile query: every topic created by one user, newest first.
      CREATE INDEX IF NOT EXISTS idx_topics_creator ON topics(creator_id, created_at DESC);
      -- The Opinions section feed.
      CREATE INDEX IF NOT EXISTS idx_topics_created ON topics(created_at DESC);

      CREATE TABLE IF NOT EXISTS opinions (
        id             text PRIMARY KEY,
        topic_id       text NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
        -- PRIVATE. See the header comment. Never serialized to a client other
        -- than as "this one is yours" on GET /opinions/mine.
        author_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body           text NOT NULL,
        agree_count    integer NOT NULL DEFAULT 0,
        disagree_count integer NOT NULL DEFAULT 0,
        created_at     bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_opinions_topic ON opinions(topic_id, created_at DESC);
      -- Backs "My Opinions" only. Never joined against a public listing.
      CREATE INDEX IF NOT EXISTS idx_opinions_author ON opinions(author_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS opinion_votes (
        opinion_id text NOT NULL REFERENCES opinions(id) ON DELETE CASCADE,
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        value      smallint NOT NULL CHECK (value IN (-1, 1)),
        voted_at   bigint NOT NULL,
        PRIMARY KEY (opinion_id, user_id)
      );
    `);

    // topics.opinions_count — bumped by opinions, floored at 0 on delete.
    await db.exec(`
      CREATE OR REPLACE FUNCTION fn_topic_opinions_count() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (TG_OP = 'INSERT') THEN
          UPDATE topics SET opinions_count = opinions_count + 1 WHERE id = NEW.topic_id;
        ELSIF (TG_OP = 'DELETE') THEN
          UPDATE topics SET opinions_count = GREATEST(0, opinions_count - 1) WHERE id = OLD.topic_id;
        END IF;
        RETURN NULL;
      END;
      $$;
      DO $do$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_topic_opinions_count' AND NOT tgisinternal) THEN
          CREATE TRIGGER trg_topic_opinions_count AFTER INSERT OR DELETE ON opinions FOR EACH ROW EXECUTE FUNCTION fn_topic_opinions_count();
        END IF;
      END
      $do$;
    `);

    // opinions.agree_count / disagree_count. Unlike the post counters this one
    // must also handle UPDATE: flipping agree→disagree is an UPDATE of the
    // existing (opinion_id, user_id) row, not a delete plus an insert.
    await db.exec(`
      CREATE OR REPLACE FUNCTION fn_opinion_vote_counts() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF (TG_OP = 'INSERT') THEN
          IF (NEW.value = 1) THEN
            UPDATE opinions SET agree_count = agree_count + 1 WHERE id = NEW.opinion_id;
          ELSE
            UPDATE opinions SET disagree_count = disagree_count + 1 WHERE id = NEW.opinion_id;
          END IF;
        ELSIF (TG_OP = 'DELETE') THEN
          IF (OLD.value = 1) THEN
            UPDATE opinions SET agree_count = GREATEST(0, agree_count - 1) WHERE id = OLD.opinion_id;
          ELSE
            UPDATE opinions SET disagree_count = GREATEST(0, disagree_count - 1) WHERE id = OLD.opinion_id;
          END IF;
        ELSIF (TG_OP = 'UPDATE' AND OLD.value <> NEW.value) THEN
          IF (NEW.value = 1) THEN
            UPDATE opinions
               SET agree_count = agree_count + 1,
                   disagree_count = GREATEST(0, disagree_count - 1)
             WHERE id = NEW.opinion_id;
          ELSE
            UPDATE opinions
               SET disagree_count = disagree_count + 1,
                   agree_count = GREATEST(0, agree_count - 1)
             WHERE id = NEW.opinion_id;
          END IF;
        END IF;
        RETURN NULL;
      END;
      $$;
      DO $do$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_opinion_vote_counts' AND NOT tgisinternal) THEN
          CREATE TRIGGER trg_opinion_vote_counts AFTER INSERT OR UPDATE OR DELETE ON opinion_votes FOR EACH ROW EXECUTE FUNCTION fn_opinion_vote_counts();
        END IF;
      END
      $do$;
    `);

    // Supabase exposes `public` through PostgREST and the anon key is public.
    // schema.pg.sql enables RLS on every table for that reason; these three are
    // created after that block ran, so they need it explicitly. No policies =
    // default-deny to anon/authenticated. This backend connects as `postgres`
    // (BYPASSRLS) and is unaffected. Skipped where the role cannot own the
    // table — plain local Postgres has no such restriction, but a hosted
    // instance may.
    await db.exec(`
      ALTER TABLE topics ENABLE ROW LEVEL SECURITY;
      ALTER TABLE opinions ENABLE ROW LEVEL SECURITY;
      ALTER TABLE opinion_votes ENABLE ROW LEVEL SECURITY;
    `);
  },
};
