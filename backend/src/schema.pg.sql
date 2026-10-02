-- Lokips backend schema — PostgreSQL port.
--
-- This single file recreates the FULL current schema as it exists after the
-- SQLite baseline (schema.sql, version 1) plus all migrations 002–016 are
-- applied. It is idempotent and safe to re-run.
--
-- Translation notes (SQLite -> PostgreSQL):
--   * Boolean/flag columns stay `integer` (the app reads them as JS numbers and
--     compares `= 1` / `= 0`), NOT native boolean.
--   * Epoch-millisecond timestamps (Date.now()) are `bigint`.
--   * `*_json` columns stay `text` (the app JSON.parse/stringify them).
--   * `INTEGER PRIMARY KEY AUTOINCREMENT` -> `bigint GENERATED ALWAYS AS IDENTITY`.
--   * Case-insensitive UNIQUE columns that were `COLLATE NOCASE` are `citext`.
--   * Denormalized post-count triggers (migration 004) are plpgsql triggers.
--   * Tables are ordered so every FK target is created before it is referenced.

CREATE EXTENSION IF NOT EXISTS citext;

-- ─── SCHEMA VERSION ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS schema_version (
  version    integer PRIMARY KEY,
  applied_at bigint NOT NULL
);

-- ─── USERS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                      text PRIMARY KEY,
  name                    text NOT NULL,
  username                citext NOT NULL UNIQUE,
  email                   citext NOT NULL UNIQUE,
  password_hash           text NOT NULL,
  bio                     text NOT NULL DEFAULT '',
  avatar_url              text,
  banner_url              text,
  type                    text NOT NULL DEFAULT 'individual' CHECK(type IN ('individual','company','club')),
  is_verified             integer NOT NULL DEFAULT 0,
  verified_at             bigint,
  is_onboarded            integer NOT NULL DEFAULT 0,
  allow_messages          integer NOT NULL DEFAULT 1,
  email_verified          integer NOT NULL DEFAULT 0,
  email_verified_at       bigint,
  phone                   text,
  phone_verified          integer NOT NULL DEFAULT 0,
  joined_date             text NOT NULL,
  created_at              bigint NOT NULL,
  updated_at              bigint NOT NULL,
  -- profile fields
  tagline                 text,
  industry                text,
  company_size            text,
  country                 text,
  city                    text,
  address                 text,
  description             text,
  "current_role"          text,   -- quoted: current_role is a reserved word in PostgreSQL
  professional_company    text,
  company_link            text,
  website                 text,
  location                text,
  open_to_work            integer NOT NULL DEFAULT 0,
  is_hiring               integer NOT NULL DEFAULT 0,
  -- subscription
  subscription_tier       text NOT NULL DEFAULT 'free' CHECK(subscription_tier IN ('free','portfolio','bureaucrat')),
  subscription_started_at bigint,
  -- migration 014_account_deletion
  deleted_at              bigint,
  -- migration 015_follow_requests
  is_private              integer NOT NULL DEFAULT 0,
  -- migration 016_message_privacy: 'everyone' | 'following' | 'followers'
  -- 'following' = only people this user follows may open a chat with them.
  -- 'followers' = only this user's followers may open a chat with them.
  who_can_message         text NOT NULL DEFAULT 'everyone'
);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- Applied on every boot so existing databases pick the column up (the CREATE
-- TABLE above only runs for a brand-new database).
ALTER TABLE users ADD COLUMN IF NOT EXISTS who_can_message text NOT NULL DEFAULT 'everyone';
CREATE INDEX IF NOT EXISTS idx_users_email    ON users(email);
-- migration 007_unique_verified_phone: only VERIFIED phones must be unique.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_verified_unique
  ON users(phone) WHERE phone IS NOT NULL AND phone_verified = 1;

CREATE TABLE IF NOT EXISTS user_interests (
  user_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interest text NOT NULL,
  PRIMARY KEY (user_id, interest)
);

-- ─── EMAIL / PASSWORD VERIFICATION ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_verifications (
  email      citext PRIMARY KEY,
  code       text NOT NULL,
  expires_at bigint NOT NULL
);

-- migration 017: pending (unverified) signups.
-- A signup no longer creates a `users` row. It parks the registration here until
-- the email OTP is confirmed, so an abandoned signup never permanently burns a
-- username. Rows are swept once `expires_at` passes (24h TTL), which frees the
-- username/email again. Uniqueness is enforced here AND against `users`.
CREATE TABLE IF NOT EXISTS pending_signups (
  id             text PRIMARY KEY,
  name           text NOT NULL,
  username       citext NOT NULL UNIQUE,
  email          citext NOT NULL UNIQUE,
  password_hash  text NOT NULL,
  type           text NOT NULL DEFAULT 'individual' CHECK(type IN ('individual','company','club')),
  interests_json text NOT NULL DEFAULT '[]',
  created_at     bigint NOT NULL,
  expires_at     bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_signups_expires ON pending_signups(expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  token      text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at bigint NOT NULL,
  used       integer NOT NULL DEFAULT 0,
  -- migration 009_password_reset_code
  code       text
);

-- ─── SESSIONS (migration 002) ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sessions (
  id           text PRIMARY KEY,
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   bigint NOT NULL,
  last_seen_at bigint NOT NULL,
  revoked_at   bigint,
  user_agent   text
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked_at);

-- ─── PHONE OTPS (migration 008) ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS phone_otps (
  user_id    text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  phone      text NOT NULL,
  code       text NOT NULL,
  attempts   integer NOT NULL DEFAULT 0,
  expires_at bigint NOT NULL,
  created_at bigint NOT NULL
);

-- ─── FOLLOWS ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS follows (
  follower_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followed_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  bigint NOT NULL,
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);

-- migration 017_blocking: server-backed blocks (previously client-local only).
-- A block hides BOTH directions across the platform: neither party sees the
-- other's profile, posts, tools, comments or clubs, and neither can message.
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_id);

-- Mute is one-directional and cosmetic: it only silences notifications from
-- that user. It never hides content, unlike a block.
CREATE TABLE IF NOT EXISTS user_mutes (
  muter_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (muter_id, muted_id),
  CHECK (muter_id <> muted_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_followed ON follows(followed_id);

-- migration 015_follow_requests
CREATE TABLE IF NOT EXISTS follow_requests (
  requester_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   bigint NOT NULL,
  PRIMARY KEY (requester_id, target_id),
  CHECK (requester_id <> target_id)
);
CREATE INDEX IF NOT EXISTS idx_follow_requests_target ON follow_requests(target_id, created_at DESC);

-- ─── CLUBS (created before posts/notifications which reference clubs) ─────────
CREATE TABLE IF NOT EXISTS clubs (
  id                text PRIMARY KEY,
  name              text NOT NULL,
  slug              citext NOT NULL UNIQUE,
  description       text NOT NULL DEFAULT '',
  category          text,
  is_private        integer NOT NULL DEFAULT 0,
  requires_approval integer NOT NULL DEFAULT 0,
  owner_id          text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  avatar_url        text,
  banner_url        text,
  activity_level    text NOT NULL DEFAULT 'medium' CHECK(activity_level IN ('high','medium','low')),
  is_verified       integer NOT NULL DEFAULT 0,
  created_at        bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS club_members (
  club_id   text NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin','owner')),
  status    text NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','banned','declined')),
  joined_at bigint NOT NULL,
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_club_members_user ON club_members(user_id);

CREATE TABLE IF NOT EXISTS club_tags (
  club_id text NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  tag     text NOT NULL,
  PRIMARY KEY (club_id, tag)
);

-- ─── TOOLS (created before posts/notifications which reference tools) ─────────
CREATE TABLE IF NOT EXISTS tools (
  id           text PRIMARY KEY,
  owner_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  slug         citext NOT NULL UNIQUE,
  tagline      text NOT NULL DEFAULT '',
  description  text NOT NULL DEFAULT '',
  category     text,
  image_url    text,
  website_url  text,
  price_inr    integer NOT NULL DEFAULT 0,
  is_published integer NOT NULL DEFAULT 0,
  views_count  integer NOT NULL DEFAULT 0,
  created_at   bigint NOT NULL,
  updated_at   bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tools_owner ON tools(owner_id);

-- Tool views (migration 024). Append-only; the route dedups to one row per
-- viewer per hour and the trigger below maintains tools.views_count.
CREATE TABLE IF NOT EXISTS tool_views (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tool_id   text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  viewer_id text REFERENCES users(id) ON DELETE SET NULL,
  ts        bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tool_views_tool ON tool_views(tool_id, ts);
CREATE INDEX IF NOT EXISTS idx_tool_views_viewer ON tool_views(tool_id, viewer_id, ts);

-- Relevance search infrastructure (mirrors migration 020 for fresh databases).
-- pg_trgm is optional: search degrades to FTS-only when the host disallows it.
DO $ext$ BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_trgm unavailable — tools search degrades to FTS-only';
END $ext$;
ALTER TABLE tools ADD COLUMN IF NOT EXISTS search_tsv tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(tagline, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(category, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C')
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_tools_search_tsv ON tools USING GIN (search_tsv);
DO $trgmidx$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX IF NOT EXISTS idx_tools_name_trgm ON tools USING GIN (name gin_trgm_ops);
  END IF;
END $trgmidx$;

CREATE TABLE IF NOT EXISTS tool_tags (
  tool_id text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  tag     text NOT NULL,
  PRIMARY KEY (tool_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_tool_tags_tag ON tool_tags (tag);

CREATE TABLE IF NOT EXISTS tool_likes (
  tool_id    text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (tool_id, user_id)
);

CREATE TABLE IF NOT EXISTS tool_saves (
  tool_id  text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  user_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at bigint NOT NULL,
  PRIMARY KEY (tool_id, user_id)
);

CREATE TABLE IF NOT EXISTS tool_comments (
  id         text PRIMARY KEY,
  tool_id    text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content    text NOT NULL,
  created_at bigint NOT NULL
);

-- migration 023: structured professional details behind Corporate View.
-- Resume files are never stored server-side (parsing runs client-side, in the
-- user's browser, against a copy kept only in their IndexedDB) — this table
-- holds just the structured data the user reviewed and saved, plus a label
-- for the "Resume Import" status (see migration 027).
CREATE TABLE IF NOT EXISTS user_professional (
  user_id        text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  resume_name    text,
  parsed_at      bigint,
  data_json      text NOT NULL DEFAULT '{}',
  updated_at     bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS tool_reports (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tool_id      text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  reporter_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason       text NOT NULL,
  created_at   bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS tool_collaboration_requests (
  id            text PRIMARY KEY,
  tool_id       text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  requester_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message       text,
  status        text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
  created_at    bigint NOT NULL,
  responded_at  bigint
);

-- migration 011_tool_versions
CREATE TABLE IF NOT EXISTS tool_versions (
  id           text PRIMARY KEY,
  tool_id      text NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  uploader_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version      text NOT NULL,
  notes        text,
  file_url     text,
  status       text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at   bigint NOT NULL,
  responded_at bigint
);
CREATE INDEX IF NOT EXISTS idx_tool_versions_tool ON tool_versions(tool_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tool_versions_uploader ON tool_versions(uploader_id, created_at DESC);

-- ─── CONVERSATIONS / MESSAGES ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS conversations (
  id              text PRIMARY KEY,
  created_at      bigint NOT NULL,
  last_message_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unread_count    integer NOT NULL DEFAULT 0,
  joined_at       bigint NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cp_user ON conversation_participants(user_id);
-- Delivery receipts (migration 021): bumped when this participant's client
-- fetches the inbox or a thread; senders derive the 2nd grey tick from it.
ALTER TABLE conversation_participants ADD COLUMN IF NOT EXISTS last_delivered_at bigint NOT NULL DEFAULT 0;
-- migration 023: pinned post + individual-profile fields that had nowhere to save.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pinned_post_id text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS birthday text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS skills_json text NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS messages (
  id              text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body            text NOT NULL DEFAULT '',
  media_url       text,
  document_json   text,
  reply_to        text REFERENCES messages(id) ON DELETE SET NULL,
  created_at      bigint NOT NULL,
  read_at         bigint
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
-- migration 023: WhatsApp-style deletion. `deleted_for_everyone` tombstones the
-- row for both sides ("This message was deleted"); `deleted_for_json` lists the
-- user ids who deleted it only for themselves.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_for_everyone integer NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_for_json text NOT NULL DEFAULT '[]';

-- ─── POSTS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS posts (
  id                text PRIMARY KEY,
  user_id           text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content           text NOT NULL DEFAULT '',
  media_json        text NOT NULL DEFAULT '[]',
  -- migration 048: array PARALLEL to media_json, one entry per item —
  -- {"width":1920,"height":1080,"duration":12.5}. Entries may be null and the
  -- array may be shorter than media_json; a missing entry means "unknown" and
  -- the client falls back to measuring on load. Kept separate rather than
  -- enriching media_json, because that is a plain string array in every
  -- shipped iOS/Android build and changing its element type would break them.
  media_meta_json   text NOT NULL DEFAULT '[]',
  media_type        text,
  hashtags_json     text NOT NULL DEFAULT '[]',
  club_id           text REFERENCES clubs(id) ON DELETE SET NULL,
  thread_id         text,
  parent_id         text,
  is_thread_head    integer NOT NULL DEFAULT 1,
  reply_permission  text NOT NULL DEFAULT 'everyone' CHECK(reply_permission IN ('everyone','following','mentioned','verified')),
  created_at        bigint NOT NULL,
  deleted_at        bigint,
  -- migration 004_post_counts: denormalized engagement counts (trigger-maintained)
  likes_count       integer NOT NULL DEFAULT 0,
  reposts_count     integer NOT NULL DEFAULT 0,
  replies_count     integer NOT NULL DEFAULT 0,
  shares_count      integer NOT NULL DEFAULT 0,
  impressions_count integer NOT NULL DEFAULT 0,
  -- migration 017: scheduled publishing. Epoch millis, UTC (absolute instant, the
  -- client picks the timezone). NULL = published immediately. Feeds filter on
  -- `scheduled_at IS NULL OR scheduled_at <= now`, so no scheduler is required.
  scheduled_at      bigint
);
-- Applied on every boot so existing databases pick the column up.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS scheduled_at bigint;
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user    ON posts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_club    ON posts(club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_thread  ON posts(thread_id);
CREATE INDEX IF NOT EXISTS idx_posts_scheduled ON posts(scheduled_at) WHERE scheduled_at IS NOT NULL;
-- Personalized-feed keyset scan (tier is computed, but this covers the base set).
CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(created_at DESC, id DESC)
  WHERE deleted_at IS NULL AND club_id IS NULL;

CREATE TABLE IF NOT EXISTS post_likes (
  post_id    text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_likes_user ON post_likes(user_id);

-- migration 023: post reports (the "Report post" action in the meatball menu).
CREATE TABLE IF NOT EXISTS post_reports (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id      text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason       text NOT NULL,
  details      text,
  status       text NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','actioned','dismissed')),
  created_at   bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_reports_post ON post_reports(post_id);

CREATE TABLE IF NOT EXISTS post_saves (
  post_id  text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at bigint NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_saves_user ON post_saves(user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS post_reposts (
  post_id    text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_reposts_user ON post_reposts(user_id);

CREATE TABLE IF NOT EXISTS post_shares (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id    text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    text REFERENCES users(id) ON DELETE SET NULL,
  channel    text,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS post_impressions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id    text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    text REFERENCES users(id) ON DELETE SET NULL,
  ts         bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_impressions_post ON post_impressions(post_id, ts);

-- migration 005_post_hashtags
CREATE TABLE IF NOT EXISTS post_hashtags (
  post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag     text NOT NULL,
  PRIMARY KEY (post_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_post_hashtags_tag ON post_hashtags(tag);

-- ─── MESSAGE SHARED POST (migration 047; references posts, so after posts) ────
-- A DM can carry a shared post — the inbox share card. Lives here rather than
-- beside the other `messages` columns because `messages` is created before
-- `posts` and the foreign key needs the target to exist (same reason as CLUB
-- POST REPORTS below).
--
-- SET NULL, not CASCADE: deleting the post must not delete someone else's
-- message out of a thread. The card degrades to unavailable instead.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS shared_post_id text REFERENCES posts(id) ON DELETE SET NULL;
-- Partial: almost no message shares anything, and the only read filters on
-- IS NOT NULL. Indexing the NULLs would be most of the table for no reads.
CREATE INDEX IF NOT EXISTS idx_messages_shared_post ON messages(shared_post_id) WHERE shared_post_id IS NOT NULL;

-- ─── REPLIES ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS replies (
  id                   text PRIMARY KEY,
  post_id              text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  parent_reply_id      text REFERENCES replies(id) ON DELETE CASCADE,
  user_id              text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content              text NOT NULL,
  mentioned_users_json text NOT NULL DEFAULT '[]',
  is_hidden            integer NOT NULL DEFAULT 0,
  hidden_by            text REFERENCES users(id) ON DELETE SET NULL,
  created_at           bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_replies_post   ON replies(post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_replies_parent ON replies(parent_reply_id);

CREATE TABLE IF NOT EXISTS reply_likes (
  reply_id   text NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

CREATE TABLE IF NOT EXISTS reply_reposts (
  reply_id   text NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at bigint NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

-- reply_saves (baseline + migration 016_reply_saves; identical definition)
CREATE TABLE IF NOT EXISTS reply_saves (
  reply_id   text NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at   bigint NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

-- ─── CLUB POST REPORTS (references posts, created after posts) ────────────────
CREATE TABLE IF NOT EXISTS club_post_reports (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id     text NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  post_id     text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      text,
  created_at  bigint NOT NULL
);

-- ─── NOTIFICATIONS (references posts, tools, clubs, conversations) ───────────
CREATE TABLE IF NOT EXISTS notifications (
  id              text PRIMARY KEY,
  user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id        text REFERENCES users(id) ON DELETE SET NULL,
  type            text NOT NULL,
  post_id         text REFERENCES posts(id) ON DELETE CASCADE,
  tool_id         text REFERENCES tools(id) ON DELETE CASCADE,
  club_id         text REFERENCES clubs(id) ON DELETE CASCADE,
  conversation_id text REFERENCES conversations(id) ON DELETE CASCADE,
  payload_json    text NOT NULL DEFAULT '{}',
  is_read         integer NOT NULL DEFAULT 0,
  created_at      bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- ─── DEVICES (APNs / FCM tokens for push notifications) ──────────────────────
CREATE TABLE IF NOT EXISTS devices (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  apns_token    text NOT NULL UNIQUE,
  platform      text NOT NULL CHECK (platform IN ('ios','android')),
  created_at    bigint NOT NULL,
  last_seen_at  bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);

-- ─── JOBS ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS jobs (
  id           text PRIMARY KEY,
  publisher_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        text NOT NULL,
  company      text,
  location     text,
  mode         text,
  type         text,
  salary       text,
  experience   text,
  skills_json  text NOT NULL DEFAULT '[]',
  tags_json    text NOT NULL DEFAULT '[]',
  description  text NOT NULL DEFAULT '',
  is_hot       integer NOT NULL DEFAULT 0,
  hot_until    bigint,
  created_at   bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_publisher ON jobs(publisher_id, created_at DESC);

CREATE TABLE IF NOT EXISTS job_credits (
  user_id              text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hot_jobs_remaining   integer NOT NULL DEFAULT 0,
  hot_apps_remaining   integer NOT NULL DEFAULT 0,
  updated_at           bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS job_applications (
  job_id       text NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  applicant_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cover_note   text,
  status       text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','shortlisted','accepted','rejected')),
  is_hot       integer NOT NULL DEFAULT 0,
  applied_at   bigint NOT NULL,
  -- The rest of the apply form (migration 025). Publishers read these in the
  -- application detail view; all optional, older rows have none of them.
  phone           text,
  applicant_role  text,
  experience      text,
  expected_salary text,
  notice_period   text,
  why_interested  text,
  -- One application per person per job, forever: re-applying is not allowed
  -- (client 2026-08-11), and withdrawal is refused by the route.
  PRIMARY KEY (job_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS idx_job_apps_job       ON job_applications(job_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_apps_applicant ON job_applications(applicant_id, applied_at DESC);

-- ─── COMPANIES ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS companies (
  id          text PRIMARY KEY,
  owner_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        citext NOT NULL UNIQUE,
  industry    text,
  size        text,
  website     text,
  country     text,
  city        text,
  address     text,
  contact_email text,
  description text NOT NULL DEFAULT '',
  tagline     text,
  avatar_url  text,
  banner_url  text,
  verified    integer NOT NULL DEFAULT 0,
  created_at  bigint NOT NULL
);

-- ─── ADS ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ad_campaigns (
  id            text PRIMARY KEY,
  owner_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          text NOT NULL,
  sub_type      text,
  content_id    text,
  amount        integer NOT NULL DEFAULT 0,
  duration_days integer NOT NULL DEFAULT 0,
  goal          text,
  website_url   text,
  billing_json  text NOT NULL DEFAULT '{}',
  status        text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','completed','draft')),
  created_at    bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_owner ON ad_campaigns(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ad_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campaign_id text NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  content_id  text,
  kind        text NOT NULL CHECK(kind IN ('impression','click')),
  action      text,
  ts          bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON ad_events(campaign_id, ts);

-- ─── SUPPORT ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS support_tickets (
  id         text PRIMARY KEY,
  user_id    text REFERENCES users(id) ON DELETE SET NULL,
  type       text NOT NULL,
  subject    text NOT NULL,
  message    text NOT NULL,
  status     text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','in_progress')),
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS support_callbacks (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    text REFERENCES users(id) ON DELETE SET NULL,
  name       text NOT NULL,
  phone      text NOT NULL,
  note       text,
  created_at bigint NOT NULL
);

-- ─── INNOVATION IDEAS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS innovation_ideas (
  id         text PRIMARY KEY,
  author_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  tags_json  text NOT NULL DEFAULT '[]',
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS innovation_saves (
  idea_id  text NOT NULL REFERENCES innovation_ideas(id) ON DELETE CASCADE,
  user_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at bigint NOT NULL,
  PRIMARY KEY (idea_id, user_id)
);

-- ─── PROFILE VIEWS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profile_views (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  viewer_id text REFERENCES users(id) ON DELETE SET NULL,
  viewed_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ts        bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profile_views_viewed ON profile_views(viewed_id, ts DESC);

-- ─── PAYOUTS / BANKING ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payouts (
  id              text PRIMARY KEY,
  user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount          integer NOT NULL,
  status          text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','completed','failed')),
  requested_at    bigint NOT NULL,
  completed_at    bigint,
  bank_name       text,
  account_last4   text
);

CREATE TABLE IF NOT EXISTS banking_details (
  user_id        text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  holder_name    text NOT NULL,
  account_last4  text NOT NULL,
  account_number text NOT NULL,
  ifsc           text NOT NULL,
  bank_name      text NOT NULL,
  pan            text,
  upi_id         text,
  verified       integer NOT NULL DEFAULT 0,
  verified_at    bigint,
  updated_at     bigint NOT NULL
);

-- ─── ORDERS + PAYMENT EVENTS (migration 010) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS orders (
  id                text PRIMARY KEY,
  user_id           text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind              text NOT NULL,                 -- premium | job_credits | ads | service
  ref_json          text NOT NULL DEFAULT '{}',    -- kind-specific params
  amount_inr        integer NOT NULL,
  currency          text NOT NULL DEFAULT 'INR',
  provider          text NOT NULL,                 -- razorpay | dev
  provider_order_id text,
  status            text NOT NULL DEFAULT 'created'
                      CHECK(status IN ('created','paid','failed','refunded')),
  created_at        bigint NOT NULL,
  paid_at           bigint
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_provider ON orders(provider_order_id);

CREATE TABLE IF NOT EXISTS payment_events (
  id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id          text REFERENCES orders(id) ON DELETE SET NULL,
  provider_event_id text,
  kind              text,
  payload_json      text NOT NULL DEFAULT '{}',
  created_at        bigint NOT NULL
);
-- Idempotency: a given provider event is processed at most once.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_eventid
  ON payment_events(provider_event_id) WHERE provider_event_id IS NOT NULL;

-- ─── FUND LISTINGS (migration 012) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fund_listings (
  id                    text PRIMARY KEY,
  publisher_id          text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_name          text NOT NULL,
  tagline               text,
  description           text NOT NULL DEFAULT '',
  funding_type          text NOT NULL,
  funding_stage         text,
  funding_amount        text NOT NULL DEFAULT '',
  business_stage        text NOT NULL DEFAULT 'MVP',
  industry              text,
  revenue               text,
  ebitda                text,
  valuation             text,
  number_of_directors   text,
  team_size             text,
  founded_year          text,
  website               text,
  pitch_deck            text,
  address               text,
  contact_email         text,
  contact_phone         text,
  tags_json             text NOT NULL DEFAULT '[]',
  views                 integer NOT NULL DEFAULT 0,
  interested_users_json text NOT NULL DEFAULT '[]',
  status                text NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at            bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fund_listings_publisher ON fund_listings(publisher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fund_listings_created ON fund_listings(created_at DESC);

-- ─── SERVICE BOOKINGS (migration 013) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS service_bookings (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_id  text NOT NULL,
  form_json   text NOT NULL DEFAULT '{}',
  amount_inr  integer NOT NULL DEFAULT 0,
  order_id    text REFERENCES orders(id) ON DELETE SET NULL,
  status      text NOT NULL DEFAULT 'pending'
                CHECK(status IN ('pending','paid','completed','cancelled')),
  created_at  bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_service_bookings_user ON service_bookings(user_id, created_at DESC);

-- ─── DENORMALIZED POST COUNTS — TRIGGERS (migration 004) ─────────────────────
-- Each engagement table bumps the matching posts.*_count on INSERT and
-- decrements it (floored at 0) on DELETE. GREATEST(0, …) replaces SQLite MAX(0,…).

CREATE OR REPLACE FUNCTION fn_post_likes_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;
-- Created only if absent. A DROP + CREATE on every boot would open a window in
-- which concurrently-inserted rows are not counted (that is how the counters
-- drifted to 0 in the first place); this is a no-op once installed.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_likes_count' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_post_likes_count AFTER INSERT OR DELETE ON post_likes FOR EACH ROW EXECUTE FUNCTION fn_post_likes_count();
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION fn_post_reposts_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE posts SET reposts_count = reposts_count + 1 WHERE id = NEW.post_id;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE posts SET reposts_count = GREATEST(0, reposts_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;
-- Created only if absent. A DROP + CREATE on every boot would open a window in
-- which concurrently-inserted rows are not counted (that is how the counters
-- drifted to 0 in the first place); this is a no-op once installed.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_reposts_count' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_post_reposts_count AFTER INSERT OR DELETE ON post_reposts FOR EACH ROW EXECUTE FUNCTION fn_post_reposts_count();
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION fn_replies_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE posts SET replies_count = replies_count + 1 WHERE id = NEW.post_id;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE posts SET replies_count = GREATEST(0, replies_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;
-- Created only if absent. A DROP + CREATE on every boot would open a window in
-- which concurrently-inserted rows are not counted (that is how the counters
-- drifted to 0 in the first place); this is a no-op once installed.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_replies_count' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_replies_count AFTER INSERT OR DELETE ON replies FOR EACH ROW EXECUTE FUNCTION fn_replies_count();
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION fn_post_shares_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE posts SET shares_count = shares_count + 1 WHERE id = NEW.post_id;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE posts SET shares_count = GREATEST(0, shares_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;
-- Created only if absent. A DROP + CREATE on every boot would open a window in
-- which concurrently-inserted rows are not counted (that is how the counters
-- drifted to 0 in the first place); this is a no-op once installed.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_shares_count' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_post_shares_count AFTER INSERT OR DELETE ON post_shares FOR EACH ROW EXECUTE FUNCTION fn_post_shares_count();
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION fn_tool_views_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE tools SET views_count = views_count + 1 WHERE id = NEW.tool_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE tools SET views_count = GREATEST(0, views_count - 1) WHERE id = OLD.tool_id;
  END IF;
  RETURN NULL;
END;
$$;

DO $trg$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_tool_views_count' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_tool_views_count AFTER INSERT OR DELETE ON tool_views FOR EACH ROW EXECUTE FUNCTION fn_tool_views_count();
  END IF;
END $trg$;

CREATE OR REPLACE FUNCTION fn_post_impressions_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    UPDATE posts SET impressions_count = impressions_count + 1 WHERE id = NEW.post_id;
  ELSIF (TG_OP = 'DELETE') THEN
    UPDATE posts SET impressions_count = GREATEST(0, impressions_count - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;
-- Created only if absent. A DROP + CREATE on every boot would open a window in
-- which concurrently-inserted rows are not counted (that is how the counters
-- drifted to 0 in the first place); this is a no-op once installed.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_impressions_count' AND NOT tgisinternal) THEN
    CREATE TRIGGER trg_post_impressions_count AFTER INSERT OR DELETE ON post_impressions FOR EACH ROW EXECUTE FUNCTION fn_post_impressions_count();
  END IF;
END
$do$;

-- ─── AUTH THROTTLE (brute-force lockout, security audit 2026-08-24) ──────
-- Lives in the BASELINE rather than only in its migration. `initDb()` executes
-- this file unconditionally on every boot, whereas the migration runner skips
-- anything with `version <= MAX(schema_version)` — a deployment where that gate
-- swallowed the migration left `assertNotLocked` (which precedes everything else
-- in the login handler) hitting a missing table, and every sign-in returned 500.
-- Declaring the table here makes its existence independent of the version
-- bookkeeping. See `lib/authThrottle.ts`, which additionally fails open.
CREATE TABLE IF NOT EXISTS auth_throttle (
  key          text PRIMARY KEY,
  attempts     integer NOT NULL DEFAULT 0,
  window_start bigint  NOT NULL,
  locked_until bigint,
  updated_at   bigint  NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_throttle_updated ON auth_throttle(updated_at);

-- ─── POST POLLS (migration 033) ─────────────────────────────────────
-- Options live as a JSON array of strings on the post; votes are a separate
-- table so one account can only vote once — enforced by the composite primary
-- key, not by application code — and a tally is always recomputable.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS poll_json text;
CREATE TABLE IF NOT EXISTS post_poll_votes (
  post_id      text    NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id      text    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_index integer NOT NULL,
  created_at   bigint  NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_poll_votes_post ON post_poll_votes(post_id);

-- ─── L.TOPICS + PSEUDONYMOUS OPINIONS (migrations 044, 045) ──────────────────
-- Two tables with deliberately opposite privacy models.
--
-- `topics.creator_id` IS public — L.Topics are attributed to their creator and
-- listed on that creator's profile.
--
-- `opinions.author_id` is NEVER public. It exists so the author can find their
-- own opinions ("My Opinions"), delete them, and be rate-limited. The only
-- serializer for an opinion is `publicOpinion()` in lib/serializers.ts and it
-- omits the author entirely.
--
-- What IS published on an opinion is the author's Opinion ID
-- (`users.opinion_handle`, migration 045) — a stable pseudonym, so opinions by the
-- same account are linkable to each other but not to a name. That only holds
-- while nothing pairs an Opinion ID with its account: it lives in `selfUser()`
-- and must never reach `publicUser()` or any profile/search response. A leak is
-- retroactive — it attributes every opinion the account has already written,
-- and there is no migration back from that.
-- See docs in 044_topics_opinions.ts and 045_user_opinion_handle.ts.

-- Mirrored from migration 045 so a fresh database has the column even if the
-- version gate is bypassed. `seed.ts` resets `schema_version` to 1, and the
-- auth_throttle incident documented above is what happens when a column exists
-- only in a migration. Order matters: function, column, unique index, then the
-- DEFAULT — the index must precede any backfill or the collision probe in
-- gen_opinion_handle() degrades to a sequential scan per row.
CREATE OR REPLACE FUNCTION gen_opinion_handle() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  alphabet constant text := '0123456789abcdefghijklmnopqrstuvwxyz';
  candidate text;
  i int;
BEGIN
  LOOP
    candidate := 'opinion';
    FOR i IN 1..6 LOOP
      candidate := candidate || substr(alphabet, 1 + floor(random() * 36)::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE opinion_handle = candidate);
  END LOOP;
  RETURN candidate;
END;
$$;
ALTER TABLE users ADD COLUMN IF NOT EXISTS opinion_handle text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_opinion_handle ON users(opinion_handle);
ALTER TABLE users ALTER COLUMN opinion_handle SET DEFAULT gen_opinion_handle();
CREATE TABLE IF NOT EXISTS topics (
  id             text PRIMARY KEY,
  creator_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          text NOT NULL,
  description    text NOT NULL DEFAULT '',
  category       text,
  opinions_count integer NOT NULL DEFAULT 0,
  created_at     bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_topics_creator ON topics(creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_topics_created ON topics(created_at DESC);

CREATE TABLE IF NOT EXISTS opinions (
  id             text PRIMARY KEY,
  topic_id       text NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  author_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- PRIVATE
  body           text NOT NULL,
  agree_count    integer NOT NULL DEFAULT 0,
  disagree_count integer NOT NULL DEFAULT 0,
  created_at     bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_opinions_topic ON opinions(topic_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_opinions_author ON opinions(author_id, created_at DESC);

CREATE TABLE IF NOT EXISTS opinion_votes (
  opinion_id text     NOT NULL REFERENCES opinions(id) ON DELETE CASCADE,
  user_id    text     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value      smallint NOT NULL CHECK (value IN (-1, 1)),
  voted_at   bigint   NOT NULL,
  PRIMARY KEY (opinion_id, user_id)
);

-- Denormalized counters, same convention as the posts.*_count triggers above.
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

-- Also handles UPDATE, unlike the post counters: flipping agree→disagree
-- updates the existing (opinion_id, user_id) row rather than replacing it.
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
      UPDATE opinions SET agree_count = agree_count + 1, disagree_count = GREATEST(0, disagree_count - 1) WHERE id = NEW.opinion_id;
    ELSE
      UPDATE opinions SET disagree_count = disagree_count + 1, agree_count = GREATEST(0, agree_count - 1) WHERE id = NEW.opinion_id;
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

-- ─── SCHEMA VERSION SEED ─────────────────────────────────────────────────────
-- Mark the DB as already at the latest version (1 baseline + migrations 2..16)
-- so the app's migration runner sees nothing to apply. applied_at is 0 because
-- a real timestamp is irrelevant for a fresh install.
INSERT INTO schema_version (version, applied_at) VALUES
  (1,0),(2,0),(3,0),(4,0),(5,0),(6,0),(7,0),(8,0),
  (9,0),(10,0),(11,0),(12,0),(13,0),(14,0),(15,0),(16,0)
ON CONFLICT DO NOTHING;

-- ─── ROW LEVEL SECURITY (Supabase hardening) ─────────────────────────────────
-- Supabase auto-exposes the `public` schema through PostgREST, and the anon key
-- is public/embeddable. Enabling RLS with NO policies makes the auto-API expose
-- NOTHING to the anon/authenticated roles (default-deny). This backend connects
-- as the `postgres` role — which has BYPASSRLS on Supabase — so it is unaffected;
-- authorization stays enforced in the application layer, exactly as before.
-- Idempotent (re-enabling is a no-op) and covers every current + future table in
-- `public`. If you ever want to serve a table via PostgREST directly, add an
-- explicit policy for it.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
