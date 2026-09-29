import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 045 — every user gets a public Opinion ID.
 *
 * `users.opinion_handle` is the pseudonym an account writes opinions under:
 * `opinion` + 6 lowercase alphanumerics, e.g. `opinion7k2xq9`.
 *
 * **This changes the privacy model established in 044.** Opinions used to be
 * unlinkable; they are now *pseudonymous*. Every opinion by one account carries
 * the same Opinion ID, so a reader can tell that two opinions came from the same
 * person — across every topic, permanently. What is still withheld is the map
 * from an Opinion ID back to a real account:
 *
 *   - `opinion_handle` appears in `selfUser()` (the owner's own record) and on
 *     opinions. It must NEVER appear in `publicUser()` or on any profile,
 *     search, follower or mention response. One such leak makes every opinion
 *     that account has ever written attributable by name, retroactively.
 *   - There is still no "opinions by user X" endpoint, and still no opinion
 *     count on a profile.
 *
 * The column is backfilled for existing accounts, because the ID is supposed to
 * be something every user already has rather than something only new signups
 * get.
 */
export const m045: Migration = {
  version: 45,
  name: 'user_opinion_handle',
  async up(db: Db): Promise<void> {
    // Generator lives in the database rather than in app code because users are
    // INSERTed from four places (auth.routes, seed.ts, bots/seed.ts, migration
    // 039). A column DEFAULT covers all of them and any future one; an app-side
    // helper would have to be remembered at each call site.
    //
    // The loop re-rolls on collision, and at this length it will genuinely be
    // taken. 6 characters is 36^6 ≈ 2.2e9 candidates, so by the birthday bound
    // the first collision is expected somewhere around √(2.2e9) ≈ 47k accounts
    // — an occasional extra round trip, not a problem, but not "never" either.
    //
    // The UNIQUE index below is the real guarantee. Two concurrent inserts can
    // both probe, both see the value free, and both try to use it; the index
    // turns that into one failed insert rather than two accounts sharing a
    // pseudonym, which is the outcome that actually matters here.
    //
    // The length is product spec (`opinionxxxxxx`), not a security parameter.
    // Guessing an Opinion ID buys an attacker nothing: no endpoint maps one
    // back to an account, so there is nothing to enumerate.
    await db.exec(`
      CREATE OR REPLACE FUNCTION gen_opinion_handle() RETURNS text LANGUAGE plpgsql AS $$
      DECLARE
        alphabet constant text := '0123456789abcdefghijklmnopqrstuvwxyz';
        candidate text;
        i int;
      BEGIN
        LOOP
          candidate := 'opinion';
          FOR i IN 1..6 LOOP
            candidate := candidate || substr(alphabet, 1 + floor(random() * 36)::int, 1);
          END LOOP;
          EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE opinion_handle = candidate);
        END LOOP;
        RETURN candidate;
      END;
      $$;
    `);

    await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS opinion_handle text;`);

    // The index goes in BEFORE the backfill, for two separate reasons.
    //
    // Performance: the generator's collision check is
    // `SELECT 1 FROM users WHERE opinion_handle = candidate`. With no index
    // that is a sequential scan of `users` *per row*, while `ADD COLUMN` above
    // still holds ACCESS EXCLUSIVE — O(N²) under a full table lock. Minutes at
    // ten thousand accounts; hours at a million.
    //
    // Correctness: a VOLATILE function called from an UPDATE cannot see rows
    // written by that same statement, so during the backfill that check catches
    // nothing anyway. The unique index is what actually stops two accounts
    // sharing a handle. A unique btree over an all-NULL column is legal —
    // NULLs are distinct in Postgres — so it can exist before any value does.
    await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_opinion_handle ON users(opinion_handle);`);

    // Backfill every existing account. `gen_opinion_handle()` is VOLATILE, so
    // Postgres re-evaluates it per row instead of folding it to one constant.
    await db.exec(`UPDATE users SET opinion_handle = gen_opinion_handle() WHERE opinion_handle IS NULL;`);

    await db.exec(`
      ALTER TABLE users ALTER COLUMN opinion_handle SET DEFAULT gen_opinion_handle();
      ALTER TABLE users ALTER COLUMN opinion_handle SET NOT NULL;
    `);
  },
};
