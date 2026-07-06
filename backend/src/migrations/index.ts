import type { Database as DB } from 'better-sqlite3';
import type { Migration } from './helpers.js';
import { m002Sessions } from './002_sessions.js';
import { m003EncryptBanking } from './003_encrypt_banking.js';
import { m004PostCounts } from './004_post_counts.js';
import { m005PostHashtags } from './005_post_hashtags.js';
import { m006EmailVerifiedBackfill } from './006_email_verified_backfill.js';
import { m007UniqueVerifiedPhone } from './007_unique_verified_phone.js';
import { m008PhoneOtps } from './008_phone_otps.js';
import { m009PasswordResetCode } from './009_password_reset_code.js';
import { m010Orders } from './010_orders.js';
import { m011ToolVersions } from './011_tool_versions.js';
import { m012FundListings } from './012_fund_listings.js';
import { m013ServiceBookings } from './013_service_bookings.js';
import { m014AccountDeletion } from './014_account_deletion.js';
import { m015FollowRequests } from './015_follow_requests.js';
import { m016ReplySaves } from './016_reply_saves.js';

/**
 * Ordered migrations applied on top of the schema.sql baseline (version 1).
 * Each runs at most once, gated by the schema_version table, inside a
 * transaction. Migrations must be idempotent and safe on the existing
 * production DB (test against a copy first).
 */
const ALL: Migration[] = [
  m002Sessions,
  m003EncryptBanking,
  m004PostCounts,
  m005PostHashtags,
  m006EmailVerifiedBackfill,
  m007UniqueVerifiedPhone,
  m008PhoneOtps,
  m009PasswordResetCode,
  m010Orders,
  m011ToolVersions,
  m012FundListings,
  m013ServiceBookings,
  m014AccountDeletion,
  m015FollowRequests,
  m016ReplySaves,
].sort((a, b) => a.version - b.version);

export function runMigrations(db: DB): void {
  const cur =
    (db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number | null }).v ?? 0;
  for (const m of ALL) {
    if (m.version <= cur) continue;
    db.transaction(() => {
      m.up(db);
      db.prepare('INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (?, ?)').run(
        m.version,
        Date.now(),
      );
    })();
  }
}

export const LATEST_VERSION = ALL.length ? ALL[ALL.length - 1].version : 1;
