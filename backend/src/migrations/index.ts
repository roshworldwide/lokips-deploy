import type { Db } from '../db.js';
import type { Migration } from './helpers.js';
import { m017 } from './017_feed_signup_scheduling.js';
import { m018 } from './018_address_contact_email.js';
import { m019 } from './019_club_member_declined.js';
import { m020 } from './020_tools_search.js';
import { m021 } from './021_message_delivery.js';
import { m022 } from './022_remove_mock_jobs.js';
import { m023 } from './023_profile_social_fixes.js';
import { m024 } from './024_tool_views.js';
import { m025 } from './025_job_application_details.js';
import { m026 } from './026_apple_subscriptions.js';
import { m027 } from './027_post_polls.js';
import { m028 } from './028_account_status.js';
import { m029 } from './029_auth_throttle.js';
import { m035 } from './035_user_professional_resume_columns.js';
import { m036 } from './036_analytics_events.js';
import { m037 } from './037_tools_audit.js';
import { m038 } from './038_cv_published.js';

/**
 * Forward migrations applied on top of the consolidated `schema.pg.sql` baseline
 * — which already encodes the original SQLite migrations 1..16. Add new Postgres
 * migrations here as `{ version: 17, name, up }`. Each runs at most once, gated
 * by the `schema_version` table, inside a transaction.
 *
 * The historical SQLite migration sources are preserved (unused) under
 * `backend/migrations-sqlite-legacy/` for reference.
 */
const ALL: Migration[] = [
  m017,
  m018,
  m019,
  m020,
  m021,
  m022,
  m023,
  m024,
  m025,
  m026,
  m027,
  m028,
  m029,
  m035,
  m036,
  m037,
  m038,
];
ALL.sort((a, b) => a.version - b.version);

/** The version the consolidated baseline schema ships at. */
export const BASELINE_VERSION = 16;
export const LATEST_VERSION = ALL.length ? ALL[ALL.length - 1].version : BASELINE_VERSION;

export async function runMigrations(db: Db): Promise<void> {
  const row = await db
    .prepare('SELECT MAX(version) AS v FROM schema_version')
    .get<{ v: number | null }>();
  const cur = row?.v ?? 0;
  const pending = ALL.filter((m) => m.version > cur);
  // Silence here has twice hidden a migration that never ran — once taking
  // sign-in down, once leaving user_professional without its resume columns.
  // Say what was applied so a deploy can be checked from the logs alone.
  console.log(
    pending.length === 0
      ? `[migrations] schema at version ${cur}; nothing to apply`
      : `[migrations] schema at version ${cur}; applying ${pending.map((m) => m.version).join(', ')}`,
  );
  for (const m of ALL) {
    if (m.version <= cur) continue;
    await db.transaction(async () => {
      await m.up(db);
      await db
        .prepare(
          `INSERT INTO schema_version (version, applied_at) VALUES (?, ?)
           ON CONFLICT (version) DO UPDATE SET applied_at = EXCLUDED.applied_at`,
        )
        .run(m.version, Date.now());
    })();
    console.log(`[migrations] applied ${m.version} (${m.name})`);
  }
}
