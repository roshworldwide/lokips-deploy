import type { Db } from '../db.js';
import type { Migration } from './helpers.js';

/**
 * Migration 032 — auth throttling / account lockout (security audit 2026-08-24,
 * checklist items 1.1 Login Rate Limiting, 1.2 OTP Rate Limiting, 1.3 Account
 * Lockout).
 *
 * The only brute-force defence was @fastify/rate-limit keyed on the client IP.
 * With `trustProxy` on, the IP comes from X-Forwarded-For, so rotating that
 * header gave an attacker unlimited password attempts against one account —
 * verified during the audit: 30 failed logins on a single account, zero 429s.
 *
 * The durable fix is a counter keyed on the TARGET (the email/username being
 * attacked), not the source, so it cannot be sidestepped by changing IPs. It
 * lives in Postgres rather than in memory because the API runs more than one
 * Fly machine and an in-process Map would reset on every deploy and be trivially
 * evaded by spraying across instances.
 *
 * Rows are self-expiring: `window_start` older than the caller's window resets
 * the count, and the sweeper drops anything stale, so the table stays small.
 *
 * The table is ALSO declared in `schema.pg.sql`, which runs unconditionally at
 * boot — this migration exists for databases created before it was added there.
 */
export const m032: Migration = {
  version: 32,
  name: 'auth_throttle',
  async up(db: Db): Promise<void> {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS auth_throttle (
        key          text PRIMARY KEY,
        attempts     integer NOT NULL DEFAULT 0,
        window_start bigint  NOT NULL,
        locked_until bigint,
        updated_at   bigint  NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_throttle_updated ON auth_throttle(updated_at);
    `);
  },
};
