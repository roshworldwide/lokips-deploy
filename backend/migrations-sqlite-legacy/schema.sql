-- Lokips backend schema. All statements are idempotent.
-- Foreign keys are enforced at runtime via PRAGMA foreign_keys=ON in db.ts.

CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

-- ─── USERS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                      TEXT PRIMARY KEY,
  name                    TEXT NOT NULL,
  username                TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email                   TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash           TEXT NOT NULL,
  bio                     TEXT NOT NULL DEFAULT '',
  avatar_url              TEXT,
  banner_url              TEXT,
  type                    TEXT NOT NULL DEFAULT 'individual' CHECK(type IN ('individual','company','club')),
  is_verified             INTEGER NOT NULL DEFAULT 0,
  verified_at             INTEGER,
  is_onboarded            INTEGER NOT NULL DEFAULT 0,
  allow_messages          INTEGER NOT NULL DEFAULT 1,
  email_verified          INTEGER NOT NULL DEFAULT 0,
  email_verified_at       INTEGER,
  phone                   TEXT,
  phone_verified          INTEGER NOT NULL DEFAULT 0,
  joined_date             TEXT NOT NULL,
  created_at              INTEGER NOT NULL,
  updated_at              INTEGER NOT NULL,
  -- profile fields
  tagline                 TEXT,
  industry                TEXT,
  company_size            TEXT,
  country                 TEXT,
  city                    TEXT,
  description             TEXT,
  current_role            TEXT,
  professional_company    TEXT,
  company_link            TEXT,
  website                 TEXT,
  location                TEXT,
  open_to_work            INTEGER NOT NULL DEFAULT 0,
  is_hiring               INTEGER NOT NULL DEFAULT 0,
  -- subscription
  subscription_tier       TEXT NOT NULL DEFAULT 'free' CHECK(subscription_tier IN ('free','portfolio','bureaucrat')),
  subscription_started_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email    ON users(email);

CREATE TABLE IF NOT EXISTS user_interests (
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interest TEXT NOT NULL,
  PRIMARY KEY (user_id, interest)
);

-- ─── EMAIL / PASSWORD VERIFICATION ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_verifications (
  email      TEXT PRIMARY KEY COLLATE NOCASE,
  code       TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);

-- ─── FOLLOWS ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_followed ON follows(followed_id);

-- ─── POSTS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS posts (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content          TEXT NOT NULL DEFAULT '',
  media_json       TEXT NOT NULL DEFAULT '[]',
  media_type       TEXT,
  hashtags_json    TEXT NOT NULL DEFAULT '[]',
  club_id          TEXT REFERENCES clubs(id) ON DELETE SET NULL,
  thread_id        TEXT,
  parent_id        TEXT,
  is_thread_head   INTEGER NOT NULL DEFAULT 1,
  reply_permission TEXT NOT NULL DEFAULT 'everyone' CHECK(reply_permission IN ('everyone','following','mentioned','verified')),
  created_at       INTEGER NOT NULL,
  deleted_at       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user    ON posts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_club    ON posts(club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_thread  ON posts(thread_id);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_likes_user ON post_likes(user_id);

CREATE TABLE IF NOT EXISTS post_saves (
  post_id  TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_saves_user ON post_saves(user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS post_reposts (
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_post_reposts_user ON post_reposts(user_id);

CREATE TABLE IF NOT EXISTS post_shares (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  channel    TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS post_impressions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  ts         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_post_impressions_post ON post_impressions(post_id, ts);

-- ─── REPLIES ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS replies (
  id                   TEXT PRIMARY KEY,
  post_id              TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  parent_reply_id      TEXT REFERENCES replies(id) ON DELETE CASCADE,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content              TEXT NOT NULL,
  mentioned_users_json TEXT NOT NULL DEFAULT '[]',
  is_hidden            INTEGER NOT NULL DEFAULT 0,
  hidden_by            TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at           INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_replies_post   ON replies(post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_replies_parent ON replies(parent_reply_id);

CREATE TABLE IF NOT EXISTS reply_likes (
  reply_id   TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

CREATE TABLE IF NOT EXISTS reply_reposts (
  reply_id   TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

CREATE TABLE IF NOT EXISTS reply_saves (
  reply_id   TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at   INTEGER NOT NULL,
  PRIMARY KEY (reply_id, user_id)
);

-- ─── CONVERSATIONS / MESSAGES ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS conversations (
  id              TEXT PRIMARY KEY,
  created_at      INTEGER NOT NULL,
  last_message_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unread_count    INTEGER NOT NULL DEFAULT 0,
  joined_at       INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cp_user ON conversation_participants(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body            TEXT NOT NULL DEFAULT '',
  media_url       TEXT,
  document_json   TEXT,
  reply_to        TEXT REFERENCES messages(id) ON DELETE SET NULL,
  created_at      INTEGER NOT NULL,
  read_at         INTEGER
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

-- ─── NOTIFICATIONS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
  type            TEXT NOT NULL,
  post_id         TEXT REFERENCES posts(id) ON DELETE CASCADE,
  tool_id         TEXT REFERENCES tools(id) ON DELETE CASCADE,
  club_id         TEXT REFERENCES clubs(id) ON DELETE CASCADE,
  conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
  payload_json    TEXT NOT NULL DEFAULT '{}',
  is_read         INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- ─── DEVICES (APNs / FCM tokens for push notifications) ─────────────────────
CREATE TABLE IF NOT EXISTS devices (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  apns_token    TEXT NOT NULL UNIQUE,
  platform      TEXT NOT NULL CHECK (platform IN ('ios','android')),
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);

-- ─── CLUBS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clubs (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  slug              TEXT NOT NULL UNIQUE COLLATE NOCASE,
  description       TEXT NOT NULL DEFAULT '',
  category          TEXT,
  is_private        INTEGER NOT NULL DEFAULT 0,
  requires_approval INTEGER NOT NULL DEFAULT 0,
  owner_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  avatar_url        TEXT,
  banner_url        TEXT,
  activity_level    TEXT NOT NULL DEFAULT 'medium' CHECK(activity_level IN ('high','medium','low')),
  is_verified       INTEGER NOT NULL DEFAULT 0,
  created_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS club_members (
  club_id   TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role      TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin','owner')),
  status    TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','banned')),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_club_members_user ON club_members(user_id);

CREATE TABLE IF NOT EXISTS club_tags (
  club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (club_id, tag)
);

CREATE TABLE IF NOT EXISTS club_post_reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id    TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason     TEXT,
  created_at INTEGER NOT NULL
);

-- ─── TOOLS ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tools (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  slug         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  tagline      TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL DEFAULT '',
  category     TEXT,
  image_url    TEXT,
  website_url  TEXT,
  price_inr    INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tools_owner ON tools(owner_id);

CREATE TABLE IF NOT EXISTS tool_tags (
  tool_id TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (tool_id, tag)
);

CREATE TABLE IF NOT EXISTS tool_likes (
  tool_id    TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tool_id, user_id)
);

CREATE TABLE IF NOT EXISTS tool_saves (
  tool_id  TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (tool_id, user_id)
);

CREATE TABLE IF NOT EXISTS tool_comments (
  id         TEXT PRIMARY KEY,
  tool_id    TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tool_reports (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  tool_id      TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  reporter_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason       TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tool_collaboration_requests (
  id            TEXT PRIMARY KEY,
  tool_id       TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
  requester_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message       TEXT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
  created_at    INTEGER NOT NULL,
  responded_at  INTEGER
);

-- ─── JOBS ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS jobs (
  id           TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  company      TEXT,
  location     TEXT,
  mode         TEXT,
  type         TEXT,
  salary       TEXT,
  experience   TEXT,
  skills_json  TEXT NOT NULL DEFAULT '[]',
  tags_json    TEXT NOT NULL DEFAULT '[]',
  description  TEXT NOT NULL DEFAULT '',
  is_hot       INTEGER NOT NULL DEFAULT 0,
  hot_until    INTEGER,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_publisher ON jobs(publisher_id, created_at DESC);

CREATE TABLE IF NOT EXISTS job_credits (
  user_id              TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hot_jobs_remaining   INTEGER NOT NULL DEFAULT 0,
  hot_apps_remaining   INTEGER NOT NULL DEFAULT 0,
  updated_at           INTEGER NOT NULL
);

-- ─── JOB APPLICATIONS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_applications (
  job_id       TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cover_note   TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','shortlisted','accepted','rejected')),
  is_hot       INTEGER NOT NULL DEFAULT 0,
  applied_at   INTEGER NOT NULL,
  PRIMARY KEY (job_id, applicant_id)
);
CREATE INDEX IF NOT EXISTS idx_job_apps_job       ON job_applications(job_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_apps_applicant ON job_applications(applicant_id, applied_at DESC);

-- ─── COMPANIES ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS companies (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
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
  verified    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

-- ─── ADS ─────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ad_campaigns (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,
  sub_type      TEXT,
  content_id    TEXT,
  amount        INTEGER NOT NULL DEFAULT 0,
  duration_days INTEGER NOT NULL DEFAULT 0,
  goal          TEXT,
  website_url   TEXT,
  billing_json  TEXT NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','completed','draft')),
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_owner ON ad_campaigns(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ad_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  content_id  TEXT,
  kind        TEXT NOT NULL CHECK(kind IN ('impression','click')),
  action      TEXT,
  ts          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ad_events_campaign ON ad_events(campaign_id, ts);

-- ─── SUPPORT ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS support_tickets (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  type       TEXT NOT NULL,
  subject    TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','in_progress')),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS support_callbacks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  note       TEXT,
  created_at INTEGER NOT NULL
);

-- ─── INNOVATION IDEAS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS innovation_ideas (
  id         TEXT PRIMARY KEY,
  author_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  tags_json  TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS innovation_saves (
  idea_id  TEXT NOT NULL REFERENCES innovation_ideas(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (idea_id, user_id)
);

-- ─── PROFILE VIEWS ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profile_views (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  viewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  viewed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ts        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profile_views_viewed ON profile_views(viewed_id, ts DESC);

-- ─── PAYOUTS / BANKING ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payouts (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount          INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','completed','failed')),
  requested_at    INTEGER NOT NULL,
  completed_at    INTEGER,
  bank_name       TEXT,
  account_last4   TEXT
);

CREATE TABLE IF NOT EXISTS banking_details (
  user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  holder_name    TEXT NOT NULL,
  account_last4  TEXT NOT NULL,
  account_number TEXT NOT NULL,
  ifsc           TEXT NOT NULL,
  bank_name      TEXT NOT NULL,
  pan            TEXT,
  upi_id         TEXT,
  verified       INTEGER NOT NULL DEFAULT 0,
  verified_at    INTEGER,
  updated_at     INTEGER NOT NULL
);
