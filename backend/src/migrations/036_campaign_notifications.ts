import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 036 — delivery ledger for the automated campaign notifications in
 * `lib/campaigns.ts`.
 *
 * One row per (user, campaign): `sent_at` is the last send, `send_count` the
 * running total. That single row answers both questions the engine asks — has
 * this user already had this campaign (once-ever campaigns), and was it
 * recently enough to still be inside its cooldown — without a growing history
 * table nobody reads. The partial-free `(user_id, sent_at DESC)` index answers
 * the third: when did this user last get ANY campaign, which is the global
 * frequency cap.
 *
 * Campaign ids are defined in code, not in a table: they are copy, shipped
 * with a release, and a `campaigns` table would need a migration or an admin
 * UI to change a single word of it. The ledger keeps whatever id it was told.
 *
 * `users.campaign_push` is the opt-out. Default 1 — these are the product's
 * own onboarding nudges, and existing users have never been asked — with
 * `PATCH /users/me { campaignNotifications: false }` to turn them off. It
 * gates ONLY campaigns; likes, follows and messages are unaffected.
 */
export const m036: Migration = {
  version: 36,
  name: 'campaign_notifications',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS campaign_sends (
        user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        campaign_id text NOT NULL,
        sent_at     bigint NOT NULL,
        send_count  integer NOT NULL DEFAULT 1,
        PRIMARY KEY (user_id, campaign_id)
      );

      -- Global frequency cap: "when did this user last get any campaign".
      CREATE INDEX IF NOT EXISTS idx_campaign_sends_user_time
        ON campaign_sends(user_id, sent_at DESC);

      ALTER TABLE users ADD COLUMN IF NOT EXISTS campaign_push integer NOT NULL DEFAULT 1;
    `);
  },
};
