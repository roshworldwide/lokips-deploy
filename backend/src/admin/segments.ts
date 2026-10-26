/**
 * Campaign segments — section 7.5.
 *
 * Defined in code as SQL and never edited in the portal. That is deliberate:
 * a segment decides who gets a push, so an admin composing one by hand in a
 * text box is one typo away from messaging everybody.
 *
 * They read `user_activity_summary`, which the main backend keeps up to date
 * from its own write paths — **not** `analytics_events`, whose rows are kept
 * only 13 months. "Never dropped" has to stay true for an account that signed
 * up two years ago.
 */
import { getDb } from '../db.js';

export interface SegmentDef {
  id: string;
  name: string;
  description: string;
  /** Extra SQL predicate, ANDed with the eligibility rules below. */
  where: string;
  /** Parameters for `where`, built per call so "7 days ago" is current. */
  args: (now: number) => unknown[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The exclusions every segment shares (section 7.5).
 *
 * All four matter and all four are easy to forget:
 *
 *  - house and staff accounts, or Lokips pushes to its own bots;
 *  - suspended, banned and deleted accounts;
 *  - people with no push token, who would be counted in the audience estimate
 *    and then silently receive nothing, making every campaign look like it
 *    under-delivered;
 *  - people who turned "Suggestions and reminders" off. Campaigns are nudges
 *    (section 7.7), so that preference governs them. Ignoring it is the
 *    difference between a reminder and spam.
 */
const ELIGIBLE = `
  COALESCE(u.is_bot, 0) = 0
  AND COALESCE(u.is_internal, 0) = 0
  AND COALESCE(u.status, 'active') = 'active'
  AND u.deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id)
  -- reminders is a BOOLEAN (migration 057), so this compares against TRUE.
  -- = 1 would be a runtime type error, not a wrong answer: Postgres has no
  -- boolean = integer operator, so every segment query would simply fail.
  -- Defaults to TRUE: no prefs row means nothing was ever turned off.
  AND COALESCE((SELECT p.reminders FROM notification_prefs p WHERE p.user_id = u.id), TRUE)
`;

export const SEGMENTS: readonly SegmentDef[] = [
  {
    id: 'all',
    name: 'All users',
    description: 'Everyone who can receive a reminder.',
    where: 'TRUE',
    args: () => [],
  },
  {
    id: 'android',
    name: 'Android users',
    description: 'Their most recent session was on Android.',
    where: `s.last_platform = 'android'`,
    args: () => [],
  },
  {
    id: 'ios',
    name: 'iOS users',
    description: 'Their most recent session was on iOS.',
    where: `s.last_platform = 'ios'`,
    args: () => [],
  },
  {
    id: 'inactive_7',
    name: 'Inactive for 7+ days',
    description: 'No session in the last 7 days.',
    // NULL means they have never had a session, which is inactive too — so
    // this cannot be a plain `<`, which would drop them silently.
    where: `(s.last_session_at IS NULL OR s.last_session_at < ?)`,
    args: (now) => [now - 7 * DAY_MS],
  },
  {
    id: 'joined_30',
    name: 'Joined in the last 30 days',
    description: 'Signed up in the last 30 days.',
    where: `s.signed_up_at >= ?`,
    args: (now) => [now - 30 * DAY_MS],
  },
  {
    id: 'dropped_7',
    name: 'Dropped in the last 7 days',
    description: 'Posted at least one drop in the last 7 days.',
    where: `s.last_drop_at >= ?`,
    args: (now) => [now - 7 * DAY_MS],
  },
  {
    id: 'never_dropped',
    name: 'Never dropped',
    description: 'Has never posted a drop.',
    where: `s.first_drop_at IS NULL`,
    args: () => [],
  },
  {
    id: 'event_30',
    name: 'Dropped in an event (30 days)',
    description: 'Posted into a Drop event in the last 30 days.',
    where: `s.last_event_drop_at >= ?`,
    args: (now) => [now - 30 * DAY_MS],
  },
];

export function segmentById(id: string): SegmentDef | null {
  return SEGMENTS.find((s) => s.id === id) ?? null;
}

/**
 * How many people a segment reaches right now.
 *
 * A LEFT JOIN onto `user_activity_summary`, not an inner one: a brand-new
 * account may have no summary row yet, and an inner join would quietly
 * exclude exactly the people a "Joined in the last 30 days" campaign is for.
 */
export async function countSegment(id: string, now = Date.now()): Promise<number> {
  const def = segmentById(id);
  if (!def) return 0;
  const row = await getDb()
    .prepare(
      `SELECT COUNT(*) AS n
         FROM users u
         LEFT JOIN user_activity_summary s ON s.user_id = u.id
        WHERE ${ELIGIBLE} AND (${def.where})`,
    )
    .get<{ n: string | number }>(...def.args(now));
  return Number(row?.n ?? 0);
}

/** The user ids a segment reaches, for the campaign sender. */
export async function membersOf(id: string, now = Date.now()): Promise<string[]> {
  const def = segmentById(id);
  if (!def) return [];
  const rows = await getDb()
    .prepare(
      `SELECT u.id
         FROM users u
         LEFT JOIN user_activity_summary s ON s.user_id = u.id
        WHERE ${ELIGIBLE} AND (${def.where})
        ORDER BY u.id`,
    )
    .all<{ id: string }>(...def.args(now));
  return rows.map((r) => r.id);
}
