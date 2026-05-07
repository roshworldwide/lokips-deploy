-- ============================================================================
-- Lokips — Supabase Postgres schema
-- ============================================================================
-- Translated from backend/src/schema.sql (SQLite). Locked-in design choices:
--   - TEXT primary keys (existing usr_*/pst_*/etc. format from makeId())
--   - BIGINT epoch-ms timestamps (matches frontend wire format)
--   - BOOLEAN for SQLite INTEGER 0/1 flags
--   - JSONB for *_json columns (auto-parses on read)
--   - BIGSERIAL for AUTOINCREMENT id columns
--   - CITEXT for case-insensitive columns
--   - public.users links to auth.users via auth_id UUID column
--   - RLS dereferences auth.uid() -> users.id via current_user_id() helper
--   - Postgres triggers replicate notification creation + credit deduction
--
-- USAGE: paste this entire file into Supabase Dashboard -> SQL Editor and run.
-- Idempotent where possible (CREATE TABLE IF NOT EXISTS, CREATE OR REPLACE).
-- ============================================================================

-- ─── EXTENSIONS ─────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─── ID GENERATION HELPER ───────────────────────────────────────────────────
-- Mirrors backend/src/lib/paginate.ts makeId('prefix') format.
CREATE OR REPLACE FUNCTION public.make_id(prefix TEXT) RETURNS TEXT
LANGUAGE SQL VOLATILE AS $$
  SELECT prefix || '_' || lower(encode(gen_random_bytes(12), 'hex'))
$$;

-- ============================================================================
-- TABLES (dependency-ordered)
-- ============================================================================

-- ─── USERS ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.users (
  id                      TEXT PRIMARY KEY,
  auth_id                 UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name                    TEXT NOT NULL,
  username                CITEXT NOT NULL UNIQUE,
  email                   CITEXT NOT NULL UNIQUE,
  bio                     TEXT NOT NULL DEFAULT '',
  avatar_url              TEXT,
  banner_url              TEXT,
  type                    TEXT NOT NULL DEFAULT 'individual' CHECK (type IN ('individual','company','club')),
  is_verified             BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at             BIGINT,
  is_onboarded            BOOLEAN NOT NULL DEFAULT FALSE,
  allow_messages          BOOLEAN NOT NULL DEFAULT TRUE,
  phone                   TEXT,
  phone_verified          BOOLEAN NOT NULL DEFAULT FALSE,
  joined_date             TEXT NOT NULL,
  created_at              BIGINT NOT NULL,
  updated_at              BIGINT NOT NULL,
  tagline                 TEXT,
  industry                TEXT,
  company_size            TEXT,
  country                 TEXT,
  city                    TEXT,
  description             TEXT,
  current_role_title      TEXT,  -- "current_role" is a reserved Postgres function, so we use a suffixed name
  professional_company    TEXT,
  company_link            TEXT,
  website                 TEXT,
  location                TEXT,
  open_to_work            BOOLEAN NOT NULL DEFAULT FALSE,
  is_hiring               BOOLEAN NOT NULL DEFAULT FALSE,
  subscription_tier       TEXT NOT NULL DEFAULT 'free' CHECK (subscription_tier IN ('free','portfolio','bureaucrat')),
  subscription_started_at BIGINT
);
CREATE INDEX IF NOT EXISTS idx_users_username ON public.users(username);
CREATE INDEX IF NOT EXISTS idx_users_email    ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_auth_id  ON public.users(auth_id);

-- ─── USER INTERESTS ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_interests (
  user_id  TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  interest TEXT NOT NULL,
  PRIMARY KEY (user_id, interest)
);

-- ─── CLUBS ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.clubs (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  slug              CITEXT NOT NULL UNIQUE,
  description       TEXT NOT NULL DEFAULT '',
  category          TEXT,
  is_private        BOOLEAN NOT NULL DEFAULT FALSE,
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  owner_id          TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  avatar_url        TEXT,
  banner_url        TEXT,
  activity_level    TEXT NOT NULL DEFAULT 'medium' CHECK (activity_level IN ('high','medium','low')),
  is_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.club_members (
  club_id   TEXT NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role      TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin','owner')),
  status    TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','banned')),
  joined_at BIGINT NOT NULL,
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_club_members_user ON public.club_members(user_id);

CREATE TABLE IF NOT EXISTS public.club_tags (
  club_id TEXT NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (club_id, tag)
);

-- ─── TOOLS ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tools (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  slug         CITEXT NOT NULL UNIQUE,
  tagline      TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL DEFAULT '',
  category     TEXT,
  image_url    TEXT,
  website_url  TEXT,
  price_inr    INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   BIGINT NOT NULL,
  updated_at   BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tools_owner ON public.tools(owner_id);

CREATE TABLE IF NOT EXISTS public.tool_tags (
  tool_id TEXT NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (tool_id, tag)
);

CREATE TABLE IF NOT EXISTS public.tool_likes (
  tool_id    TEXT NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (tool_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.tool_saves (
  tool_id  TEXT NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  saved_at BIGINT NOT NULL,
  PRIMARY KEY (tool_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.tool_comments (
  id         TEXT PRIMARY KEY,
  tool_id    TEXT NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.tool_reports (
  id          BIGSERIAL PRIMARY KEY,
  tool_id     TEXT NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason      TEXT NOT NULL,
  created_at  BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.tool_collaboration_requests (
  id           TEXT PRIMARY KEY,
  tool_id      TEXT NOT NULL REFERENCES public.tools(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  message      TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at   BIGINT NOT NULL,
  responded_at BIGINT
);

-- ─── JOBS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.jobs (
  id           TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  company      TEXT,
  location     TEXT,
  mode         TEXT,
  type         TEXT,
  salary       TEXT,
  experience   TEXT,
  skills_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
  description  TEXT NOT NULL DEFAULT '',
  is_hot       BOOLEAN NOT NULL DEFAULT FALSE,
  hot_until    BIGINT,
  created_at   BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_publisher ON public.jobs(publisher_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.job_credits (
  user_id            TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  hot_jobs_remaining INTEGER NOT NULL DEFAULT 0,
  hot_apps_remaining INTEGER NOT NULL DEFAULT 0,
  updated_at         BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.job_applications (
  job_id       TEXT NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  applicant_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  cover_note   TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','shortlisted','accepted','rejected')),
  is_hot       BOOLEAN NOT NULL DEFAULT FALSE,
  applied_at   BIGINT NOT NULL,
  PRIMARY KEY (job_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS idx_job_apps_job       ON public.job_applications(job_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_apps_applicant ON public.job_applications(applicant_id, applied_at DESC);

-- ─── COMPANIES ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.companies (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name        CITEXT NOT NULL UNIQUE,
  industry    TEXT,
  size        TEXT,
  website     TEXT,
  country     TEXT,
  city        TEXT,
  address     TEXT,
  description TEXT NOT NULL DEFAULT '',
  tagline     TEXT,
  avatar_url  TEXT,
  banner_url  TEXT,
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  BIGINT NOT NULL
);

-- ─── POSTS ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.posts (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content          TEXT NOT NULL DEFAULT '',
  media_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
  media_type       TEXT,
  hashtags_json    JSONB NOT NULL DEFAULT '[]'::jsonb,
  club_id          TEXT REFERENCES public.clubs(id) ON DELETE SET NULL,
  thread_id        TEXT,
  parent_id        TEXT,
  is_thread_head   BOOLEAN NOT NULL DEFAULT TRUE,
  reply_permission TEXT NOT NULL DEFAULT 'everyone' CHECK (reply_permission IN ('everyone','following','mentioned','verified')),
  created_at       BIGINT NOT NULL,
  deleted_at       BIGINT
);
CREATE INDEX IF NOT EXISTS idx_posts_created ON public.posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user    ON public.posts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_club    ON public.posts(club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_thread  ON public.posts(thread_id);

CREATE TABLE IF NOT EXISTS public.post_likes (
  post_id    TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_likes_user ON public.post_likes(user_id);

CREATE TABLE IF NOT EXISTS public.post_saves (
  post_id  TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  saved_at BIGINT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_saves_user ON public.post_saves(user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS public.post_reposts (
  post_id    TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_reposts_user ON public.post_reposts(user_id);

CREATE TABLE IF NOT EXISTS public.post_shares (
  id         BIGSERIAL PRIMARY KEY,
  post_id    TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id    TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  channel    TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.post_impressions (
  id      BIGSERIAL PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  ts      BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_impressions_post ON public.post_impressions(post_id, ts);

-- ─── REPLIES ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.replies (
  id                   TEXT PRIMARY KEY,
  post_id              TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  parent_reply_id      TEXT REFERENCES public.replies(id) ON DELETE CASCADE,
  user_id              TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content              TEXT NOT NULL,
  mentioned_users_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_hidden            BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_by            TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  created_at           BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_replies_post   ON public.replies(post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_replies_parent ON public.replies(parent_reply_id);

CREATE TABLE IF NOT EXISTS public.reply_likes (
  reply_id   TEXT NOT NULL REFERENCES public.replies(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.reply_reposts (
  reply_id   TEXT NOT NULL REFERENCES public.replies(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

-- ─── FOLLOWS ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.follows (
  follower_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  followed_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at  BIGINT NOT NULL,
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_followed ON public.follows(followed_id);

-- ─── CONVERSATIONS / MESSAGES ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.conversations (
  id              TEXT PRIMARY KEY,
  created_at      BIGINT NOT NULL,
  last_message_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.conversation_participants (
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  unread_count    INTEGER NOT NULL DEFAULT 0,
  joined_at       BIGINT NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cp_user ON public.conversation_participants(user_id);

CREATE TABLE IF NOT EXISTS public.messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id       TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  body            TEXT NOT NULL DEFAULT '',
  media_url       TEXT,
  document_json   JSONB,
  reply_to        TEXT REFERENCES public.messages(id) ON DELETE SET NULL,
  created_at      BIGINT NOT NULL,
  read_at         BIGINT
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON public.messages(conversation_id, created_at);

-- ─── NOTIFICATIONS ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  actor_id        TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  type            TEXT NOT NULL,
  post_id         TEXT REFERENCES public.posts(id) ON DELETE CASCADE,
  tool_id         TEXT REFERENCES public.tools(id) ON DELETE CASCADE,
  club_id         TEXT REFERENCES public.clubs(id) ON DELETE CASCADE,
  conversation_id TEXT REFERENCES public.conversations(id) ON DELETE CASCADE,
  payload_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);

-- ─── CLUB POST REPORTS ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.club_post_reports (
  id          BIGSERIAL PRIMARY KEY,
  club_id     TEXT NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  post_id     TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason      TEXT,
  created_at  BIGINT NOT NULL
);

-- ─── ADS ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  sub_type      TEXT,
  content_id    TEXT,
  amount        INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 0,
  goal          TEXT,
  website_url   TEXT,
  billing_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed','draft')),
  created_at    BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_owner ON public.ad_campaigns(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ad_events (
  id          BIGSERIAL PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES public.ad_campaigns(id) ON DELETE CASCADE,
  content_id  TEXT,
  kind        TEXT NOT NULL CHECK (kind IN ('impression','click')),
  action      TEXT,
  ts          BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON public.ad_events(campaign_id, ts);

-- ─── SUPPORT ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  type       TEXT NOT NULL,
  subject    TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','in_progress')),
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.support_callbacks (
  id         BIGSERIAL PRIMARY KEY,
  user_id    TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  note       TEXT,
  created_at BIGINT NOT NULL
);

-- ─── INNOVATION IDEAS ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.innovation_ideas (
  id         TEXT PRIMARY KEY,
  author_id  TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  tags_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.innovation_saves (
  idea_id  TEXT NOT NULL REFERENCES public.innovation_ideas(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  saved_at BIGINT NOT NULL,
  PRIMARY KEY (idea_id, user_id)
);

-- ─── PROFILE VIEWS ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profile_views (
  id        BIGSERIAL PRIMARY KEY,
  viewer_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  viewed_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  ts        BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profile_views_viewed ON public.profile_views(viewed_id, ts DESC);

-- ─── PAYOUTS / BANKING ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payouts (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount        INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','completed','failed')),
  requested_at  BIGINT NOT NULL,
  completed_at  BIGINT,
  bank_name     TEXT,
  account_last4 TEXT
);

CREATE TABLE IF NOT EXISTS public.banking_details (
  user_id        TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  holder_name    TEXT NOT NULL,
  account_last4  TEXT NOT NULL,
  account_number TEXT NOT NULL,
  ifsc           TEXT NOT NULL,
  bank_name      TEXT NOT NULL,
  pan            TEXT,
  upi_id         TEXT,
  verified       BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at    BIGINT,
  updated_at     BIGINT NOT NULL
);

-- ============================================================================
-- HELPER FUNCTIONS
-- ============================================================================

-- current_user_id() resolves the calling auth.uid() to the public.users.id (TEXT).
-- Used in nearly every RLS policy.
CREATE OR REPLACE FUNCTION public.current_user_id() RETURNS TEXT
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.users WHERE auth_id = auth.uid()
$$;

GRANT EXECUTE ON FUNCTION public.current_user_id() TO authenticated, anon;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- ─── on_auth_user_created ───────────────────────────────────────────────────
-- Creates a public.users row whenever a Supabase auth.users row is inserted.
-- Reads name/username/type from raw_user_meta_data set during signUp.
-- Wraps the insert in EXCEPTION-handling: any error logs a WARNING (visible in
-- Postgres logs) but does NOT abort the signUp. The frontend / seeder is
-- responsible for detecting a missing public.users row and creating it.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $func$
DECLARE
  meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_username TEXT := COALESCE(meta->>'username', split_part(NEW.email, '@', 1));
  v_name TEXT := COALESCE(meta->>'name', v_username);
  v_type TEXT := COALESCE(meta->>'type', 'individual');
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  BEGIN
    INSERT INTO public.users (
      id, auth_id, name, username, email, type,
      joined_date, created_at, updated_at
    ) VALUES (
      public.make_id('usr'), NEW.id, v_name, v_username, NEW.email, v_type,
      to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'), now_ms, now_ms
    )
    ON CONFLICT (auth_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_auth_user: SQLSTATE=% MSG=% (username=% email=%)',
                  SQLSTATE, SQLERRM, v_username, NEW.email;
  END;
  RETURN NEW;
END;
$func$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ─── on_post_created — default thread_id/is_thread_head ─────────────────────
CREATE OR REPLACE FUNCTION public.handle_post_created()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.thread_id IS NULL THEN
    NEW.thread_id := NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_post_created ON public.posts;
CREATE TRIGGER on_post_created
  BEFORE INSERT ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.handle_post_created();

-- ─── on_post_like_created — notify the post owner ───────────────────────────
CREATE OR REPLACE FUNCTION public.handle_post_like_created()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  post_owner TEXT;
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  SELECT user_id INTO post_owner FROM public.posts WHERE id = NEW.post_id;
  IF post_owner IS NOT NULL AND post_owner <> NEW.user_id THEN
    INSERT INTO public.notifications (id, user_id, actor_id, type, post_id, created_at)
    VALUES (public.make_id('ntf'), post_owner, NEW.user_id, 'post_like', NEW.post_id, now_ms);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_post_like_created ON public.post_likes;
CREATE TRIGGER on_post_like_created
  AFTER INSERT ON public.post_likes
  FOR EACH ROW EXECUTE FUNCTION public.handle_post_like_created();

-- ─── on_follow_created — notify the followed user ──────────────────────────
CREATE OR REPLACE FUNCTION public.handle_follow_created()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  INSERT INTO public.notifications (id, user_id, actor_id, type, created_at)
  VALUES (public.make_id('ntf'), NEW.followed_id, NEW.follower_id, 'follow', now_ms);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_follow_created ON public.follows;
CREATE TRIGGER on_follow_created
  AFTER INSERT ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.handle_follow_created();

-- ─── on_reply_created — notify post author or parent reply author ───────────
CREATE OR REPLACE FUNCTION public.handle_reply_created()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  recipient TEXT;
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  IF NEW.parent_reply_id IS NOT NULL THEN
    SELECT user_id INTO recipient FROM public.replies WHERE id = NEW.parent_reply_id;
  ELSE
    SELECT user_id INTO recipient FROM public.posts WHERE id = NEW.post_id;
  END IF;
  IF recipient IS NOT NULL AND recipient <> NEW.user_id THEN
    INSERT INTO public.notifications (id, user_id, actor_id, type, post_id, created_at)
    VALUES (public.make_id('ntf'), recipient, NEW.user_id, 'reply', NEW.post_id, now_ms);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_reply_created ON public.replies;
CREATE TRIGGER on_reply_created
  AFTER INSERT ON public.replies
  FOR EACH ROW EXECUTE FUNCTION public.handle_reply_created();

-- ─── on_job_application_created — deduct hot_apps_remaining on hot apply ────
CREATE OR REPLACE FUNCTION public.handle_job_application_created()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  remaining INTEGER;
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  IF NEW.is_hot THEN
    INSERT INTO public.job_credits (user_id, hot_apps_remaining, hot_jobs_remaining, updated_at)
    VALUES (NEW.applicant_id, 0, 0, now_ms)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT hot_apps_remaining INTO remaining
    FROM public.job_credits WHERE user_id = NEW.applicant_id FOR UPDATE;

    IF remaining IS NULL OR remaining < 1 THEN
      RAISE EXCEPTION 'no hot application credits remaining'
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.job_credits
       SET hot_apps_remaining = hot_apps_remaining - 1, updated_at = now_ms
     WHERE user_id = NEW.applicant_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_job_application_created ON public.job_applications;
CREATE TRIGGER on_job_application_created
  BEFORE INSERT ON public.job_applications
  FOR EACH ROW EXECUTE FUNCTION public.handle_job_application_created();

-- ============================================================================
-- RPC: get_or_create_conversation(target_user_id)
-- ============================================================================
-- Atomic find-or-create. Replaces backend POST /conversations multi-step logic.
CREATE OR REPLACE FUNCTION public.get_or_create_conversation(target_user_id TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me TEXT := public.current_user_id();
  existing_id TEXT;
  new_id TEXT;
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF me = target_user_id THEN
    RAISE EXCEPTION 'cannot start conversation with self' USING ERRCODE = '22023';
  END IF;

  SELECT cp1.conversation_id INTO existing_id
  FROM public.conversation_participants cp1
  JOIN public.conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id
  WHERE cp1.user_id = me AND cp2.user_id = target_user_id
  LIMIT 1;

  IF existing_id IS NOT NULL THEN
    RETURN existing_id;
  END IF;

  new_id := public.make_id('cnv');
  INSERT INTO public.conversations (id, created_at, last_message_at)
  VALUES (new_id, now_ms, now_ms);
  INSERT INTO public.conversation_participants (conversation_id, user_id, joined_at)
  VALUES (new_id, me, now_ms), (new_id, target_user_id, now_ms);
  RETURN new_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_conversation(TEXT) TO authenticated;

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================

-- Idempotency guard: drop any existing policies in public so re-running this
-- file doesn't fail with "policy ... already exists" (CREATE POLICY has no
-- IF NOT EXISTS variant in PostgreSQL).
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- Enable RLS on every public table
ALTER TABLE public.users                      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_interests             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs                      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_members               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_tags                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_post_reports          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tools                      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_tags                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_likes                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_saves                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_comments              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_reports               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_collaboration_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs                       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_credits                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_applications           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts                      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_likes                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_saves                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reposts               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_shares                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_impressions           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.replies                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reply_likes                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reply_reposts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_events                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_callbacks          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.innovation_ideas           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.innovation_saves           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_views              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banking_details            ENABLE ROW LEVEL SECURITY;

-- ─── USERS ──────────────────────────────────────────────────────────────────
-- Public read; users can only update/delete their own row. INSERT primarily
-- happens via the on_auth_user_created trigger (SECURITY DEFINER), but the
-- users_insert_own policy is a fallback: if the trigger silently fails
-- (RAISE WARNING), the frontend's signup() handler can insert the row directly.
-- The WITH CHECK ensures users can only ever insert with their own auth_id.
CREATE POLICY users_select_all ON public.users FOR SELECT USING (true);
CREATE POLICY users_insert_own ON public.users FOR INSERT WITH CHECK (auth_id = auth.uid());
CREATE POLICY users_update_own ON public.users FOR UPDATE USING (auth_id = auth.uid()) WITH CHECK (auth_id = auth.uid());
CREATE POLICY users_delete_own ON public.users FOR DELETE USING (auth_id = auth.uid());

-- ─── USER_INTERESTS ─────────────────────────────────────────────────────────
CREATE POLICY user_interests_select_all ON public.user_interests FOR SELECT USING (true);
CREATE POLICY user_interests_write_own  ON public.user_interests FOR ALL
  USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);

-- ─── POSTS ──────────────────────────────────────────────────────────────────
CREATE POLICY posts_select_visible ON public.posts FOR SELECT
  USING (deleted_at IS NULL);
CREATE POLICY posts_insert_own     ON public.posts FOR INSERT
  WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY posts_update_own     ON public.posts FOR UPDATE
  USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY posts_delete_own     ON public.posts FOR DELETE
  USING (public.current_user_id() = user_id);

-- ─── POST junction tables ───────────────────────────────────────────────────
CREATE POLICY post_likes_select   ON public.post_likes FOR SELECT USING (true);
CREATE POLICY post_likes_insert   ON public.post_likes FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY post_likes_delete   ON public.post_likes FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY post_saves_select   ON public.post_saves FOR SELECT USING (public.current_user_id() = user_id);
CREATE POLICY post_saves_insert   ON public.post_saves FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY post_saves_delete   ON public.post_saves FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY post_reposts_select ON public.post_reposts FOR SELECT USING (true);
CREATE POLICY post_reposts_insert ON public.post_reposts FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY post_reposts_delete ON public.post_reposts FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY post_shares_insert      ON public.post_shares FOR INSERT WITH CHECK (user_id IS NULL OR public.current_user_id() = user_id);
CREATE POLICY post_impressions_insert ON public.post_impressions FOR INSERT WITH CHECK (user_id IS NULL OR public.current_user_id() = user_id);
CREATE POLICY post_shares_select      ON public.post_shares FOR SELECT USING (true);
CREATE POLICY post_impressions_select ON public.post_impressions FOR SELECT USING (true);

-- ─── REPLIES ────────────────────────────────────────────────────────────────
CREATE POLICY replies_select        ON public.replies FOR SELECT USING (NOT is_hidden OR public.current_user_id() = user_id);
CREATE POLICY replies_insert_own    ON public.replies FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY replies_update_own    ON public.replies FOR UPDATE USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY replies_delete_own    ON public.replies FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY reply_likes_select   ON public.reply_likes FOR SELECT USING (true);
CREATE POLICY reply_likes_insert   ON public.reply_likes FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY reply_likes_delete   ON public.reply_likes FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY reply_reposts_select ON public.reply_reposts FOR SELECT USING (true);
CREATE POLICY reply_reposts_insert ON public.reply_reposts FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY reply_reposts_delete ON public.reply_reposts FOR DELETE USING (public.current_user_id() = user_id);

-- ─── FOLLOWS ────────────────────────────────────────────────────────────────
CREATE POLICY follows_select_all ON public.follows FOR SELECT USING (true);
CREATE POLICY follows_insert_own ON public.follows FOR INSERT WITH CHECK (public.current_user_id() = follower_id);
CREATE POLICY follows_delete_own ON public.follows FOR DELETE USING (public.current_user_id() = follower_id);

-- ─── CLUBS ──────────────────────────────────────────────────────────────────
CREATE POLICY clubs_select_visible ON public.clubs FOR SELECT
  USING (
    NOT is_private OR
    public.current_user_id() = owner_id OR
    EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = clubs.id AND cm.user_id = public.current_user_id() AND cm.status = 'active')
  );
CREATE POLICY clubs_insert_own ON public.clubs FOR INSERT WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY clubs_update_own ON public.clubs FOR UPDATE USING (public.current_user_id() = owner_id) WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY clubs_delete_own ON public.clubs FOR DELETE USING (public.current_user_id() = owner_id);

CREATE POLICY club_members_select ON public.club_members FOR SELECT USING (true);
CREATE POLICY club_members_insert ON public.club_members FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY club_members_update ON public.club_members FOR UPDATE
  USING (
    public.current_user_id() = user_id OR
    EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.owner_id = public.current_user_id())
  );
CREATE POLICY club_members_delete ON public.club_members FOR DELETE
  USING (
    public.current_user_id() = user_id OR
    EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_members.club_id AND c.owner_id = public.current_user_id())
  );

CREATE POLICY club_tags_select ON public.club_tags FOR SELECT USING (true);
CREATE POLICY club_tags_write  ON public.club_tags FOR ALL
  USING (EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_tags.club_id AND c.owner_id = public.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_tags.club_id AND c.owner_id = public.current_user_id()));

CREATE POLICY club_post_reports_insert ON public.club_post_reports FOR INSERT WITH CHECK (public.current_user_id() = reporter_id);
CREATE POLICY club_post_reports_select ON public.club_post_reports FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = club_post_reports.club_id AND c.owner_id = public.current_user_id()));

-- ─── TOOLS ──────────────────────────────────────────────────────────────────
CREATE POLICY tools_select_visible ON public.tools FOR SELECT USING (is_published OR public.current_user_id() = owner_id);
CREATE POLICY tools_insert_own     ON public.tools FOR INSERT WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY tools_update_own     ON public.tools FOR UPDATE USING (public.current_user_id() = owner_id) WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY tools_delete_own     ON public.tools FOR DELETE USING (public.current_user_id() = owner_id);

CREATE POLICY tool_tags_select  ON public.tool_tags FOR SELECT USING (true);
CREATE POLICY tool_tags_write   ON public.tool_tags FOR ALL
  USING (EXISTS (SELECT 1 FROM public.tools t WHERE t.id = tool_tags.tool_id AND t.owner_id = public.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tools t WHERE t.id = tool_tags.tool_id AND t.owner_id = public.current_user_id()));

CREATE POLICY tool_likes_select ON public.tool_likes FOR SELECT USING (true);
CREATE POLICY tool_likes_insert ON public.tool_likes FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY tool_likes_delete ON public.tool_likes FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY tool_saves_select ON public.tool_saves FOR SELECT USING (public.current_user_id() = user_id);
CREATE POLICY tool_saves_insert ON public.tool_saves FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY tool_saves_delete ON public.tool_saves FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY tool_comments_select ON public.tool_comments FOR SELECT USING (true);
CREATE POLICY tool_comments_insert ON public.tool_comments FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY tool_comments_update ON public.tool_comments FOR UPDATE USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY tool_comments_delete ON public.tool_comments FOR DELETE USING (public.current_user_id() = user_id);

CREATE POLICY tool_reports_insert ON public.tool_reports FOR INSERT WITH CHECK (public.current_user_id() = reporter_id);
CREATE POLICY tool_reports_select ON public.tool_reports FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.tools t WHERE t.id = tool_reports.tool_id AND t.owner_id = public.current_user_id()));

CREATE POLICY tool_collab_select ON public.tool_collaboration_requests FOR SELECT
  USING (
    public.current_user_id() = requester_id OR
    EXISTS (SELECT 1 FROM public.tools t WHERE t.id = tool_collaboration_requests.tool_id AND t.owner_id = public.current_user_id())
  );
CREATE POLICY tool_collab_insert ON public.tool_collaboration_requests FOR INSERT WITH CHECK (public.current_user_id() = requester_id);
CREATE POLICY tool_collab_update ON public.tool_collaboration_requests FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.tools t WHERE t.id = tool_collaboration_requests.tool_id AND t.owner_id = public.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.tools t WHERE t.id = tool_collaboration_requests.tool_id AND t.owner_id = public.current_user_id()));

-- ─── JOBS ───────────────────────────────────────────────────────────────────
CREATE POLICY jobs_select_all  ON public.jobs FOR SELECT USING (true);
CREATE POLICY jobs_insert_own  ON public.jobs FOR INSERT WITH CHECK (public.current_user_id() = publisher_id);
CREATE POLICY jobs_update_own  ON public.jobs FOR UPDATE USING (public.current_user_id() = publisher_id) WITH CHECK (public.current_user_id() = publisher_id);
CREATE POLICY jobs_delete_own  ON public.jobs FOR DELETE USING (public.current_user_id() = publisher_id);

CREATE POLICY job_credits_rw   ON public.job_credits FOR ALL
  USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);

CREATE POLICY job_apps_select ON public.job_applications FOR SELECT
  USING (
    public.current_user_id() = applicant_id OR
    EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.publisher_id = public.current_user_id())
  );
CREATE POLICY job_apps_insert ON public.job_applications FOR INSERT WITH CHECK (public.current_user_id() = applicant_id);
CREATE POLICY job_apps_update ON public.job_applications FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.publisher_id = public.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = job_applications.job_id AND j.publisher_id = public.current_user_id()));
CREATE POLICY job_apps_delete ON public.job_applications FOR DELETE
  USING (public.current_user_id() = applicant_id);

-- ─── COMPANIES ──────────────────────────────────────────────────────────────
CREATE POLICY companies_select_all ON public.companies FOR SELECT USING (true);
CREATE POLICY companies_insert_own ON public.companies FOR INSERT WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY companies_update_own ON public.companies FOR UPDATE USING (public.current_user_id() = owner_id) WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY companies_delete_own ON public.companies FOR DELETE USING (public.current_user_id() = owner_id);

-- ─── CONVERSATIONS / MESSAGES ───────────────────────────────────────────────
CREATE POLICY conversations_select_participant ON public.conversations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = conversations.id AND cp.user_id = public.current_user_id()));
-- INSERT/UPDATE handled via get_or_create_conversation() RPC (SECURITY DEFINER).

CREATE POLICY cp_select_self     ON public.conversation_participants FOR SELECT
  USING (
    public.current_user_id() = user_id OR
    EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = conversation_participants.conversation_id AND cp.user_id = public.current_user_id())
  );
CREATE POLICY cp_update_own_unread ON public.conversation_participants FOR UPDATE
  USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);

CREATE POLICY messages_select_participant ON public.messages FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = messages.conversation_id AND cp.user_id = public.current_user_id()));
CREATE POLICY messages_insert_participant ON public.messages FOR INSERT
  WITH CHECK (
    public.current_user_id() = sender_id AND
    EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = messages.conversation_id AND cp.user_id = public.current_user_id())
  );
CREATE POLICY messages_update_sender ON public.messages FOR UPDATE
  USING (public.current_user_id() = sender_id) WITH CHECK (public.current_user_id() = sender_id);
CREATE POLICY messages_delete_sender ON public.messages FOR DELETE
  USING (public.current_user_id() = sender_id);

-- ─── NOTIFICATIONS ──────────────────────────────────────────────────────────
CREATE POLICY notifications_select_own ON public.notifications FOR SELECT USING (public.current_user_id() = user_id);
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY notifications_delete_own ON public.notifications FOR DELETE USING (public.current_user_id() = user_id);
-- INSERT happens only via SECURITY DEFINER triggers; no policy needed.

-- ─── ADS ────────────────────────────────────────────────────────────────────
CREATE POLICY ad_campaigns_select_own ON public.ad_campaigns FOR SELECT USING (public.current_user_id() = owner_id);
CREATE POLICY ad_campaigns_insert_own ON public.ad_campaigns FOR INSERT WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY ad_campaigns_update_own ON public.ad_campaigns FOR UPDATE USING (public.current_user_id() = owner_id) WITH CHECK (public.current_user_id() = owner_id);
CREATE POLICY ad_campaigns_delete_own ON public.ad_campaigns FOR DELETE USING (public.current_user_id() = owner_id);

CREATE POLICY ad_events_insert ON public.ad_events FOR INSERT WITH CHECK (true);
CREATE POLICY ad_events_select_own ON public.ad_events FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.ad_campaigns c WHERE c.id = ad_events.campaign_id AND c.owner_id = public.current_user_id()));

-- ─── SUPPORT ────────────────────────────────────────────────────────────────
CREATE POLICY support_tickets_select_own ON public.support_tickets FOR SELECT USING (public.current_user_id() = user_id);
CREATE POLICY support_tickets_insert     ON public.support_tickets FOR INSERT WITH CHECK (user_id IS NULL OR public.current_user_id() = user_id);

CREATE POLICY support_callbacks_insert ON public.support_callbacks FOR INSERT WITH CHECK (user_id IS NULL OR public.current_user_id() = user_id);
CREATE POLICY support_callbacks_select ON public.support_callbacks FOR SELECT USING (public.current_user_id() = user_id);

-- ─── INNOVATION ─────────────────────────────────────────────────────────────
CREATE POLICY innovation_ideas_select_all  ON public.innovation_ideas FOR SELECT USING (true);
CREATE POLICY innovation_ideas_insert_own  ON public.innovation_ideas FOR INSERT WITH CHECK (public.current_user_id() = author_id);
CREATE POLICY innovation_ideas_update_own  ON public.innovation_ideas FOR UPDATE USING (public.current_user_id() = author_id) WITH CHECK (public.current_user_id() = author_id);
CREATE POLICY innovation_ideas_delete_own  ON public.innovation_ideas FOR DELETE USING (public.current_user_id() = author_id);

CREATE POLICY innovation_saves_rw ON public.innovation_saves FOR ALL
  USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);

-- ─── PROFILE VIEWS ──────────────────────────────────────────────────────────
CREATE POLICY profile_views_insert ON public.profile_views FOR INSERT WITH CHECK (viewer_id IS NULL OR public.current_user_id() = viewer_id);
CREATE POLICY profile_views_select ON public.profile_views FOR SELECT USING (public.current_user_id() = viewed_id);

-- ─── PAYOUTS / BANKING ──────────────────────────────────────────────────────
CREATE POLICY payouts_select_own ON public.payouts FOR SELECT USING (public.current_user_id() = user_id);
CREATE POLICY payouts_insert_own ON public.payouts FOR INSERT WITH CHECK (public.current_user_id() = user_id);

CREATE POLICY banking_select_own ON public.banking_details FOR SELECT USING (public.current_user_id() = user_id);
CREATE POLICY banking_insert_own ON public.banking_details FOR INSERT WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY banking_update_own ON public.banking_details FOR UPDATE USING (public.current_user_id() = user_id) WITH CHECK (public.current_user_id() = user_id);
CREATE POLICY banking_delete_own ON public.banking_details FOR DELETE USING (public.current_user_id() = user_id);

-- ============================================================================
-- REALTIME PUBLICATION
-- ============================================================================
-- Add tables we need realtime updates for (used by useInbox / useNotificationBell).
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_participants;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- STORAGE
-- ============================================================================
-- Public bucket for avatars and banners. Files live under <user_id>/...
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Anyone can read avatar/banner files (bucket is public; this policy just makes it explicit).
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
CREATE POLICY "avatars_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

-- Authenticated users can upload to a folder named after their public.users.id.
DROP POLICY IF EXISTS "avatars_owner_insert" ON storage.objects;
CREATE POLICY "avatars_owner_insert" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars' AND
    (storage.foldername(name))[1] = public.current_user_id()
  );

DROP POLICY IF EXISTS "avatars_owner_update" ON storage.objects;
CREATE POLICY "avatars_owner_update" ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars' AND
    (storage.foldername(name))[1] = public.current_user_id()
  );

DROP POLICY IF EXISTS "avatars_owner_delete" ON storage.objects;
CREATE POLICY "avatars_owner_delete" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars' AND
    (storage.foldername(name))[1] = public.current_user_id()
  );

-- ============================================================================
-- PHASE 4 — Privacy, follow requests, phone uniqueness
-- ============================================================================
-- Idempotent — safe to re-run.

-- Privacy flag on users
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;

-- Follow-request status on follows
ALTER TABLE public.follows ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'accepted'
  CHECK (status IN ('pending','accepted'));
CREATE INDEX IF NOT EXISTS idx_follows_status_followed ON public.follows(followed_id, status);

-- Phone uniqueness only when verified (typo'd / abandoned phones don't lock the number out)
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_verified_unique
  ON public.users(phone) WHERE phone_verified = TRUE;

-- BEFORE-INSERT trigger on follows: set status based on target's is_private
CREATE OR REPLACE FUNCTION public.handle_follow_status()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $func$
DECLARE target_is_private BOOLEAN;
BEGIN
  SELECT is_private INTO target_is_private FROM public.users WHERE id = NEW.followed_id;
  IF target_is_private IS TRUE THEN
    NEW.status := 'pending';
  ELSE
    NEW.status := 'accepted';
  END IF;
  RETURN NEW;
END;
$func$;
DROP TRIGGER IF EXISTS on_follow_set_status ON public.follows;
CREATE TRIGGER on_follow_set_status BEFORE INSERT ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.handle_follow_status();

-- Replace the existing AFTER-INSERT follow notification trigger to dispatch
-- 'follow' for accepted, 'follow_request' for pending.
-- Skips the notification when transaction-local marker `lokips.skip_follow_notif`
-- is 'on' (set by accept_follow_request below to avoid double-notifying on the
-- auto-follow-back).
CREATE OR REPLACE FUNCTION public.handle_follow_created()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $func$
DECLARE
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
  skip TEXT := current_setting('lokips.skip_follow_notif', true);
BEGIN
  IF skip = 'on' THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.notifications (id, user_id, actor_id, type, created_at)
  VALUES (
    public.make_id('ntf'),
    NEW.followed_id,
    NEW.follower_id,
    CASE WHEN NEW.status = 'pending' THEN 'follow_request' ELSE 'follow' END,
    now_ms
  );
  RETURN NEW;
END;
$func$;

-- RPC: approve a pending follow request AND auto-follow-back atomically.
-- The session marker tells handle_follow_created() to skip its notification,
-- so the requester gets exactly one "follow_accepted" notification (from
-- handle_follow_accepted which fires on the status flip).
CREATE OR REPLACE FUNCTION public.accept_follow_request(p_requester_id TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $func$
DECLARE
  me TEXT := public.current_user_id();
  now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.follows
     SET status = 'accepted'
   WHERE follower_id = p_requester_id
     AND followed_id = me
     AND status = 'pending';

  PERFORM set_config('lokips.skip_follow_notif', 'on', true);
  INSERT INTO public.follows (follower_id, followed_id, created_at, status)
  VALUES (me, p_requester_id, now_ms, 'accepted')
  ON CONFLICT (follower_id, followed_id) DO UPDATE
    SET status = 'accepted';
  PERFORM set_config('lokips.skip_follow_notif', 'off', true);
END;
$func$;

GRANT EXECUTE ON FUNCTION public.accept_follow_request(TEXT) TO authenticated;

-- AFTER-UPDATE trigger: when status flips pending -> accepted, notify the original requester
CREATE OR REPLACE FUNCTION public.handle_follow_accepted()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $func$
DECLARE now_ms BIGINT := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    INSERT INTO public.notifications (id, user_id, actor_id, type, created_at)
    VALUES (public.make_id('ntf'), NEW.follower_id, NEW.followed_id, 'follow_accepted', now_ms);
  END IF;
  RETURN NEW;
END;
$func$;
DROP TRIGGER IF EXISTS on_follow_accepted ON public.follows;
CREATE TRIGGER on_follow_accepted AFTER UPDATE OF status ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.handle_follow_accepted();

-- RLS: target user can UPDATE incoming requests (accept), and either side can DELETE (decline / unfollow)
DROP POLICY IF EXISTS follows_target_update ON public.follows;
CREATE POLICY follows_target_update ON public.follows FOR UPDATE
  USING (public.current_user_id() = followed_id)
  WITH CHECK (public.current_user_id() = followed_id);

DROP POLICY IF EXISTS follows_delete_own ON public.follows;
CREATE POLICY follows_delete_own ON public.follows FOR DELETE
  USING (public.current_user_id() = follower_id OR public.current_user_id() = followed_id);

-- ============================================================================
-- DONE
-- ============================================================================
-- Verify by:
--   1. Running this script in the Supabase SQL editor (no errors expected).
--   2. Creating a user via Authentication -> Add user. Confirm a row appears in public.users.
--   3. As that user (via API or impersonation), inserting into posts and reading it back.
