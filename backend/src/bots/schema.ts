/**
 * Bot house-account tables (docs/bots/Lokips_Bot_System_AWS_Spec.md §4).
 *
 * Adapted to this codebase's conventions rather than the spec's literal DDL:
 * `users` instead of `profiles`, text ids from `makeId`, `integer` 0/1 flags,
 * epoch-millisecond `bigint` timestamps and `*_json` text arrays — the same
 * translation schema.pg.sql applies everywhere else.
 *
 * Applied by `initDb()` on EVERY boot, after the versioned migrations, rather
 * than as a migration of its own: the migration runner skips any version at or
 * below MAX(schema_version), which once left a table missing in production and
 * took sign-in down. Everything here is idempotent (IF NOT EXISTS / ON CONFLICT).
 *
 * No route exposes these tables — they are readable and writable only by the
 * backend and by admins with database access (spec §4, "Access"). The one
 * exception is derived: show_bot_badge / badge_label decide the isBot /
 * botLabel fields the serializers add to bot accounts (bots/badge.ts).
 */
export const BOT_SCHEMA_SQL = `
-- 4.1 Flag bot accounts. The runner refuses to act as any user without it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_bot integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_users_is_bot ON users(id) WHERE is_bot = 1;

-- 4.2 One row per bot account. Persona text lives here so it can be tuned
-- without a deploy; the runner never reads personas.json at runtime.
CREATE TABLE IF NOT EXISTS bot_personas (
  id                     text PRIMARY KEY,
  user_id                text NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  is_active              integer NOT NULL DEFAULT 1,
  persona_name           text NOT NULL UNIQUE,
  -- cricket | news | market | business | startup | politics (from persona_name)
  persona_kind           text NOT NULL,
  -- 1 for the personas listed in personas.json political_rules.applies_to
  political_rules_apply  integer NOT NULL DEFAULT 0,
  beat                   text,
  persona_brief          text NOT NULL,
  tone                   text NOT NULL,
  topics_json            text NOT NULL DEFAULT '[]',
  post_types_json        text NOT NULL DEFAULT '[]',
  reply_style            text NOT NULL,
  reply_scope_json       text NOT NULL DEFAULT '[]',
  skip_topics_json       text NOT NULL DEFAULT '[]',
  requires_source_feed   integer NOT NULL DEFAULT 1,
  numbers_mode           text NOT NULL DEFAULT 'source_only' CHECK (numbers_mode IN ('source_only','none')),
  coverage_rules         text,
  example_posts_json     text NOT NULL DEFAULT '[]',
  example_replies_json   text NOT NULL DEFAULT '[]',
  extra_rules            text,
  source_feed_types_json text NOT NULL DEFAULT '[]',
  posts_per_day          integer NOT NULL DEFAULT 15,
  replies_per_day        integer NOT NULL DEFAULT 20,
  likes_per_day          integer NOT NULL DEFAULT 30,
  active_start_ist       text NOT NULL DEFAULT '08:00',
  active_end_ist         text NOT NULL DEFAULT '23:59',
  min_gap_post_minutes   integer NOT NULL DEFAULT 12,
  min_gap_any_minutes    integer NOT NULL DEFAULT 3,
  created_at             bigint NOT NULL,
  updated_at             bigint NOT NULL
);

-- Internal accounts (Lokips_Internal_Accounts_Profiles.md, 5 Nov 2026). The
-- pack's checklist says "add its row to internal_accounts"; that table is
-- defined in Lokips_Internal_Accounts_Dev_Handoff.md, which was NOT in the
-- pack. Rather than invent a second table describing the same ten accounts —
-- which would drift from bot_personas the first time one was edited — the five
-- fields it names (category, position, beat, voice, like keywords) live here.
-- The beat and tone columns already existed and carry beat/voice. See
-- docs/bots/internal-accounts-todo.md before reconciling with the handoff.
ALTER TABLE bot_personas ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE bot_personas ADD COLUMN IF NOT EXISTS category_sort integer NOT NULL DEFAULT 0;
ALTER TABLE bot_personas ADD COLUMN IF NOT EXISTS like_keywords_json text NOT NULL DEFAULT '[]';

-- global_rules / political_rules from personas.json, tunable without a deploy.
CREATE TABLE IF NOT EXISTS bot_rules (
  key        text PRIMARY KEY CHECK (key IN ('global','political')),
  rules_json text NOT NULL DEFAULT '[]',
  updated_at bigint NOT NULL
);

-- 4.3 Feeds per persona. The team fills these in; the seed leaves them empty.
-- leaning: editorial leaning, or 'official' / 'fact_check' (spec §7.13).
CREATE TABLE IF NOT EXISTS bot_sources (
  id              text PRIMARY KEY,
  persona_id      text NOT NULL REFERENCES bot_personas(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('rss','api')),
  url             text NOT NULL,
  label           text NOT NULL,
  leaning         text,
  is_active       integer NOT NULL DEFAULT 1,
  last_fetched_at bigint,
  last_error      text,
  created_at      bigint NOT NULL,
  UNIQUE (persona_id, url)
);

-- 4.4 Ingested items: title, short summary and URL only — never article text.
CREATE TABLE IF NOT EXISTS bot_source_items (
  id           text PRIMARY KEY,
  source_id    text NOT NULL REFERENCES bot_sources(id) ON DELETE CASCADE,
  external_id  text NOT NULL,
  title        text NOT NULL,
  summary      text,
  url          text,
  published_at bigint,
  fetched_at   bigint NOT NULL,
  UNIQUE (source_id, external_id)
);
CREATE INDEX IF NOT EXISTS idx_bot_source_items_fetched ON bot_source_items(fetched_at);
CREATE INDEX IF NOT EXISTS idx_bot_source_items_url ON bot_source_items(url);

CREATE TABLE IF NOT EXISTS bot_source_item_usage (
  source_item_id text NOT NULL REFERENCES bot_source_items(id) ON DELETE CASCADE,
  persona_id     text NOT NULL REFERENCES bot_personas(id) ON DELETE CASCADE,
  used_at        bigint NOT NULL,
  PRIMARY KEY (source_item_id, persona_id)
);

-- 4.5 Tonight's random schedule. claimed_at makes each row executable by
-- exactly one runner even with several backend instances.
CREATE TABLE IF NOT EXISTS bot_schedule (
  id          text PRIMARY KEY,
  persona_id  text NOT NULL REFERENCES bot_personas(id) ON DELETE CASCADE,
  run_date    text NOT NULL,
  action      text NOT NULL CHECK (action IN ('post','reply','like')),
  due_at      bigint NOT NULL,
  claimed_at  bigint,
  executed_at bigint,
  outcome     text
);
CREATE INDEX IF NOT EXISTS idx_bot_schedule_due ON bot_schedule(due_at) WHERE executed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_bot_schedule_persona_date ON bot_schedule(persona_id, run_date);

-- 4.6 Global settings, one row. Defaults are the safe ones: OFF and DRY-RUN.
CREATE TABLE IF NOT EXISTS bot_settings (
  id                                integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled                           integer NOT NULL DEFAULT 0,
  dry_run                           integer NOT NULL DEFAULT 1,
  require_approval                  integer NOT NULL DEFAULT 0,
  -- R2: off by default — the product shows bot accounts like any other
  -- account. The badge text below is the product's call; kept short so it
  -- never crowds the display name out of a row.
  show_bot_badge                    integer NOT NULL DEFAULT 0,
  badge_label                       text NOT NULL DEFAULT 'Automated'
                                      CHECK (char_length(badge_label) BETWEEN 1 AND 24),
  political_pause                   integer NOT NULL DEFAULT 0,
  global_actions_per_hour           integer NOT NULL DEFAULT 150,
  bot_to_bot_max_share              double precision NOT NULL DEFAULT 0.15,
  max_bot_replies_per_post          integer NOT NULL DEFAULT 2,
  max_bot_likes_per_post            integer NOT NULL DEFAULT 3,
  max_bot_interactions_per_user_day integer NOT NULL DEFAULT 4,
  cricket_india_day_override        text NOT NULL DEFAULT 'auto'
                                      CHECK (cricket_india_day_override IN ('auto','yes','no')),
  updated_at                        bigint NOT NULL DEFAULT 0
);
ALTER TABLE bot_settings ADD COLUMN IF NOT EXISTS badge_label text NOT NULL DEFAULT 'Automated'
  CHECK (char_length(badge_label) BETWEEN 1 AND 24);
INSERT INTO bot_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

-- 4.7 Every action, including skips and rejects. status adds 'skipped' to the
-- spec's list so a model skip, a missing target or an overdue row is logged
-- against the action it was for rather than as a separate 'skip' action.
CREATE TABLE IF NOT EXISTS bot_activity_log (
  id                     text PRIMARY KEY,
  persona_id             text REFERENCES bot_personas(id) ON DELETE SET NULL,
  schedule_id            text REFERENCES bot_schedule(id) ON DELETE SET NULL,
  action                 text NOT NULL CHECK (action IN ('post','reply','like','skip')),
  target_post_id         text,
  target_author_id       text,
  target_is_bot          integer,
  source_item_id         text REFERENCES bot_source_items(id) ON DELETE SET NULL,
  model                  text,
  prompt                 text,
  output_text            text,
  input_tokens           integer,
  output_tokens          integer,
  -- tokens spent on selection / check calls, per model: {"gpt-4o-mini":{"in":n,"out":n}}
  aux_tokens_json        text,
  status                 text NOT NULL CHECK (status IN
                           ('published','dry_run','pending_approval','rejected','failed','skipped')),
  reject_reason          text,
  parties_mentioned_json text,
  neutrality_result_json text,
  published_post_id      text,
  published_reply_id     text,
  created_at             bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bot_log_persona ON bot_activity_log(persona_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bot_log_status ON bot_activity_log(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bot_log_target_author ON bot_activity_log(target_author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bot_log_target_post ON bot_activity_log(target_post_id);

-- Cheap-model labels per candidate post, so twelve personas classify a post
-- once, not twelve times. content_sha ties a label to the exact text it was
-- computed on: an edited post is labelled again.
CREATE TABLE IF NOT EXISTS bot_post_labels (
  post_id           text PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  content_sha       text,
  topics_json       text NOT NULL DEFAULT '[]',
  is_political      integer NOT NULL DEFAULT 0,
  distress          integer NOT NULL DEFAULT 0,
  identity_question integer NOT NULL DEFAULT 0,
  communal          integer NOT NULL DEFAULT 0,
  moderation_flagged integer NOT NULL DEFAULT 0,
  -- which personas' skip_topics the post touches (§7.9, for likes too)
  sensitive_json    text NOT NULL DEFAULT '[]',
  model             text,
  created_at        bigint NOT NULL
);
ALTER TABLE bot_post_labels ADD COLUMN IF NOT EXISTS content_sha text;
ALTER TABLE bot_post_labels ADD COLUMN IF NOT EXISTS sensitive_json text NOT NULL DEFAULT '[]';

-- Per IST day: India-match-day detection (§6.6) and when the night was planned.
CREATE TABLE IF NOT EXISTS bot_day_state (
  run_date           text PRIMARY KEY,
  india_match_day    integer,
  india_match_detail text,
  detected_at        bigint,
  planned_at         bigint
);

-- Supabase hardening, as schema.pg.sql does for every public table: RLS with
-- no policies means the auto-exposed PostgREST API serves nothing from these
-- (the backend's role bypasses RLS). schema.pg.sql's own loop runs BEFORE
-- these tables exist on the first boot, so they need it here.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bot_personas','bot_rules','bot_sources','bot_source_items','bot_source_item_usage',
                           'bot_schedule','bot_settings','bot_activity_log','bot_post_labels','bot_day_state'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
`;
