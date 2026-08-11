import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 018 — two additive columns closing the company-signup data gaps:
 *
 *  1. `users.address` — Edit Profile's company branch has an address input that
 *     could never round-trip: the wizard's address was saved only on the
 *     `companies` row while the profile screen reads the `users` row.
 *
 *  2. `companies.contact_email` — a public contact address for the company,
 *     deliberately separate from `users.email` (the account identity, which is
 *     tied to verification and cannot double as a display field).
 *
 * Both nullable + additive, so old clients are unaffected.
 */
export const m018: Migration = {
  version: 18,
  name: 'user_address_company_contact_email',
  async up(db: Db): Promise<void> {
    await db.exec(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS address text;
      ALTER TABLE companies ADD COLUMN IF NOT EXISTS contact_email text;
    `);
  },
};
