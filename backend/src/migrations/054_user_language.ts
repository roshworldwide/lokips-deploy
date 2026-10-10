import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 054 — the interface language belongs to the account.
 *
 * (Written as 052 on feat/public-feed-anon-browsing; renumbered at the merge
 * because main had already shipped 052/053 — a version at or below the
 * database's current one is skipped, so it would never have run.)
 *
 * Product spec: "Lokips — multilingual support" (English, Hindi, Marathi,
 * Bengali, Tamil, Telugu, Kannada). "Save the choice on the account so it
 * follows the user on Android, iOS, and web."
 *
 * Until now it did not. The web Settings screen already offered the picker and
 * called `PATCH /users/me` with `{ language }`, but `UpdateMeBody` is
 * `.strict()` and had no such field, so every save answered 400. The screen
 * swallowed that and showed "Language updated successfully" regardless, so the
 * choice lived only in that browser's `localStorage`: it did not reach the
 * account, did not reach the phone, and vanished with the site data.
 *
 * `text NOT NULL DEFAULT 'en'` rather than nullable: English is the source
 * language and the fallback, so "no preference" and "English" are the same
 * state and there is no third, null meaning to handle on four clients.
 *
 * The column is deliberately NOT constrained to the seven current codes. A
 * CHECK would turn adding the eighth language into a migration on a table with
 * every user in it, and an unknown code is already harmless — each client falls
 * back to English for any value it does not recognise.
 *
 * Additive: shipped iOS and Android builds that never send or read the field
 * keep working, and existing rows become 'en', which is what they were
 * effectively doing already.
 */
export const m054: Migration = {
  version: 54,
  name: 'user_language',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en';
    `);
  },
};
