/**
 * The rule table - sections 2 and 6 of "Lokips - Notifications v3".
 *
 * One row per notification type: its category (which decides whether it is
 * capped, when it is quiet, and whether it is written to the in-app list), the
 * preference that silences it, its cooldown, how it groups, and where it
 * opens. The engine reads only this; it has no per-type branches.
 *
 * Keeping it in one table is the point. In v2 the same decisions were spread
 * across five files, which is how a type ended up capped in one path and
 * exempt in another.
 */

export type Category =
  | 'exempt'
  | 'capped_activity'
  | 'capped_nudge'
  | 'capped_reengage'
  | 'transactional'
  | 'inapp';

/** Columns on `notification_prefs`. Security has no toggle by design. */
export type PrefKey =
  | 'messages' | 'followers' | 'likes' | 'replies' | 'reposts'
  | 'mentions' | 'drops' | 'opinions' | 'activity' | 'reminders' | 'account';

export interface Rule {
  category: Category;
  /** Undefined = cannot be switched off (section 2.8: security). */
  pref?: PrefKey;
  /**
   * Minimum gap between two of this type for one user. Capped types only -
   * exempt types use the grouping window instead (section 2.6).
   */
  cooldownMs?: number;
  /**
   * Builds the grouping key from the object the notification is about.
   * Section 2.5: the first event pushes immediately, later events in the same
   * window collapse into one update.
   */
  groupKey?: (ctx: NotifyContext) => string | null;
  /** Per-type grouping window; defaults to GROUP_WINDOW_MS. */
  groupWindowMs?: number;
  /** Where tapping it must land. Never the home screen (section 8.2). */
  deepLink: (ctx: NotifyContext) => string;
  /**
   * Why this type has no trigger yet. Drops has no tables or routes in this
   * backend, so eight of these cannot fire; they are defined so the engine,
   * the templates and the preferences all agree the day Drops ships.
   */
  unwired?: string;
}

export interface NotifyContext {
  recipientId: string;
  actorId?: string | null;
  objectType?: string | null;
  objectId?: string | null;
  /** Extra ids a deep link or group key needs (topicId, conversationId, ...). */
  ids?: Record<string, string | undefined>;
  /** Template variables (section 9). */
  vars?: Record<string, string>;
}

const DROPS_UNBUILT = 'Drops is not implemented in this backend yet';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Section 2.5. Messages collapse faster because a chat is a conversation. */
export const GROUP_WINDOW_MS = 60_000;
export const MESSAGE_GROUP_WINDOW_MS = 10_000;

/** Section 2.2, as config rather than literals. */
export const CAPPED_PER_DAY = 5;
export const NUDGES_PER_DAY = 2;
export const REENGAGE_PER_DAY = 1;

/** Section 2.4. Capped pushes only; exempt and transactional ignore these. */
export const QUIET_START_HOUR = 0;
export const QUIET_END_HOUR = 8;

const id = (ctx: NotifyContext, key: string) => ctx.ids?.[key] ?? ctx.objectId ?? '';

export const RULES: Record<string, Rule> = {
  // ── 6.1 Exempt: unlimited, no quiet hours, grouped so a viral post cannot
  //       ring the phone 300 times in a minute.
  new_follower: {
    category: 'exempt',
    pref: 'followers',
    groupKey: (c) => `follow:${c.recipientId}`,
    deepLink: (c) => (c.actorId ? `lokips://profile/${c.actorId}` : 'lokips://followers'),
  },
  message: {
    category: 'exempt',
    pref: 'messages',
    groupKey: (c) => `dm:${id(c, 'conversationId')}`,
    groupWindowMs: MESSAGE_GROUP_WINDOW_MS,
    deepLink: (c) => `lokips://messages/${id(c, 'conversationId')}`,
  },
  message_request: {
    category: 'exempt',
    pref: 'messages',
    // One per sender per 24 h (section 6.1), which is a cooldown rather than
    // a grouping window: a second request a minute later is still noise.
    cooldownMs: 24 * HOUR,
    deepLink: () => 'lokips://messages/requests',
  },
  post_like: {
    category: 'exempt',
    pref: 'likes',
    groupKey: (c) => `like:post:${id(c, 'postId')}`,
    deepLink: (c) => `lokips://post/${id(c, 'postId')}`,
  },
  post_reply: {
    category: 'exempt',
    pref: 'replies',
    groupKey: (c) => `reply:post:${id(c, 'postId')}`,
    deepLink: (c) =>
      c.ids?.replyId
        ? `lokips://post/${id(c, 'postId')}?reply=${c.ids.replyId}`
        : `lokips://post/${id(c, 'postId')}`,
  },
  post_repost: {
    category: 'exempt',
    pref: 'reposts',
    groupKey: (c) => `repost:post:${id(c, 'postId')}`,
    deepLink: (c) => `lokips://post/${id(c, 'postId')}`,
  },
  drop_like: {
    category: 'exempt', pref: 'drops', unwired: DROPS_UNBUILT,
    groupKey: (c) => `like:drop:${id(c, 'dropId')}`,
    deepLink: (c) => `lokips://drops/mine?drop=${id(c, 'dropId')}`,
  },
  drop_reply: {
    category: 'exempt', pref: 'drops', unwired: DROPS_UNBUILT,
    groupKey: (c) => `reply:drop:${id(c, 'dropId')}`,
    deepLink: (c) => `lokips://messages/${id(c, 'conversationId')}`,
  },
  /**
   * Section 3: goes to the topic's creator, and carries nothing about who
   * wrote the opinion. The engine refuses to store an actor for this type.
   */
  topic_opinion: {
    category: 'exempt',
    pref: 'opinions',
    groupKey: (c) => `opinion:topic:${id(c, 'topicId')}`,
    deepLink: (c) =>
      c.ids?.opinionId
        ? `lokips://opinions/topic/${id(c, 'topicId')}?opinion=${c.ids.opinionId}`
        : `lokips://opinions/topic/${id(c, 'topicId')}`,
  },

  // ── 6.2 Capped: activity ────────────────────────────────────────────────
  mention: {
    category: 'capped_activity', pref: 'mentions', cooldownMs: 30 * MINUTE,
    deepLink: (c) => `lokips://post/${id(c, 'postId')}`,
  },
  mention_in_drop: {
    category: 'capped_activity', pref: 'mentions', cooldownMs: 30 * MINUTE,
    unwired: DROPS_UNBUILT,
    deepLink: (c) => `lokips://drops/ring/${c.actorId ?? ''}?drop=${id(c, 'dropId')}`,
  },
  post_views_milestone: {
    category: 'capped_activity', pref: 'activity', cooldownMs: 4 * HOUR,
    deepLink: (c) => `lokips://post/${id(c, 'postId')}`,
  },
  drop_views_milestone: {
    category: 'capped_activity', pref: 'drops', cooldownMs: 4 * HOUR,
    unwired: DROPS_UNBUILT,
    deepLink: (c) => `lokips://drops/mine?drop=${id(c, 'dropId')}`,
  },
  opinion_upvote_milestone: {
    category: 'capped_activity', pref: 'opinions', cooldownMs: 4 * HOUR,
    deepLink: (c) => `lokips://opinions/topic/${id(c, 'topicId')}?opinion=${c.ids?.opinionId ?? ''}`,
  },
  opinion_top: {
    category: 'capped_activity', pref: 'opinions', cooldownMs: 4 * HOUR,
    deepLink: (c) => `lokips://opinions/topic/${id(c, 'topicId')}?opinion=${c.ids?.opinionId ?? ''}`,
  },
  topic_milestone: {
    category: 'capped_activity', pref: 'opinions', cooldownMs: 4 * HOUR,
    deepLink: (c) => `lokips://opinions/topic/${id(c, 'topicId')}`,
  },
  drop_event_first: {
    category: 'capped_activity', pref: 'drops', unwired: DROPS_UNBUILT,
    deepLink: (c) => `lokips://drops/event/${id(c, 'dropEventId')}`,
  },
  drop_event_activity: {
    category: 'capped_activity', pref: 'drops', cooldownMs: 2 * HOUR,
    unwired: DROPS_UNBUILT,
    deepLink: (c) => `lokips://drops/event/${id(c, 'dropEventId')}`,
  },
  drop_event_ending: {
    category: 'capped_activity', pref: 'drops', unwired: DROPS_UNBUILT,
    deepLink: (c) => `lokips://drops/compose?event=${id(c, 'dropEventId')}`,
  },
  drop_event_recap: {
    category: 'capped_activity', pref: 'drops', unwired: DROPS_UNBUILT,
    deepLink: (c) => `lokips://drops/event/${id(c, 'dropEventId')}`,
  },
  following_dropped: {
    category: 'capped_activity', pref: 'drops', cooldownMs: 4 * HOUR,
    unwired: DROPS_UNBUILT,
    deepLink: () => 'lokips://drops',
  },
  following_new_clip: {
    category: 'capped_activity', pref: 'activity', cooldownMs: 24 * HOUR,
    deepLink: (c) => `lokips://post/${id(c, 'postId')}`,
  },
  profile_views_digest: {
    category: 'capped_activity', pref: 'activity', cooldownMs: 24 * HOUR,
    deepLink: () => 'lokips://profile',
  },
  wn_collab_request: {
    category: 'capped_activity', pref: 'activity', cooldownMs: 24 * HOUR,
    deepLink: (c) => `lokips://tool/${id(c, 'toolId')}/collaboration`,
  },

  // ── 6.3 Capped: nudges. Each step once ever, via nudge_log. ─────────────
  ...nudges({
    nudge_first_post_d2: 'lokips://compose',
    nudge_first_post_d5: 'lokips://compose',
    nudge_first_post_d8: 'lokips://compose',
    nudge_comeback_post_d5: 'lokips://compose',
    nudge_comeback_post_d10: 'lokips://compose',
    nudge_comeback_post_d15: 'lokips://compose',
    nudge_wn_d3: 'lokips://web_network',
    nudge_wn_d10: 'lokips://web_network',
    nudge_wn_upload_tool: 'lokips://web_network/upload',
    nudge_unread_messages: 'lokips://messages',
    nudge_devhelp_unfinished: 'lokips://devhelp/book',
    nudge_devhelp_rate: 'lokips://devhelp/bookings',
    nudge_paywall_48h: 'lokips://premium',
    nudge_paywall_7d: 'lokips://premium',
    nudge_first_opinion_d3: 'lokips://opinions',
    nudge_first_opinion_d6: 'lokips://opinions',
  }),
  ...nudges(
    {
      nudge_first_drop_d1: 'lokips://drops/compose',
      nudge_first_drop_d4: 'lokips://drops/compose',
      nudge_comeback_drop_d3: 'lokips://drops/compose',
      nudge_comeback_drop_d7: 'lokips://drops/compose',
    },
    DROPS_UNBUILT,
  ),

  // ── 6.4 Capped: re-engagement ───────────────────────────────────────────
  reengage_d3: { category: 'capped_reengage', pref: 'reminders', deepLink: () => 'lokips://feed' },
  reengage_d7: { category: 'capped_reengage', pref: 'reminders', deepLink: () => 'lokips://feed' },
  reengage_d21: { category: 'capped_reengage', pref: 'reminders', deepLink: () => 'lokips://feed' },
  reengage_d60: { category: 'capped_reengage', pref: 'reminders', deepLink: () => 'lokips://feed' },

  // ── 6.5 Transactional: never capped, never quiet. ───────────────────────
  // Security cannot be turned off, so it has no `pref` (section 2.8).
  tx_password_changed: { category: 'transactional', deepLink: () => 'lokips://settings/security' },
  tx_subscription_started: { category: 'transactional', pref: 'account', deepLink: () => 'lokips://premium' },
  tx_subscription_cancelled: { category: 'transactional', pref: 'account', deepLink: () => 'lokips://premium' },
  tx_devhelp_t30: { category: 'transactional', pref: 'account', deepLink: (c) => `lokips://devhelp/booking/${id(c, 'bookingId')}` },
  tx_devhelp_t5: { category: 'transactional', pref: 'account', deepLink: (c) => `lokips://devhelp/booking/${id(c, 'bookingId')}` },
  tx_payout_processing: { category: 'transactional', pref: 'account', deepLink: () => 'lokips://payouts' },
  tx_creator_payout_unlocked: { category: 'transactional', pref: 'account', deepLink: () => 'lokips://payouts' },
  tx_tool_promoted: { category: 'transactional', pref: 'account', deepLink: (c) => `lokips://tool/${id(c, 'toolId')}` },
  // Sent by the app itself when a background upload fails; the server never
  // knows it happened (section 6.5). Listed so the type is reserved.
  tx_drop_upload_failed: { category: 'transactional', pref: 'drops', unwired: 'local notification, sent by the app', deepLink: () => 'lokips://drops/compose' },

  // ── 6.6 In-app only: written to the list, never pushed. ─────────────────
  inapp_wn_no_click: { category: 'inapp', deepLink: () => 'lokips://web_network' },
  inapp_clips_interests: { category: 'inapp', deepLink: () => 'lokips://settings/interests' },
  inapp_low_reach: { category: 'inapp', deepLink: (c) => `lokips://post/${id(c, 'postId')}` },
  inapp_notifications_tune: { category: 'inapp', deepLink: () => 'lokips://settings/notifications' },
  inapp_drop_event_created: { category: 'inapp', unwired: DROPS_UNBUILT, deepLink: (c) => `lokips://drops/event/${id(c, 'dropEventId')}` },

  /**
   * Campaigns and automations composed in the admin portal - admin spec 7.7.
   *
   * Both are reminders Lokips chose to send, so v3 treats them as nudges:
   * `capped_nudge` means they count toward the daily cap AND the limit of two
   * nudges a day, `reminders` is the preference that governs them, quiet hours
   * apply, and `writesInAppRow` is already false for this category - which is
   * what section 7.7 means by "push only". A campaign to every user must not
   * add an in-app row for every user.
   *
   * No `cooldownMs`: "one user gets a given campaign once" is enforced
   * structurally instead, by `campaign_recipients`' (campaign_id, user_id)
   * primary key and, for automations, by `automation_runs`' UNIQUE
   * (automation_id, trigger_event_id) plus the frequency check. A per-type
   * cooldown here would be wrong anyway - it would make two DIFFERENT
   * campaigns block each other.
   *
   * The deep link is whichever one the admin chose, carried on the context,
   * because unlike every other type here there is no fixed destination.
   */
  campaign: {
    category: 'capped_nudge',
    pref: 'reminders',
    deepLink: (c) => c.ids?.deepLink ?? 'lokips://home',
  },
  automation: {
    category: 'capped_nudge',
    pref: 'reminders',
    deepLink: (c) => c.ids?.deepLink ?? 'lokips://home',
  },
};

/** Nudges share a category, a preference and a one-shot `nudge_log` entry. */
function nudges(links: Record<string, string>, unwired?: string): Record<string, Rule> {
  const out: Record<string, Rule> = {};
  for (const [type, link] of Object.entries(links)) {
    out[type] = { category: 'capped_nudge', pref: 'reminders', deepLink: () => link, ...(unwired ? { unwired } : {}) };
  }
  return out;
}

export function ruleFor(type: string): Rule | null {
  return RULES[type] ?? null;
}

/** Nudges and re-engagement are push-only: suppressed means dropped (2.3). */
export function writesInAppRow(category: Category): boolean {
  return category !== 'capped_nudge' && category !== 'capped_reengage';
}

export function isCapped(category: Category): boolean {
  return category === 'capped_activity' || category === 'capped_nudge' || category === 'capped_reengage';
}
