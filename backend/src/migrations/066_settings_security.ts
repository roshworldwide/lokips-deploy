import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 066 — Settings v2 and account security (iOS builds 51+).
 *
 * user_settings        account-scoped settings the new Settings screen reads
 *                      and writes through /me/settings. Keys that already
 *                      have a column (is_private, who_can_message,
 *                      allow_messages, search_visible, notification_prefs)
 *                      stay in their column; everything else lives in
 *                      `values_json`. `time_zone` is the phone's IANA zone.
 * sessions.reauth_at   "Confirm it's you" proof for that session; sensitive
 *                      endpoints accept it for a short window.
 * sessions.reauth_password_at  password accepted, two-step code still owed.
 * user_two_step        TOTP (secret encrypted at rest) + hashed backup codes.
 * login_challenges     the half-finished login when two-step is on.
 * passkeys / webauthn_challenges / users.webauthn_user_id   WebAuthn.
 * email_changes        a pending new address and its emailed code (hashed).
 * data_exports         "Download your data" requests and their archive.
 * muted_words          muted words v2 (server-side, with scope and expiry).
 * user_lists           close_friends, drops_hidden and restricted lists.
 * user_jobs            background work the app polls (remove post locations).
 * account_strikes      warnings / removed content / limits and their appeals.
 * problem_reports      "Report a problem", with its LKP-##### reference.
 */
export const m066: Migration = {
  version: 66,
  name: 'settings_security',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS user_settings (
        user_id     text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        values_json text NOT NULL DEFAULT '{}',
        time_zone   text,
        updated_at  bigint NOT NULL
      );

      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS reauth_at bigint;
      ALTER TABLE sessions ADD COLUMN IF NOT EXISTS reauth_password_at bigint;

      CREATE TABLE IF NOT EXISTS user_two_step (
        user_id             text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        secret_enc          text,
        enabled_at          bigint,
        pending_secret_enc  text,
        pending_created_at  bigint,
        backup_codes_json   text NOT NULL DEFAULT '[]',
        last_used_step      bigint
      );

      CREATE TABLE IF NOT EXISTS login_challenges (
        id         text PRIMARY KEY,
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        attempts   integer NOT NULL DEFAULT 0,
        created_at bigint NOT NULL,
        expires_at bigint NOT NULL,
        used_at    bigint
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS webauthn_user_id text;
      CREATE TABLE IF NOT EXISTS passkeys (
        id            text PRIMARY KEY,
        user_id       text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        credential_id text NOT NULL UNIQUE,
        public_key    text NOT NULL,
        counter       bigint NOT NULL DEFAULT 0,
        name          text,
        created_at    bigint NOT NULL,
        last_used_at  bigint
      );
      CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id);
      CREATE TABLE IF NOT EXISTS webauthn_challenges (
        challenge  text PRIMARY KEY,
        user_id    text REFERENCES users(id) ON DELETE CASCADE,
        kind       text NOT NULL CHECK (kind IN ('register','login')),
        created_at bigint NOT NULL,
        expires_at bigint NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_changes (
        user_id    text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        new_email  citext NOT NULL,
        code_hash  text NOT NULL,
        attempts   integer NOT NULL DEFAULT 0,
        expires_at bigint NOT NULL,
        created_at bigint NOT NULL
      );

      CREATE TABLE IF NOT EXISTS data_exports (
        id           text PRIMARY KEY,
        user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status       text NOT NULL CHECK (status IN ('preparing','ready','failed','expired')),
        storage_ref  text,
        requested_at bigint NOT NULL,
        ready_at     bigint,
        expires_at   bigint
      );
      CREATE INDEX IF NOT EXISTS idx_data_exports_user ON data_exports(user_id, requested_at);

      CREATE TABLE IF NOT EXISTS muted_words (
        id         text PRIMARY KEY,
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        text       text NOT NULL,
        scope_json text NOT NULL DEFAULT '["posts"]',
        expires_at bigint,
        created_at bigint NOT NULL,
        UNIQUE (user_id, text)
      );

      CREATE TABLE IF NOT EXISTS user_lists (
        user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        list       text NOT NULL CHECK (list IN ('close_friends','drops_hidden','restricted')),
        member_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at bigint NOT NULL,
        PRIMARY KEY (user_id, list, member_id),
        CHECK (user_id <> member_id)
      );
      CREATE INDEX IF NOT EXISTS idx_user_lists_member ON user_lists(member_id, list);

      CREATE TABLE IF NOT EXISTS user_jobs (
        id          text PRIMARY KEY,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind        text NOT NULL,
        status      text NOT NULL CHECK (status IN ('running','done','failed')),
        count       integer,
        created_at  bigint NOT NULL,
        finished_at bigint
      );

      CREATE TABLE IF NOT EXISTS account_strikes (
        id              text PRIMARY KEY,
        user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind            text NOT NULL DEFAULT 'warning' CHECK (kind IN ('warning','removed_content','feature_limit')),
        rule            text NOT NULL,
        content_preview text,
        created_at      bigint NOT NULL,
        expires_at      bigint,
        appeal_state    text NOT NULL DEFAULT 'available' CHECK (appeal_state IN ('available','pending','closed')),
        appeal_until    bigint,
        appeal_text     text,
        appeal_result   text,
        appealed_at     bigint
      );
      CREATE INDEX IF NOT EXISTS idx_account_strikes_user ON account_strikes(user_id, created_at);

      CREATE TABLE IF NOT EXISTS problem_reports (
        id             text PRIMARY KEY,
        reference      text NOT NULL UNIQUE,
        user_id        text REFERENCES users(id) ON DELETE SET NULL,
        category       text NOT NULL,
        description    text NOT NULL,
        screenshot_url text,
        app_version    text,
        platform       text,
        os_version     text,
        device         text,
        created_at     bigint NOT NULL
      );
    `);
  },
};
