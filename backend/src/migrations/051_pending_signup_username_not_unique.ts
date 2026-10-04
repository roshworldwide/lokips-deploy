import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 051 — an unverified signup no longer holds its username.
 *
 * Product rule (2026-10-04): "Until an email is successfully registered, the
 * username the user picked is available to be picked by anyone." A
 * `pending_signups` row used to reserve its username for 24 h through a UNIQUE
 * constraint, so anyone who typed a name and never confirmed the emailed code
 * blocked it for everyone else for a day — while the clients' live check (which
 * only looks at real `users`) still said "available", and signup then failed.
 *
 * Several pending signups may now name the same username; whichever confirms
 * its code first gets it (`users.username` is still UNIQUE, and
 * `/auth/email-verify/confirm` checks it). Email stays UNIQUE here: one pending
 * signup per address, which signup replaces on a retry.
 *
 * The constraint is found by its column rather than by name, so a database
 * whose table came from the baseline (`schema.pg.sql`) or from 017 — both
 * inline `UNIQUE`, both `pending_signups_username_key` in practice — is
 * handled the same, and re-running is a no-op.
 */
export const m051: Migration = {
  version: 51,
  name: 'pending_signup_username_not_unique',
  async up(db: Db): Promise<void> {
    await db.exec(`
      DO $$
      DECLARE c text;
      BEGIN
        FOR c IN
          SELECT con.conname
            FROM pg_constraint con
            JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
           WHERE con.conrelid = 'pending_signups'::regclass
             AND con.contype = 'u'
             AND array_length(con.conkey, 1) = 1
             AND att.attname = 'username'
        LOOP
          EXECUTE format('ALTER TABLE pending_signups DROP CONSTRAINT %I', c);
        END LOOP;
      END $$;
    `);
  },
};
