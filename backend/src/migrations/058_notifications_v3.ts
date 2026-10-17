import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 058 - the Notifications v3 engine's tables.
 *
 * (Written as 057 on feat/event-tracking-v3; moved up one with
 * 056_analytics_events_v3, which had to leave 055 to main's 055_drops.)
 *
 * Product spec: "Lokips - Notifications v3", section 4. The spec says to
 * migrate the existing `notifications` table to the new shape rather than add
 * a second one, which is what this does: the v3 columns are added alongside
 * the ones the app already reads, so the in-app list keeps working through the
 * rollout and `NOTIF_V3` can be turned off without a second migration.
 *
 * Deliberate departures from the spec's DDL, for the same reason as 056:
 *
 * - **`text` ids, not `uuid`.** Every id here is text (`makeId()`), and the
 *   existing `notifications.id` already is. A uuid column could not reference
 *   `users.id`.
 * - **`bigint` epoch ms, not `timestamptz`**, matching `created_at` on this
 *   very table. The daily counter is the one place a date matters, and it
 *   keeps a real `date` column precisely because the IST calendar day is a
 *   different question from an instant.
 * - **`actor_id` stays.** The spec calls it `actor_user_id`; renaming it would
 *   break every existing read for no behavioural gain. It carries exactly the
 *   spec's meaning, including NULL for Opinions and system rows.
 */
export const m058: Migration = {
  version: 58,
  name: 'notifications_v3',
  async up(db: Db): Promise<void> {
    // ── notifications: v3 columns ────────────────────────────────────────────
    // `category` is nullable with no default on purpose. A row written by the
    // v2 path has no category, and a backfilled guess would be worse than an
    // honest null: the reports would then show invented categories as fact.
    await db.exec(`
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS category          text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS object_type       text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS object_id         text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS group_key         text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS group_count       integer NOT NULL DEFAULT 1;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS variant           text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title             text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS body              text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS deep_link         text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_status       text NOT NULL DEFAULT 'pending';
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS suppressed_reason text;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_sent_at      bigint;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at           bigint;
      ALTER TABLE notifications ADD COLUMN IF NOT EXISTS opened_at         bigint;
    `);

    // Grouping (section 2.5) reads the newest row for a (user, group_key)
    // inside the window on every exempt push, so it needs its own index.
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_notif_user_created
        ON notifications (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_notif_user_group
        ON notifications (user_id, group_key, created_at DESC);
    `);

    // ── The daily counter (section 5.2) ──────────────────────────────────────
    // `ist_date` is a real date, not a timestamp: the cap resets at 00:00 IST,
    // and storing an instant would make every read re-derive the boundary and
    // eventually get it wrong somewhere.
    await db.exec(`
      CREATE TABLE IF NOT EXISTS notification_daily_counters (
        user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ist_date     date NOT NULL,
        capped_total integer NOT NULL DEFAULT 0,
        nudges       integer NOT NULL DEFAULT 0,
        reengage     integer NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, ist_date)
      );
    `);

    // ── Cooldowns (section 2.6) ──────────────────────────────────────────────
    // `cooldown_key` is the type, or `type:object` where the cooldown is per
    // object (drop_event_activity is per event, not per user).
    await db.exec(`
      CREATE TABLE IF NOT EXISTS notification_last_sent (
        user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cooldown_key text NOT NULL,
        last_sent_at bigint NOT NULL,
        PRIMARY KEY (user_id, cooldown_key)
      );
    `);

    // ── Nudge log (section 2.6): each step at most once, ever ────────────────
    await db.exec(`
      CREATE TABLE IF NOT EXISTS nudge_log (
        user_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        nudge_key text NOT NULL,
        sent_at   bigint NOT NULL,
        PRIMARY KEY (user_id, nudge_key)
      );
    `);

    // ── Preferences (section 2.8) ────────────────────────────────────────────
    // All default true: a user who has never opened Settings gets the full
    // experience, and the caps - not the defaults - are what keep it humane.
    // Security (`tx_password_changed`) has no toggle by design, so there is no
    // column for it to read.
    await db.exec(`
      CREATE TABLE IF NOT EXISTS notification_prefs (
        user_id    text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        messages   boolean NOT NULL DEFAULT true,
        followers  boolean NOT NULL DEFAULT true,
        likes      boolean NOT NULL DEFAULT true,
        replies    boolean NOT NULL DEFAULT true,
        reposts    boolean NOT NULL DEFAULT true,
        mentions   boolean NOT NULL DEFAULT true,
        drops      boolean NOT NULL DEFAULT true,
        opinions   boolean NOT NULL DEFAULT true,
        activity   boolean NOT NULL DEFAULT true,
        reminders  boolean NOT NULL DEFAULT true,
        account    boolean NOT NULL DEFAULT true,
        updated_at bigint NOT NULL
      );
    `);
  },
};
