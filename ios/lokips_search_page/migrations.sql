-- =====================================================================
-- Lokips — Search Page (Trending + News) schema
-- Run on your AWS RDS Postgres (or Supabase while still available).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. topic_categories
--    One row per hashtag. Populated by cron_categorize.py every 10 min.
--    Used to show the "Politics / Sports / Tech" category label next
--    to each row in Trending.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS topic_categories (
    hashtag     TEXT PRIMARY KEY,
    category    TEXT NOT NULL,
    confidence  REAL NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    source      TEXT NOT NULL
                CHECK (source IN (
                    'phase1_rules',
                    'phase2_gemini',
                    'phase1+phase2_agree',
                    'phase2_unavailable',
                    'manual'
                )),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_topic_categories_updated_at
    ON topic_categories(updated_at);

CREATE INDEX IF NOT EXISTS idx_topic_categories_category
    ON topic_categories(category);


-- ---------------------------------------------------------------------
-- 2. curated_hero_cards
--    Manually added by admin (via the Lokips Admin Panel HTML).
--
--    Slots:
--      trending_hero    - the 1 big featured card on Trending tab
--      news_hero_1      - News tab, top hero (topic broadcast — what
--                         Lokips users are saying)
--      news_hero_2      - News tab, second hero (topic broadcast OR
--                         external article; admin picks per-card)
--      news_feature_1-3 - News tab, 3 external articles below the heroes.
--                         Each has an article_url that opens on tap.
--
--    Below news_feature_3, the News tab shows user posts tagged
--    #news (handled by the existing feed query, no admin action needed).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS curated_hero_cards (
    id              SERIAL PRIMARY KEY,
    slot            TEXT NOT NULL
                    CHECK (slot IN (
                        'trending_hero',
                        'news_hero_1',
                        'news_hero_2',
                        'news_feature_1',
                        'news_feature_2',
                        'news_feature_3'
                    )),
    kind            TEXT NOT NULL
                    CHECK (kind IN ('topic_broadcast', 'external_article')),

    badge_label     TEXT NOT NULL,              -- "Live · Delhi" / "Breaking" / "Mint · 3h"
    badge_color     TEXT NOT NULL DEFAULT 'blue'
                    CHECK (badge_color IN ('blue', 'dark', 'red')),

    headline        TEXT NOT NULL,              -- the one-line body text
    hashtag         TEXT,                       -- for topic_broadcast kind
    article_url     TEXT,                       -- for external_article kind — tap opens this
    article_source  TEXT,                       -- "Reuters" / "The Hindu" / "Mint"
    chips           TEXT[] DEFAULT ARRAY[]::TEXT[],
    post_count      INTEGER NOT NULL DEFAULT 0,
    cta_label       TEXT NOT NULL,              -- "View →" / "Read Now →"

    expires_at      TIMESTAMPTZ,                -- NULL = until manually replaced
    created_by      TEXT,                       -- admin email
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT valid_broadcast
        CHECK (kind <> 'topic_broadcast' OR hashtag IS NOT NULL),
    CONSTRAINT valid_article
        CHECK (kind <> 'external_article' OR (article_url IS NOT NULL AND article_source IS NOT NULL))
);

-- Note: no WHERE ... NOW() predicate here — Postgres only allows IMMUTABLE
-- functions in index predicates. The table stays small (a few cards a day),
-- so a plain index on (slot, created_at) is all the view needs.
CREATE INDEX IF NOT EXISTS idx_hero_cards_slot_created
    ON curated_hero_cards(slot, created_at DESC);


-- ---------------------------------------------------------------------
-- 3. VIEW: v_active_hero_cards
--    Returns the latest card per slot that hasn't expired.
--    The frontend hits this directly for both /api/trending and /api/news.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_active_hero_cards AS
SELECT DISTINCT ON (slot)
    id, slot, kind, badge_label, badge_color, headline,
    hashtag, article_url, article_source, chips,
    post_count, cta_label, created_at
FROM curated_hero_cards
WHERE expires_at IS NULL OR expires_at > NOW()
ORDER BY slot, created_at DESC;
