/**
 * Automation triggers, attributes and conditions — section 8.2.
 *
 * Shared between the admin API (which lists and validates them) and the
 * matcher/worker in the main backend (which evaluates them), so there is one
 * definition of what `left_edit_profile` means rather than two that drift.
 */
import { getDb } from '../db.js';

export interface TriggerDef {
  key: string;
  label: string;
  description: string;
  /** The tracked event it listens to. */
  event: string;
  /** An extra condition on the event's props, if the trigger is narrower. */
  match?: (props: Record<string, unknown>) => boolean;
}

/**
 * The exact keys, labels and descriptions section 8.2 specifies. The same keys
 * serve as "Cancel if" and as the goal.
 */
export const TRIGGERS: readonly TriggerDef[] = [
  {
    key: 'left_edit_profile',
    label: 'Left Edit profile',
    description: 'The user closed Edit profile.',
    event: 'profile_edit_closed',
  },
  {
    key: 'profile_photo_added',
    label: 'Profile photo added',
    description: 'The user added a profile photo.',
    event: 'profile_updated',
    // Only the no-photo → photo transition, not every profile save.
    match: (p) => p.photo_added === true,
  },
  {
    key: 'signed_up',
    label: 'Signed up',
    description: 'The user created an account.',
    event: 'signup_completed',
  },
  {
    key: 'completed_profile',
    label: 'Completed profile',
    description: 'The user finished their profile.',
    event: 'profile_completed',
  },
  {
    key: 'first_post',
    label: 'First post',
    description: 'The user published their first post.',
    event: 'post_created',
    match: (p) => p.is_first_post === true,
  },
  {
    key: 'opened_app',
    label: 'Opened the app',
    description: 'The user opened Lokips.',
    event: 'session_started',
  },
  {
    key: 'posted_drop',
    label: 'Posted a drop',
    description: 'The user posted a drop.',
    event: 'drop_posted',
  },
  {
    key: 'dropped_in_event',
    label: 'Dropped in an event',
    description: 'The user posted a drop into a Drop event.',
    event: 'drop_posted',
    match: (p) => p.drop_event_id !== null && p.drop_event_id !== undefined,
  },
  {
    key: 'opened_drop_event',
    label: 'Opened a Drop event',
    description: 'The user opened a Drop event.',
    event: 'drop_event_opened',
  },
  {
    key: 'created_drop_event',
    label: 'Created a Drop event',
    description: 'The user created a Drop event.',
    event: 'drop_event_created',
  },
  {
    key: 'left_drops',
    label: 'Left Drops',
    description: 'The user closed Drops.',
    event: 'drops_closed',
  },
  {
    key: 'searched_web_network',
    label: 'Searched Web Network',
    description: 'The user searched Web Network.',
    event: 'wn_search_submitted',
  },
];

export function triggerByKey(key: string): TriggerDef | null {
  return TRIGGERS.find((t) => t.key === key) ?? null;
}

/** Every trigger listening to one event name. */
export function triggersForEvent(event: string): TriggerDef[] {
  return TRIGGERS.filter((t) => t.event === event);
}

export type AttributeType = 'boolean' | 'number' | 'enum';

export interface AttributeDef {
  key: string;
  label: string;
  type: AttributeType;
  options?: string[];
  /** Reads the user's CURRENT value — section 8.2 checks conditions live. */
  read: (userId: string, now: number) => Promise<string | number | boolean>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function scalar<T>(sql: string, ...args: unknown[]): Promise<T | undefined> {
  const row = await getDb().prepare(sql).get<Record<string, T>>(...args);
  return row ? (Object.values(row)[0] as T) : undefined;
}

/**
 * Section 8.2's attributes.
 *
 * Each is read from the user's **current** data, twice: when the automation
 * triggers and again just before sending. That second check is what stops the
 * "Add a profile photo" nudge reaching someone who added one during the wait.
 */
export const ATTRIBUTES: readonly AttributeDef[] = [
  {
    key: 'has_profile_photo',
    label: 'Has profile photo',
    type: 'boolean',
    read: async (id) =>
      Boolean(
        await scalar<string | null>(
          `SELECT avatar_url FROM users WHERE id = ?`,
          id,
        ),
      ),
  },
  {
    key: 'has_bio',
    label: 'Has bio',
    type: 'boolean',
    read: async (id) => {
      const bio = await scalar<string | null>(`SELECT bio FROM users WHERE id = ?`, id);
      return Boolean(bio && bio.trim().length > 0);
    },
  },
  {
    key: 'posts_count',
    label: 'Posts count',
    type: 'number',
    read: async (id) =>
      Number(
        (await scalar<string | number>(
          `SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND deleted_at IS NULL`,
          id,
        )) ?? 0,
      ),
  },
  {
    key: 'days_since_signup',
    label: 'Days since signup',
    type: 'number',
    read: async (id, now) => {
      const at = await scalar<string | number>(`SELECT created_at FROM users WHERE id = ?`, id);
      // Whole IST days. Signup day itself is 0.
      return at === undefined ? 0 : Math.floor((now - Number(at)) / DAY_MS);
    },
  },
  {
    key: 'platform',
    label: 'Platform',
    type: 'enum',
    options: ['iOS', 'Android', 'Web'],
    read: async (id) => {
      const p = await scalar<string | null>(
        `SELECT last_platform FROM user_activity_summary WHERE user_id = ?`,
        id,
      );
      // Stored lowercase; the editor's options are capitalised.
      return p === 'ios' ? 'iOS' : p === 'android' ? 'Android' : p === 'web' ? 'Web' : '';
    },
  },
  {
    key: 'has_posted_drop',
    label: 'Has posted a drop',
    type: 'boolean',
    read: async (id) =>
      Boolean(
        await scalar<string | number | null>(
          `SELECT first_drop_at FROM user_activity_summary WHERE user_id = ?`,
          id,
        ),
      ),
  },
  {
    key: 'drops_posted_7d',
    label: 'Drops posted in the last 7 days',
    type: 'number',
    read: async (id, now) =>
      Number(
        // Section 7.5: this one counts the drops table directly rather than
        // the summary, which only holds first/last timestamps.
        (await scalar<string | number>(
          `SELECT COUNT(*) AS n FROM drops WHERE user_id = ? AND created_at >= ?`,
          id,
          now - 7 * DAY_MS,
        )) ?? 0,
      ),
  },
  {
    key: 'has_created_drop_event',
    label: 'Has created a Drop event',
    type: 'boolean',
    read: async (id) =>
      Number(
        (await scalar<string | number>(
          `SELECT drop_events_created FROM user_activity_summary WHERE user_id = ?`,
          id,
        )) ?? 0,
      ) > 0,
  },
];

export function attributeByKey(key: string): AttributeDef | null {
  return ATTRIBUTES.find((a) => a.key === key) ?? null;
}

export type ConditionOp = 'is' | 'is_not' | 'gte' | 'lte';

export interface Condition {
  attribute: string;
  op: ConditionOp;
  value: string | number | boolean;
}

/** `is`/`is_not` for boolean and enum, `gte`/`lte` for numbers (section 8.2). */
export function opValidFor(type: AttributeType, op: ConditionOp): boolean {
  return type === 'number' ? op === 'gte' || op === 'lte' : op === 'is' || op === 'is_not';
}

/**
 * Evaluate every condition against the user's current data. All must pass.
 *
 * An unknown attribute fails closed rather than being skipped: a condition
 * nobody can evaluate must not silently become "yes", or deleting an attribute
 * would widen every automation that used it.
 */
export async function conditionsPass(
  conditions: Condition[],
  userId: string,
  now = Date.now(),
): Promise<boolean> {
  for (const c of conditions) {
    const def = attributeByKey(c.attribute);
    if (!def) return false;
    const actual = await def.read(userId, now);
    switch (c.op) {
      case 'is':
        if (String(actual) !== String(c.value)) return false;
        break;
      case 'is_not':
        if (String(actual) === String(c.value)) return false;
        break;
      case 'gte':
        if (Number(actual) < Number(c.value)) return false;
        break;
      case 'lte':
        if (Number(actual) > Number(c.value)) return false;
        break;
      default:
        return false;
    }
  }
  return true;
}

/** `delay_value` + `delay_unit` in milliseconds. */
export function delayMs(value: number, unit: 'minutes' | 'hours' | 'days'): number {
  const per = unit === 'minutes' ? 60_000 : unit === 'hours' ? 3_600_000 : DAY_MS;
  return value * per;
}

/** Section 8.4: a wait of 5 minutes to 7 days. */
export const MIN_DELAY_MS = 5 * 60_000;
export const MAX_DELAY_MS = 7 * DAY_MS;
