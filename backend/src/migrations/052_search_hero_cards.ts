import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 052 — curated Search cards + hashtag categories.
 *
 * Product spec: "Lokips Admin Panel — Developer Handoff" (Bapu, 2026-10-09).
 * Admins publish the featured cards on Search's Trending and News tabs from the
 * admin panel (`admin.lokips.com/`, `routes/heroCards.routes.ts`); the
 * Trending list's category labels come from `topic_categories`, which
 * `lib/topicCategories.ts` fills in-process.
 *
 * This is the handoff's `migrations.sql`, run through the normal migration
 * path instead of a manual `psql -f`, with one deliberate difference:
 * `topic_categories.hashtag` holds the tag exactly as `post_hashtags.tag`
 * stores it — lowercase, no `#` — so it joins without normalising.
 * `curated_hero_cards.hashtag` keeps the handoff's `#tag` form (the API adds
 * the `#`); clients strip it to open the tag's feed.
 *
 * Timestamps are `timestamptz`, not this codebase's usual epoch-millis
 * `bigint`: the admin panel's contract sends and receives ISO strings, and pg
 * serialises a timestamptz to exactly that.
 *
 * History is never hard-deleted. "Take down" and "publish over" both set
 * `expires_at = NOW()`, so the trail of every card stays queryable.
 */
export const m052: Migration = {
  version: 52,
  name: 'search_hero_cards',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS topic_categories (
        hashtag     text PRIMARY KEY,
        category    text NOT NULL,
        confidence  real NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
        source      text NOT NULL CHECK (source IN (
                      'phase1_rules', 'phase2_gemini', 'phase1+phase2_agree',
                      'phase2_unavailable', 'manual')),
        updated_at  timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_topic_categories_updated_at ON topic_categories(updated_at);

      CREATE TABLE IF NOT EXISTS curated_hero_cards (
        id              serial PRIMARY KEY,
        slot            text NOT NULL CHECK (slot IN (
                          'trending_hero', 'news_hero_1', 'news_hero_2',
                          'news_feature_1', 'news_feature_2', 'news_feature_3')),
        kind            text NOT NULL CHECK (kind IN ('topic_broadcast', 'external_article')),
        badge_label     text NOT NULL,
        badge_color     text NOT NULL DEFAULT 'blue' CHECK (badge_color IN ('blue', 'dark', 'red')),
        headline        text NOT NULL,
        hashtag         text,
        article_url     text,
        article_source  text,
        chips           text[] NOT NULL DEFAULT ARRAY[]::text[],
        post_count      integer NOT NULL DEFAULT 0,
        cta_label       text NOT NULL,
        expires_at      timestamptz,
        created_by      text,
        created_at      timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT valid_broadcast CHECK (kind <> 'topic_broadcast' OR hashtag IS NOT NULL),
        CONSTRAINT valid_article CHECK (kind <> 'external_article' OR (article_url IS NOT NULL AND article_source IS NOT NULL))
      );
      -- No "WHERE expires_at > NOW()" predicate: index predicates must be
      -- IMMUTABLE. A few cards a day keeps this plain index plenty.
      CREATE INDEX IF NOT EXISTS idx_hero_cards_slot_created ON curated_hero_cards(slot, created_at DESC);

      -- The live card per slot: the newest one that hasn't expired. Publishing
      -- retires the previous card in the same transaction, so an older card
      -- never "comes back" when a newer one expires.
      CREATE OR REPLACE VIEW v_active_hero_cards AS
      SELECT DISTINCT ON (slot)
             id, slot, kind, badge_label, badge_color, headline,
             hashtag, article_url, article_source, chips,
             post_count, cta_label, created_at
        FROM curated_hero_cards
       WHERE expires_at IS NULL OR expires_at > NOW()
       ORDER BY slot, created_at DESC;
    `);
  },
};
