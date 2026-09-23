import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 040 — infra for "Notification Copy Deck v2": a generic frequency
 * gate inside pushTo() (caps/cooldowns/quiet-hours, see lib/pushNotify.ts),
 * batched engagement pushes (likes/replies/reposts/follows), and A/B variant
 * tracking on campaign sends.
 *
 * - `push_log`: one row per push actually sent. Caps/cooldowns/hard-cap are
 *   computed by counting rows in a time window — no counters to keep in sync.
 * - `push_batches`: pending counts for engagement notifications collapsed into
 *   one push per (user, type, target) within a 10-minute window. `flushed_at`
 *   marks a window as sent; a new row starts the next window.
 * - `users.is_internal` / `users.push_muted` / `users.last_active_at`: the
 *   three "never send" gates + the dormancy signal the spec's day-N
 *   re-engagement campaigns need (see lib/campaigns.ts).
 * - `campaign_sends.variant` / `notification_id`: A/B copy variant per send,
 *   and the link back to the in-app row so open-rate can be computed later.
 */
export const m040: Migration = {
  version: 40,
  name: 'notification_copy_deck_v2',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS push_log (
        id          text PRIMARY KEY,
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type        text NOT NULL,
        category    text NOT NULL,
        created_at  bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_push_log_user_time ON push_log(user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_push_log_user_cat_time ON push_log(user_id, category, created_at);

      CREATE TABLE IF NOT EXISTS push_batches (
        id           text PRIMARY KEY,
        user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type         text NOT NULL,
        target_id    text NOT NULL,
        count        integer NOT NULL DEFAULT 1,
        window_start bigint NOT NULL,
        flushed_at   bigint,
        created_at   bigint NOT NULL
      );
      -- One open (unflushed) window per (user, type, target) — the upsert key
      -- for "add to the current batch or start a new one".
      CREATE UNIQUE INDEX IF NOT EXISTS idx_push_batches_open
        ON push_batches(user_id, type, target_id) WHERE flushed_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_push_batches_flush_scan
        ON push_batches(window_start) WHERE flushed_at IS NULL;

      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_internal integer NOT NULL DEFAULT 0;
      -- App-wide "mute all notifications" — distinct from user_mutes (muting
      -- another user) and club_members.muted_until (per-club).
      ALTER TABLE users ADD COLUMN IF NOT EXISTS push_muted integer NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at bigint;
      -- Stamped by premium.routes.ts's /cancel route; drives the day-14
      -- subscription_cancel_winback campaign in lib/campaigns.ts.
      ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_cancelled_at bigint;

      ALTER TABLE campaign_sends ADD COLUMN IF NOT EXISTS variant text;
      ALTER TABLE campaign_sends ADD COLUMN IF NOT EXISTS notification_id text;
    `);
  },
};
