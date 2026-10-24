import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 062 — the admin portal's own tables, section 2.1 of
 * "Lokips Admin: backend and launch".
 *
 * Everything here is prefixed `admin_` and shares nothing with the product's
 * `users` / `sessions`. That separation is the point: an admin signs in with a
 * password *and* a TOTP code (or a passkey), holds an opaque 12-hour cookie
 * rather than a 60-day JWT, and is not a Lokips account. The only link between
 * the two worlds is `admin_users.lokips_user_id`, which exists so a test push
 * can be sent to the member's own phone.
 *
 * Three departures from the spec's DDL, all of them to match this codebase
 * rather than fight it (the spec's own instruction):
 *
 * - **`text` ids, not `uuid`.** Every id in this repo is `makeId()`'s
 *   `prefix_base36_hex`, and `admin_users.lokips_user_id` has to reference
 *   `users(id)`, which is `text`. A `uuid` column could not be joined to it.
 * - **`bigint` epoch ms, not `timestamptz`.** Every timestamp in this schema is
 *   `bigint` (`created_at bigint NOT NULL`). Mixing conventions in one database
 *   is how you get an off-by-5.5-hours bug in an IST report — the same reason
 *   migration 060 gives. The API serialises these to ISO strings at the edge,
 *   which is what the frontend contract asks for (`at`, `lastActiveAt` are
 *   strings in `types.ts`).
 * - **`text` hex for hashes and keys, not `bytea`.** `db.ts` is a facade over
 *   positional parameters; `bytea` round-trips as `Buffer` and needs its own
 *   binding care at all ~429 call sites' worth of convention. SHA-256 as 64 hex
 *   chars has exactly the same security property and compares with `=`.
 *
 * `citext` for email, as the spec says and as `users.email` already does, so
 * `Bapu@…` and `bapu@…` cannot become two members.
 */
export const m062: Migration = {
  version: 62,
  name: 'admin_portal',
  async up(db: Db): Promise<void> {
    await db.exec(`
      -- A row appears when an invite is FINISHED, never when it is sent, so an
      -- unaccepted invite can't be mistaken for a member. A removed member
      -- keeps their row (activity history references it) and removed_at is
      -- the only thing that decides whether they can sign in; a fresh invite
      -- clears it.
      CREATE TABLE IF NOT EXISTS admin_users (
        id              text PRIMARY KEY,
        email           citext NOT NULL UNIQUE,
        name            text NOT NULL,
        password_hash   text NOT NULL,
        totp_secret_enc text NOT NULL,
        totp_last_step  bigint,
        lokips_user_id  text REFERENCES users(id) ON DELETE SET NULL,
        created_at      bigint NOT NULL,
        last_active_at  bigint NOT NULL,
        removed_at      bigint
      );

      CREATE TABLE IF NOT EXISTS admin_passkeys (
        id            text PRIMARY KEY,
        admin_user_id text NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
        credential_id text NOT NULL UNIQUE,
        public_key    text NOT NULL,
        sign_count    bigint NOT NULL DEFAULT 0,
        transports    text[],
        name          text NOT NULL,
        created_at    bigint NOT NULL,
        last_used_at  bigint
      );
      CREATE INDEX IF NOT EXISTS idx_admin_passkeys_user ON admin_passkeys(admin_user_id);

      -- The raw cookie value is never stored, only its SHA-256. A dump of this
      -- table therefore does not let anyone sign in.
      CREATE TABLE IF NOT EXISTS admin_sessions (
        id             text PRIMARY KEY,
        admin_user_id  text NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
        token_hash     text NOT NULL UNIQUE,
        device         text NOT NULL,
        location       text NOT NULL,
        created_at     bigint NOT NULL,
        last_active_at bigint NOT NULL,
        expires_at     bigint NOT NULL,
        revoked_at     bigint
      );
      CREATE INDEX IF NOT EXISTS idx_admin_sessions_user ON admin_sessions(admin_user_id, revoked_at);

      -- The gap between password and code. Short-lived and single-use, with its
      -- own attempt counter so five wrong codes kill this challenge even if the
      -- per-email lockout window has room left.
      CREATE TABLE IF NOT EXISTS admin_login_challenges (
        id            text PRIMARY KEY,
        admin_user_id text NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
        expires_at    bigint NOT NULL,
        attempts      integer NOT NULL DEFAULT 0,
        used_at       bigint
      );

      -- Invites and password resets. Keyed by the token hash, so the raw token
      -- exists only in the email. pending_* holds what /start collected, so a
      -- half-finished invite creates no admin_users row.
      CREATE TABLE IF NOT EXISTS admin_tokens (
        token_hash            text PRIMARY KEY,
        kind                  text NOT NULL CHECK (kind IN ('invite','reset')),
        email                 citext NOT NULL,
        created_by            text REFERENCES admin_users(id) ON DELETE SET NULL,
        pending_name          text,
        pending_password_hash text,
        pending_totp_enc      text,
        attempts              integer NOT NULL DEFAULT 0,
        expires_at            bigint NOT NULL,
        used_at               bigint
      );
      -- "A new invite to the same email replaces the old one" needs this.
      CREATE INDEX IF NOT EXISTS idx_admin_tokens_email_kind ON admin_tokens(email, kind);

      -- Passkey sign-in has no user yet (discoverable credentials mean no email
      -- is typed), so it cannot borrow admin_login_challenges.
      CREATE TABLE IF NOT EXISTS admin_webauthn_challenges (
        id            text PRIMARY KEY,
        challenge     text NOT NULL,
        kind          text NOT NULL CHECK (kind IN ('login','register')),
        admin_user_id text REFERENCES admin_users(id) ON DELETE CASCADE,
        expires_at    bigint NOT NULL,
        used_at       bigint
      );

      -- Lockout. One row per failure, counted over a window, so there is no
      -- counter to reset or keep in sync. key is 'email:<email>' or
      -- 'ip:<sha256>' — the IP is hashed because this table is not where a log
      -- of who signed in from where should accumulate.
      CREATE TABLE IF NOT EXISTS admin_auth_failures (
        key text   NOT NULL,
        at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_admin_auth_failures ON admin_auth_failures(key, at);

      -- Section 9: every write endpoint appends exactly one row. actor_name
      -- and actor_email are denormalised on purpose — the history has to stay
      -- readable after a member is removed, and it must not silently change if
      -- someone is re-invited under a new name.
      --
      -- The type CHECK is the spec's exact five. Note what is NOT here:
      -- sign-ins, sign-in failures, passkey changes and session sign-outs.
      -- Section 9 sends those to admin_security_log instead, and keeps them
      -- out of the UI — an activity feed that announces "Bapu signed in" on
      -- every page load buries the three entries that matter.
      --
      -- Rows are kept for 2 years (section 9); the prune job reads created-at
      -- order from idx_admin_activity_at.
      CREATE TABLE IF NOT EXISTS admin_activity (
        id            text PRIMARY KEY,
        at            bigint NOT NULL,
        admin_user_id text REFERENCES admin_users(id) ON DELETE SET NULL,
        actor_name    text NOT NULL,
        actor_email   text NOT NULL,
        type          text NOT NULL
                        CHECK (type IN ('template','campaign','automation','rules','team')),
        action        text NOT NULL,
        target        text NOT NULL DEFAULT '',
        -- before/after for an edit, so "edited template" can be reviewed
        -- without keeping a second copy of every template version.
        details       jsonb NOT NULL DEFAULT '{}'
      );

      -- Security events, section 9: "a separate admin_security_log table that
      -- the UI doesn't show". Kept apart from admin_activity for two reasons —
      -- it is high-volume (every sign-in and every failure) and it is the one
      -- table whose rows must survive a member being removed, so there is no
      -- foreign key to admin_users at all, only the email as written at the
      -- time. No IP: see describeLocation() in src/admin/session.ts.
      CREATE TABLE IF NOT EXISTS admin_security_log (
        id      text PRIMARY KEY,
        at      bigint NOT NULL,
        email   text NOT NULL,
        event   text NOT NULL,
        device  text NOT NULL DEFAULT '',
        detail  text NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_admin_security_at ON admin_security_log(at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_security_email ON admin_security_log(email, at DESC);
      -- The activity feed is a reverse-chronological cursor page, optionally
      -- filtered by actor or type.
      CREATE INDEX IF NOT EXISTS idx_admin_activity_at    ON admin_activity(at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_activity_actor ON admin_activity(admin_user_id, at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_activity_type  ON admin_activity(type, at DESC);

      -- "Numbers last updated at" in the portal header. One row, one job: the
      -- metrics refresh stamps it, so the UI can say how stale it is instead of
      -- implying everything is live.
      CREATE TABLE IF NOT EXISTS admin_meta (
        key        text PRIMARY KEY,
        value      text NOT NULL,
        updated_at bigint NOT NULL
      );
    `);
  },
};
