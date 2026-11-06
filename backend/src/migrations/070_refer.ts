import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { addColumn } from './helpers.js';

/**
 * Migration 070 — Refer & User Fest (Part C of `Lokips_Refer_Android_Pack`).
 *
 * The Android section shipped on 4 Nov 2026 against an API that did not exist,
 * so every page in it read "Coming soon" (and before that, "Couldn't load
 * this."). This is the server side: `android/docs/refer-backend-todo.md` is
 * the spec, and the Kotlin models in `android/.../data/model/Refer.kt` are the
 * contract — the response shapes are theirs, not ours to reinvent.
 *
 * Four things live here, and the split is deliberate:
 *
 *   `users.invite_code`        each account's own code, handed out lazily
 *   `users.invited_*`          who invited this account, and with which code
 *   `refer_campaigns`          the window a campaign is open for
 *   `refer_gifts`              the prize pool: weights and stock
 *   `refer_claims`             one claim per account per campaign
 *   `refer_devices`            the Play Integrity verdict, one row per account
 *
 * **The catalogue is data, not code.** `refer_gifts` rows are seeded below
 * with Lokips's own rewards only, on purpose: the pack's gift list is
 * third-party brand vouchers whose logos Lokips does not yet have permission
 * to use (`refer-backend-todo.md`, "Smaller notes"). Swapping in that list is
 * an UPDATE, not a deploy, and `mark: 'letter'` means none of these needs an
 * image on the CDN to render.
 *
 * **Both campaign windows are rows too**, so "the Diwali Gift ends on the
 * 12th" is not compiled into a binary. The app never decides a campaign is
 * over from the phone's clock — it reads `ended` — which is only true if the
 * server owns the date.
 *
 * `invited_code` is kept beside `invited_by_user_id` rather than derived from
 * it: the FK is `ON DELETE SET NULL`, and when an inviter deletes their
 * account we still want to know the invite happened and which code did it.
 */
export const m070: Migration = {
  version: 70,
  name: 'refer',
  async up(db: Db): Promise<void> {
    // ─── Invite codes ───────────────────────────────────────────────────────
    // Assigned on first read of GET /refer/joining rather than backfilled for
    // every account here: most accounts will never open the section, and a
    // code nobody has seen is a row nobody needs.
    await addColumn(db, 'users', 'invite_code', 'text');
    await addColumn(db, 'users', 'invited_by_user_id', 'text REFERENCES users(id) ON DELETE SET NULL');
    await addColumn(db, 'users', 'invited_code', 'text');
    await addColumn(db, 'users', 'invited_at', 'bigint');
    await db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_invite_code
        ON users (invite_code) WHERE invite_code IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_users_invited_by
        ON users (invited_by_user_id) WHERE invited_by_user_id IS NOT NULL;
    `);

    // The code is collected at POST /auth/signup but the users row is not
    // created until /auth/email-verify/confirm, so it has to survive the wait.
    await addColumn(db, 'pending_signups', 'invite_code', 'text');

    // ─── Campaigns ──────────────────────────────────────────────────────────
    await db.exec(`
      CREATE TABLE IF NOT EXISTS refer_campaigns (
        id         text PRIMARY KEY,
        starts_at  bigint,
        ends_at    bigint,
        -- 0 hides the campaign's card outright (the hub's \`visible: false\`),
        -- whatever the dates say.
        active     integer NOT NULL DEFAULT 1,
        target     integer NOT NULL DEFAULT 5
      );

      CREATE TABLE IF NOT EXISTS refer_gifts (
        id            text PRIMARY KEY,
        campaign      text NOT NULL,
        name          text NOT NULL,
        detail        text,
        -- 'image' | 'letter' | 'letter_dark' — how the client draws the tile.
        mark          text NOT NULL DEFAULT 'image',
        image_url     text,
        -- Relative weight. The chance shown to a user is this over the sum of
        -- the weights still IN STOCK, so a sold-out headline prize does not
        -- keep inflating the odds of the ones left.
        weight        integer NOT NULL DEFAULT 1,
        -- NULL = unlimited.
        stock         integer,
        claimed_count integer NOT NULL DEFAULT 0,
        sort          integer NOT NULL DEFAULT 0,
        active        integer NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_refer_gifts_campaign ON refer_gifts (campaign, active);

      CREATE TABLE IF NOT EXISTS refer_claims (
        id              text PRIMARY KEY,
        user_id         text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        campaign        text NOT NULL,
        gift_id         text REFERENCES refer_gifts(id) ON DELETE SET NULL,
        -- The UUID the app made when the "Your gift" pop-up opened. A retry
        -- carrying the SAME key gets this row back; a different key is told
        -- the gift is already claimed. This column plus the UNIQUE below is
        -- the whole of the idempotency guarantee (todo doc, decision 1).
        idempotency_key text NOT NULL,
        status          text NOT NULL DEFAULT 'sending',
        delivery_note   text,
        claimed_at      bigint NOT NULL,
        UNIQUE (user_id, campaign)
      );
      CREATE INDEX IF NOT EXISTS idx_refer_claims_gift ON refer_claims (gift_id);

      CREATE TABLE IF NOT EXISTS refer_devices (
        user_id         text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        platform        text NOT NULL,
        -- SHA-256(ANDROID_ID + "lokips.refer.v1"). The salt is fixed in the
        -- app (core/refer/ReferDeviceCheck.kt) and cannot be rotated without
        -- orphaning every hash already stored here.
        android_id_hash text,
        -- 'passed' | 'failed' | 'unverified'. 'unverified' is what an
        -- unconfigured Play Integrity records — see lib/playIntegrity.ts for
        -- why that counts rather than blocks.
        verdict         text NOT NULL DEFAULT 'unverified',
        checked_at      bigint NOT NULL
      );
      -- A phone farm reuses one handset across accounts; this is what makes
      -- that visible.
      CREATE INDEX IF NOT EXISTS idx_refer_devices_hash
        ON refer_devices (android_id_hash) WHERE android_id_hash IS NOT NULL;
    `);

    // ─── Seed: the two campaigns ────────────────────────────────────────────
    // Joining has no window — it is open for as long as the section exists.
    await db
      .prepare(
        `INSERT INTO refer_campaigns (id, starts_at, ends_at, active, target)
         VALUES ('joining', NULL, NULL, 1, 5)
         ON CONFLICT (id) DO NOTHING`,
      )
      .run();
    // Diwali: inactive with no dates. It needs a product decision (the window
    // and the prize list), and a campaign nobody has dated must not appear —
    // `active = 0` is what the hub reads as `visible: false`.
    await db
      .prepare(
        `INSERT INTO refer_campaigns (id, starts_at, ends_at, active, target)
         VALUES ('diwali', NULL, NULL, 0, 10)
         ON CONFLICT (id) DO NOTHING`,
      )
      .run();

    // ─── Seed: the joining gift pool ────────────────────────────────────────
    // Lokips's own rewards, so nothing here waits on a brand's permission.
    // Weights are relative and deliberately spread, because the box cycles
    // every gift and a pool where everything is equally likely makes the
    // cycling meaningless.
    const gifts: [string, string, string | null, number, number | null, number][] = [
      ['gift_joining_premium_12', 'Executive Room', '12 months', 1, 25, 1],
      ['gift_joining_premium_3', 'Executive Room', '3 months', 12, 500, 2],
      ['gift_joining_premium_1', 'Executive Room', '1 month', 87, null, 3],
    ];
    const ins = db.prepare(
      `INSERT INTO refer_gifts (id, campaign, name, detail, mark, image_url, weight, stock, claimed_count, sort, active)
       VALUES (?, 'joining', ?, ?, 'letter', NULL, ?, ?, 0, ?, 1)
       ON CONFLICT (id) DO NOTHING`,
    );
    for (const [id, name, detail, weight, stock, sort] of gifts) {
      await ins.run(id, name, detail, weight, stock, sort);
    }
  },
};
