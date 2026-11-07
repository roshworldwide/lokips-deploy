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
import { m027 } from './027_resume_client_side.js';
import { m028 } from './028_club_moderation.js';
import { m029 } from './029_tool_collaboration_invites.js';
import { m030 } from './030_payment_settlement.js';
import { m031 } from './031_account_lifecycle.js';
import { m032 } from './032_auth_throttle.js';
import { m033 } from './033_post_polls.js';
import { m034 } from './034_account_status_index.js';
import { m035 } from './035_analytics_events.js';
import { m036 } from './036_campaign_notifications.js';
import { m037 } from './037_campaign_actions.js';
import { m038 } from './038_web_network_media.js';
import { m039 } from './039_media_tool_catalogue.js';
import { m040 } from './040_notification_copy_deck_v2.js';
import { m041 } from './041_professional_share_token.js';
import { m042 } from './042_resume_file_storage.js';
import { m043 } from './043_resume_parse_cache.js';
import { m044 } from './044_opinions.js';
import { m045 } from './045_feed_seen_index.js';
import { m046 } from './046_opinions_reshape.js';
import { m047 } from './047_opinions_repair.js';
import { m048 } from './048_opinion_saves_by_user.js';
import { m049 } from './049_message_shared_post.js';
import { m050 } from './050_post_media_meta.js';
import { m051 } from './051_pending_signup_username_not_unique.js';
import { m052 } from './052_search_hero_cards.js';
import { m053 } from './053_topic_categories_grok.js';
import { m054 } from './054_user_language.js';
import { m055 } from './055_seo_search_visibility.js';
import { m057 } from './057_notifications_v3.js';
import { m058 } from './058_drops.js';
import { m059 } from './059_drop_stickers.js';
import { m060 } from './060_analytics_events_v3.js';
import { m061 } from './061_analytics_reporting_views.js';
import { m062 } from './062_admin_portal.js';
import { m063 } from './063_admin_metrics_and_config.js';
import { m064 } from './064_messages_v2.js';
import { m065 } from './065_drops_v2.js';
import { m066 } from './066_settings_security.js';
import { m067 } from './067_drop_media_meta_identities.js';
import { m068 } from './068_drop_lifecycle_tracking.js';
import { m069 } from './069_profile_completed.js';
import { m070 } from './070_refer.js';
import { m071 } from './071_refer_gift_catalogue.js';
import { m072 } from './072_refer_delivery.js';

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
  m030,
  m031,
  m032,
  m033,
  m034,
  m035,
  m036,
  m037,
  m038,
  m039,
  m040,
  m041,
  m042,
  m043,
  m044,
  m045,
  m046,
  m047,
  m048,
  m049,
  m050,
  m051,
  m052,
  m053,
  m054,
  m055,
  // 057 before 058/059 only by number; the runner sorts and `IN_ORDER_THROUGH`
  // lets any of these apply whenever it has no `schema_version` row.
  m057,
  m058,
  m059,
  // 061 (the rpt_* views) MUST stay above 060 (the v3 analytics_events the
  // views select from). See the comment on m061.
  m060,
  m061,
  m062,
  m063,
  // iOS builds 51+: messages v2, drops v2, settings v2 and account security.
  m064,
  m065,
  m066,
  m067,
  m068,
  m069,
  m070,
  m071,
  m072,
];
ALL.sort((a, b) => a.version - b.version);

/** The version the consolidated baseline schema ships at. */
export const BASELINE_VERSION = 16;
export const LATEST_VERSION = ALL.length ? ALL[ALL.length - 1].version : BASELINE_VERSION;

/**
 * Up to here every live database applied migrations in order, so "skip
 * everything at or below the newest" still decides them. Above it, a version
 * runs whenever it has no row: migration numbers are picked on separate
 * branches, and the old rule silently skipped a lower number that merged after
 * a higher one had deployed (052/053 on 2026-10-10; event-tracking's 055–057
 * vs 058_drops on 2026-10-17).
 */
const IN_ORDER_THROUGH = 54;

export async function runMigrations(db: Db): Promise<void> {
  const rows = await db.prepare('SELECT version FROM schema_version').all<{ version: number }>();
  const applied = new Set(rows.map((r) => r.version));
  const cur = Math.max(0, ...applied);
  for (const m of ALL) {
    if (m.version <= IN_ORDER_THROUGH ? m.version <= cur : applied.has(m.version)) continue;
    await db.transaction(async () => {
      await m.up(db);
      await db
        .prepare(
          `INSERT INTO schema_version (version, applied_at) VALUES (?, ?)
           ON CONFLICT (version) DO UPDATE SET applied_at = EXCLUDED.applied_at`,
        )
        .run(m.version, Date.now());
    })();
  }
}
