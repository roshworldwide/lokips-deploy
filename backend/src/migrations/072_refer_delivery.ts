import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Migration 072 — Refer & User Fest actually running: Diwali on, gifts
 * delivered, and the same-phone rule the app already tells people about.
 *
 * **Diwali's window is the pack's** (C1): 3 November to 12 November 2026, IST.
 * 070 left the row inactive pending this decision, and 071 gave it gifts.
 *
 * **Every gift says how it's delivered** (C5, C9). Until now a claim sat at
 * `sending` forever while its delivery line promised otherwise:
 *   `plan`            the plan is on at once, for `plan_days`
 *   `developer_help`  the person is emailed a booking link, and the team told
 *   `code_email`      the team sends a code by hand (`dist/refer/cli.js`)
 *
 * **Stock is the pack's suggestion** (C5 "for Bapu to confirm"), on the rows
 * that cost real money. 071 left them unlimited. It's a total, not per day: the
 * pack's daily cap isn't built. Changing one is an UPDATE.
 *
 * **A gift plan needs an end.** No plan had one: `subscription_tier` stays until
 * it's cancelled. `gift_plan_ends_at` and `gift_plan_previous_tier` are only set
 * by a gift, and `expireGiftPlans` puts the tier back when the time is up.
 */
export const m072: Migration = {
  version: 72,
  name: 'refer_delivery',
  async up(db: Db): Promise<void> {
    await db
      .prepare(`UPDATE refer_campaigns SET active = 1, starts_at = ?, ends_at = ? WHERE id = 'diwali'`)
      .run(Date.parse('2026-11-03T00:00:00+05:30'), Date.parse('2026-11-12T23:59:59+05:30'));

    await addColumn(db, 'refer_gifts', 'delivery', "text NOT NULL DEFAULT 'code_email'");
    await addColumn(db, 'refer_gifts', 'plan', 'text');
    await addColumn(db, 'refer_gifts', 'plan_days', 'integer');
    await db
      .prepare(`UPDATE refer_gifts SET delivery = 'plan', plan = 'portfolio', plan_days = 30 WHERE id = 'gift_joining_portfolio'`)
      .run();
    await db
      .prepare(`UPDATE refer_gifts SET delivery = 'plan', plan = 'bureaucrat', plan_days = 30 WHERE id = 'gift_joining_bureaucrat'`)
      .run();
    await db
      .prepare(`UPDATE refer_gifts SET delivery = 'developer_help' WHERE id LIKE 'gift_%_devhelp%'`)
      .run();

    const stock: [string, number][] = [
      ['gift_joining_netflix', 50],
      ['gift_joining_prime', 75],
      ['gift_joining_grok', 50],
      ['gift_diwali_claude', 2],
      ['gift_diwali_supergrok', 2],
    ];
    const setStock = db.prepare('UPDATE refer_gifts SET stock = ? WHERE id = ?');
    for (const [id, total] of stock) await setStock.run(total, id);

    // `review`: held for a person to approve (C6 step 6). `device_hash`: the
    // phone that claimed, so a second account on it can't (C2).
    await addColumn(db, 'refer_claims', 'review', 'integer NOT NULL DEFAULT 0');
    await addColumn(db, 'refer_claims', 'device_hash', 'text');
    await addColumn(db, 'refer_claims', 'delivered_at', 'bigint');
    await addColumn(db, 'refer_claims', 'code_last4', 'text');

    await addColumn(db, 'users', 'gift_plan_ends_at', 'bigint');
    await addColumn(db, 'users', 'gift_plan_previous_tier', 'text');

    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_users_gift_plan_ends
        ON users (gift_plan_ends_at) WHERE gift_plan_ends_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_refer_claims_device
        ON refer_claims (campaign, device_hash) WHERE device_hash IS NOT NULL;

      -- C6 step 5: every draw, so the odds can be checked afterwards.
      CREATE TABLE IF NOT EXISTS refer_draws (
        id        text PRIMARY KEY,
        user_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        campaign  text NOT NULL,
        pool_json text NOT NULL,
        gift_id   text,
        drawn_at  bigint NOT NULL
      );

      -- The gift-is-ready push goes once per campaign per person (C10).
      CREATE TABLE IF NOT EXISTS refer_ready_sent (
        user_id  text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        campaign text NOT NULL,
        sent_at  bigint NOT NULL,
        PRIMARY KEY (user_id, campaign)
      );
    `);
  },
};
