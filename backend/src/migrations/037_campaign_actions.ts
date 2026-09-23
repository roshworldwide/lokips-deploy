import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 037 — the reply half of campaign notifications.
 *
 * Campaigns now ship action buttons (`Campaign.actions` in `lib/campaigns.ts`),
 * and one of them always means "stop showing me this". `dismissed_at` on the
 * existing ledger row is that answer: the cooldown gate skips any campaign
 * whose row carries one, so a dismissal outlives every cooldown without a
 * second table and without touching `users.campaign_push` (which is the
 * all-campaigns opt-out, far blunter than "not this one").
 *
 * Every other action is a tap, and taps are already an event log's job —
 * `analytics_events` (migration 035) records them as `campaign_action`, so a
 * multi-choice action set is a poll whose answers land in analytics with no
 * schema of its own.
 */
export const m037: Migration = {
  version: 37,
  name: 'campaign_actions',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE campaign_sends ADD COLUMN IF NOT EXISTS dismissed_at bigint;
    `);
  },
};
