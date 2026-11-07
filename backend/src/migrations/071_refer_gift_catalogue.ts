import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Migration 071 — the real Refer gift catalogue, from the pack.
 *
 * 070 seeded three placeholder gifts (Executive Room months) because the
 * pack's own list was not in the repo and its artwork is third-party. The pack
 * itself has both: `Lokips_Refer_Android.md` section A11 gives the names,
 * details and exact chances, and `gift-images/` holds the seven logos. This
 * replaces the placeholders with that list.
 *
 * **Weights are the chances, times 10.** The pack quotes percentages, and
 * `chanceLabel` in `lib/refer.ts` derives what a person reads from
 * `weight / sum(in-stock weights)` — so the numbers have to add up to the
 * denominator, not merely be in the right ratio:
 *
 *   joining  7 + 10 + 7 + 244 + 244 + 244 + 244 = 1000  → 0.7% 1.0% 0.7% 24.4%
 *   diwali   1 + 1 + 2998                       = 3000  → "1 in 3,000", 99.9%
 *
 * The Diwali pair is the reason `chanceLabel` has a "1 in N" branch at all:
 * 1/3000 is 0.033%, and `0.0%` reads as "never".
 *
 * **`mark` is `image` with a null `image_url`.** `GiftTile` (GiftBox.kt) falls
 * back to the blue "D" tile for exactly that case, so the gifts render today
 * and start showing their logos the moment the seven PNGs are on the media
 * CDN — an UPDATE of `image_url`, with no app release. Uploading them needs
 * each brand's permission first (the pack's own note), which is why this
 * migration does not invent URLs for them.
 *
 * **Delivery lines come from the pack too** (A12), and they differ per gift, so
 * they move out of the one hard-coded sentence in `lib/refer.ts` and onto the
 * row. `{email}` and `{date}` are filled in when the gift is actually given.
 *
 * Stock is left NULL (unlimited) for every row: the pack sets none. A 0.7%
 * Netflix month with no cap is a real cost, so capping the paid rows is a
 * business decision to make in `refer_gifts.stock` — an UPDATE, not a deploy.
 */
export const m071: Migration = {
  version: 71,
  name: 'refer_gift_catalogue',
  async up(db: Db): Promise<void> {
    await addColumn(db, 'refer_gifts', 'delivery_template', 'text');

    const CODE = "We'll email your code to {email} within 7 days.";
    const PLAN = 'Your {plan} plan is on until {date}.';
    const CONSULT = "We'll email you within 2 working days to book your session.";

    // id, campaign, name, detail, weight, sort, delivery template
    const gifts: [string, string, string, string | null, number, number, string][] = [
      ['gift_joining_netflix', 'joining', 'Netflix', '1 month', 7, 1, CODE],
      ['gift_joining_prime', 'joining', 'Amazon Prime', '1 month', 10, 2, CODE],
      ['gift_joining_grok', 'joining', 'Grok Basic', '1 month', 7, 3, CODE],
      ['gift_joining_devhelp_40', 'joining', 'Developer Help', '40% off for 1 month', 244, 4, CONSULT],
      ['gift_joining_devhelp_free', 'joining', 'Developer Help', '1 month, free', 244, 5, CONSULT],
      ['gift_joining_portfolio', 'joining', 'Portfolio', '1 month free', 244, 6, PLAN],
      ['gift_joining_bureaucrat', 'joining', 'Bureaucrat', '1 month free', 244, 7, PLAN],
      ['gift_diwali_claude', 'diwali', 'Claude Max', 'Free', 1, 1, CODE],
      ['gift_diwali_supergrok', 'diwali', 'SuperGrok', 'Free', 1, 2, CODE],
      ['gift_diwali_devhelp', 'diwali', 'Developer Help', '1 month, free', 2998, 3, CONSULT],
    ];

    const ins = db.prepare(
      `INSERT INTO refer_gifts
         (id, campaign, name, detail, mark, image_url, weight, stock, claimed_count, sort, active, delivery_template)
       VALUES (?, ?, ?, ?, 'image', NULL, ?, NULL, 0, ?, 1, ?)
       ON CONFLICT (id) DO UPDATE SET
         campaign          = EXCLUDED.campaign,
         name              = EXCLUDED.name,
         detail            = EXCLUDED.detail,
         mark              = EXCLUDED.mark,
         weight            = EXCLUDED.weight,
         sort              = EXCLUDED.sort,
         active            = 1,
         delivery_template = EXCLUDED.delivery_template`,
    );
    for (const [id, campaign, name, detail, weight, sort, template] of gifts) {
      await ins.run(id, campaign, name, detail, weight, sort, template);
    }

    /**
     * Retire 070's placeholders rather than delete them: a claim may already
     * point at one (`refer_claims.gift_id`), and that person's card must keep
     * naming the gift they were actually given. `active = 0` takes a gift out
     * of the pool and out of the list without touching history.
     */
    await db
      .prepare(`UPDATE refer_gifts SET active = 0 WHERE id LIKE 'gift_joining_premium_%'`)
      .run();
  },
};
