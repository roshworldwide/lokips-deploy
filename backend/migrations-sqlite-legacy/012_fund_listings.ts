import type { Migration } from './helpers.js';

/** Finance Office funding listings (was localStorage `lokips_fund_listings`). */
export const m012FundListings: Migration = {
  version: 12,
  name: 'fund_listings',
  up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS fund_listings (
        id                    TEXT PRIMARY KEY,
        publisher_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        company_name          TEXT NOT NULL,
        tagline               TEXT,
        description           TEXT NOT NULL DEFAULT '',
        funding_type          TEXT NOT NULL,
        funding_stage         TEXT,
        funding_amount        TEXT NOT NULL DEFAULT '',
        business_stage        TEXT NOT NULL DEFAULT 'MVP',
        industry              TEXT,
        revenue               TEXT,
        ebitda                TEXT,
        valuation             TEXT,
        number_of_directors   TEXT,
        team_size             TEXT,
        founded_year          TEXT,
        website               TEXT,
        pitch_deck            TEXT,
        address               TEXT,
        contact_email         TEXT,
        contact_phone         TEXT,
        tags_json             TEXT NOT NULL DEFAULT '[]',
        views                 INTEGER NOT NULL DEFAULT 0,
        interested_users_json TEXT NOT NULL DEFAULT '[]',
        status                TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
        created_at            INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_fund_listings_publisher ON fund_listings(publisher_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_fund_listings_created ON fund_listings(created_at DESC);
    `);
  },
};
