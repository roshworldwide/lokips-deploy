import { z } from 'zod';

/**
 * The event catalogue - section 7 of "Lokips - Event Tracking v3".
 *
 * One entry per tracked event: who may emit it, and what its properties look
 * like. Nothing else in the codebase may invent an event name; `trackServer()`
 * and `POST /v1/events` both check against this table, so the catalogue and
 * the data can never drift apart.
 *
 * `source` is the rule v3 exists to enforce: anything that changes data is
 * emitted by the server after the write commits, and the apps send only what
 * the server cannot see - views, impressions, taps, durations. An app that
 * sends a `server` event is rejected with `server_only`, which is what stops
 * the double-firing and the missing-events-from-old-app-versions problem v2
 * had.
 *
 * Property schemas are deliberately strict about enums and lax about extras:
 * unknown keys are stripped rather than rejected (section 4.6), because one
 * stray field must not discard an otherwise-good event.
 */

/** Strings are capped at 200 characters (section 4.6). */
const s = z.string().max(200);
const id = z.string().max(200);
const int = z.number().int();
const num = z.number();
const bool = z.boolean();

/**
 * Lengths and buckets only - never the text itself (section 5.2). These
 * helpers exist so a reviewer can see at a glance that a property carries a
 * measurement rather than something a user typed.
 */
const len = z.number().int().nonnegative();
const lengthBucket = z.enum(['under_50', '50_280', '280_1000', 'over_1000']);

export type EventSource = 'server' | 'client';

export interface EventDef {
  source: EventSource;
  /** P0 ships now, P1 within two weeks, P2 after 10k users (section 3). */
  priority: 'P0' | 'P1' | 'P2';
  props: z.ZodTypeAny;
  /**
   * Set when the event is in the catalogue but nothing emits it yet, with the
   * reason. Drops was catalogued before it was built here, so its events were
   * defined up front (names, sources and shapes agreed) and wired as the
   * pieces shipped: the server ones in drops.routes.ts, the client ones by the
   * Android app (2026-11-01); none are flagged any more. Keeping them listed is what stops a second team inventing
   * `dropPosted` or `drop_create` later.
   */
  unwired?: string;
}

/** Objects are open: unknown keys are stripped by `validateProps`, not rejected. */
const obj = <T extends z.ZodRawShape>(shape: T) => z.object(shape);

export const EVENTS = {
  // ─── 7.1 Auth and session ──────────────────────────────────────────────────
  signup_started: { source: 'client', priority: 'P0', props: obj({ method: z.enum(['email', 'google', 'apple', 'phone']) }) },
  signup_completed: { source: 'server', priority: 'P0', props: obj({ method: s }) },
  login_succeeded: { source: 'server', priority: 'P0', props: obj({ method: s }) },
  login_failed: { source: 'server', priority: 'P0', props: obj({ method: s, reason: z.enum(['wrong_password', 'no_account', 'locked', 'other']) }) },
  otp_sent: { source: 'server', priority: 'P0', props: obj({ channel: z.enum(['email', 'phone']) }) },
  otp_verified: { source: 'server', priority: 'P0', props: obj({ channel: z.enum(['email', 'phone']) }) },
  otp_failed: { source: 'server', priority: 'P0', props: obj({ channel: z.enum(['email', 'phone']), reason: z.enum(['wrong', 'expired']) }) },
  password_reset_requested: { source: 'server', priority: 'P0', props: obj({ channel: z.enum(['email', 'phone']) }) },
  password_reset_completed: { source: 'server', priority: 'P0', props: obj({}) },
  onboarding_interests_saved: { source: 'server', priority: 'P0', props: obj({ topics: z.array(s).max(100), count: int }) },
  onboarding_follows_saved: { source: 'server', priority: 'P0', props: obj({ count: int }) },
  session_started: { source: 'client', priority: 'P0', props: obj({ source: z.enum(['cold', 'notification', 'deep_link', 'background_resume']) }) },
  session_ended: { source: 'client', priority: 'P0', props: obj({ duration_sec: num }) },

  // ─── 7.2 Social feed and posts ─────────────────────────────────────────────
  feed_viewed: { source: 'client', priority: 'P0', props: obj({ feed: z.enum(['following', 'interests', 'trending', 'random']) }) },
  feed_refreshed: { source: 'client', priority: 'P0', props: obj({ feed: s }) },
  // `is_first_post` added for the admin's "First post" automation trigger and
  // funnel step (admin spec 3). Optional, so events from app versions that
  // predate it still validate rather than being dropped.
  post_created: { source: 'server', priority: 'P0', props: obj({ post_id: id, type: z.enum(['text', 'image', 'video', 'quote']), is_thread: bool, hashtag_count: int, mention_count: int, is_first_post: bool.optional() }) },
  post_viewed: { source: 'client', priority: 'P0', props: obj({ post_id: id, author_id: id, surface: z.enum(['feed', 'profile', 'search', 'hashtag', 'thread']) }) },
  post_liked: { source: 'server', priority: 'P0', props: obj({ post_id: id, author_id: id }) },
  post_unliked: { source: 'server', priority: 'P0', props: obj({ post_id: id, author_id: id }) },
  reply_created: { source: 'server', priority: 'P0', props: obj({ reply_id: id, post_id: id, parent_id: id.nullable().optional(), parent_author_id: id.nullable().optional(), is_reply_to_reply: bool }) },
  post_reposted: { source: 'server', priority: 'P0', props: obj({ post_id: id, author_id: id }) },
  post_unreposted: { source: 'server', priority: 'P0', props: obj({ post_id: id, author_id: id }) },
  post_shared: { source: 'client', priority: 'P0', props: obj({ post_id: id, dest: z.enum(['quote', 'external']) }) },
  post_saved: { source: 'server', priority: 'P0', props: obj({ post_id: id }) },
  post_deleted: { source: 'server', priority: 'P0', props: obj({ post_id: id, age_min: num }) },
  user_mentioned: { source: 'server', priority: 'P0', props: obj({ source_type: z.enum(['post', 'reply', 'drop']), source_id: id, mentioned_user_id: id }) },
  user_followed: { source: 'server', priority: 'P0', props: obj({ target_user_id: id, source: z.enum(['profile', 'suggestion', 'search', 'drop_header', 'other']) }) },
  user_unfollowed: { source: 'server', priority: 'P0', props: obj({ target_user_id: id }) },

  // ─── 7.3 Clips ─────────────────────────────────────────────────────────────
  video_started: { source: 'client', priority: 'P0', props: obj({ video_id: id, author_id: id }) },
  video_watched_3s: { source: 'client', priority: 'P0', props: obj({ video_id: id }) },
  video_completed: { source: 'client', priority: 'P0', props: obj({ video_id: id, duration_sec: num }) },
  video_liked: { source: 'server', priority: 'P0', props: obj({ video_id: id, author_id: id }) },
  video_swiped: { source: 'client', priority: 'P0', props: obj({ direction: z.enum(['next', 'previous']) }) },

  // ─── 7.4 Drops - the server events are wired at their write paths in drops.routes.ts;
  //     the client ones are sent by the Android app (see EventDef.unwired for what is not) ───
  drops_tab_opened: { source: 'client', priority: 'P0', props: obj({ source: z.enum(['tab', 'notification', 'deep_link', 'profile']) }) },
  /**
   * The admin's "Left Drops" trigger (admin spec 3). Not marked `unwired`
   * like its neighbours: it is a client event the apps send on closing the
   * tab, so it needs nothing from this backend to start arriving.
   */
  drops_closed: { source: 'client', priority: 'P0', props: obj({ duration_sec: num }) },
  drop_ring_opened: { source: 'client', priority: 'P0', props: obj({ ring_type: z.enum(['mine', 'person', 'event']), ring_id: id, was_unseen: bool, segment_count: int, source: s }) },
  drop_viewed: { source: 'client', priority: 'P0', props: obj({ drop_id: id, author_id: id, ring_type: s, drop_event_id: id.nullable().optional(), kind: z.enum(['photo', 'video']), watch_ms: int, completed: bool, exit: s, position: int }) },
  drop_composer_opened: { source: 'client', priority: 'P0', props: obj({ entry: s, drop_event_id: id.nullable().optional() }) },
  drop_media_selected: { source: 'client', priority: 'P0', props: obj({ kind: z.enum(['photo', 'video']), size_mb: num, duration_sec: num.optional() }) },
  drop_media_rejected: { source: 'client', priority: 'P0', props: obj({ reason: z.enum(['over_200mb', 'unreadable']) }) },
  drop_posted: { source: 'server', priority: 'P0', props: obj({ drop_ids: z.array(id).max(50), kind: z.enum(['photo', 'video']), segment_count: int, duration_sec: num, size_mb: num, drop_event_id: id.nullable().optional(), is_first_drop: bool, mention_count: int.optional(), is_reshare: bool.optional() }) },
  drop_upload_failed: { source: 'client', priority: 'P0', props: obj({ kind: s, reason: z.enum(['network', 'server', 'timeout']), size_mb: num }) },
  drop_liked: { source: 'server', priority: 'P0', props: obj({ drop_id: id, author_id: id, drop_event_id: id.nullable().optional() }) },
  drop_unliked: { source: 'server', priority: 'P0', props: obj({ drop_id: id, author_id: id }) },
  drop_reply_sent: { source: 'server', priority: 'P0', props: obj({ drop_id: id, author_id: id, drop_event_id: id.nullable().optional(), reply_len: len }) },
  drop_deleted: { source: 'server', priority: 'P0', props: obj({ drop_id: id, drop_event_id: id.nullable().optional(), age_min: num }) },
  drop_event_created: { source: 'server', priority: 'P0', props: obj({ drop_event_id: id, hours: int, name_len: len, location_len: len }) },
  drop_event_create_failed: { source: 'client', priority: 'P0', props: obj({ reason: z.enum(['validation', 'server']) }) },
  drop_event_search_submitted: { source: 'client', priority: 'P0', props: obj({ query_len: len, results_count: int, from_suggestion: bool }) },
  drop_event_opened: { source: 'client', priority: 'P0', props: obj({ drop_event_id: id, source: s, drop_count: int, is_owner: bool }) },
  drop_event_drop_in_tapped: { source: 'client', priority: 'P0', props: obj({ drop_event_id: id, from: z.enum(['header', 'empty_state']) }) },
  drop_event_deleted: { source: 'server', priority: 'P0', props: obj({ drop_event_id: id, drop_count: int, age_hours: num }) },
  drop_event_ended: { source: 'server', priority: 'P0', props: obj({ drop_event_id: id, hours: int, drop_count: int, contributor_count: int, view_count: int }) },
  drop_expired: { source: 'server', priority: 'P0', props: obj({ drop_id: id, view_count: int, like_count: int }) },
  drops_people_expanded: { source: 'client', priority: 'P2', props: obj({ hidden_count: int }) },
  drop_event_search_cleared: { source: 'client', priority: 'P2', props: obj({}) },

  // Android handoff 27 Oct 2026, item 3 (D2: mentions, reshare, the profile ring) and item 9 (D1: the ...
  // sheet and reporting). `drop_id` is the segment id the person was on. Ids, counts and enums only:
  // never the report's details text, a name or a handle. The Android app sends every client event here
  // (ui/feature/drops/DropsTracking.kt) except `drop_mention_card_opened`, which belongs to the Messages card.
  drop_options_opened: { source: 'client', priority: 'P1', props: obj({ drop_id: id, in_event: bool, own_drop: bool }) },
  drop_options_action: { source: 'client', priority: 'P1', props: obj({ drop_id: id, action: z.enum(['view_profile', 'follow', 'unfollow', 'cancel_request', 'report', 'delete_drop', 'delete_event']) }) },
  drop_report_started: { source: 'client', priority: 'P1', props: obj({ drop_id: id, in_event: bool }) },
  drop_report_reason_selected: { source: 'client', priority: 'P1', props: obj({ drop_id: id, reason: z.enum(['spam', 'nudity', 'harassment', 'hate', 'violence', 'self_harm', 'child_safety', 'illegal_goods', 'misinformation', 'impersonation', 'ip', 'other']) }) },
  drop_report_abandoned: { source: 'client', priority: 'P1', props: obj({ drop_id: id, step: z.enum(['reason', 'details']), had_details: bool }) },
  drop_report_failed: { source: 'client', priority: 'P1', props: obj({ drop_id: id, error: z.enum(['offline', 'rate_limited', 'server']) }) },
  drop_reported: { source: 'server', priority: 'P1', props: obj({ drop_id: id, reason: s, has_details: bool, in_event: bool, already_reported: bool }) },
  drop_reshared: { source: 'server', priority: 'P1', props: obj({ drop_id: id, original_drop_id: id, original_author_id: id }) },
  drop_mention_card_opened: { source: 'client', priority: 'P1', props: obj({ drop_id: id, available: bool }) },
  drop_reshare_started: { source: 'client', priority: 'P1', props: obj({ drop_id: id }) },
  drop_reshare_discarded: { source: 'client', priority: 'P1', props: obj({ drop_id: id, edited: bool }) },
  drop_tag_chip_shown: { source: 'client', priority: 'P1', props: obj({ drop_id: id, target: z.enum(['mention', 'reshare']) }) },
  profile_photo_viewed: { source: 'client', priority: 'P1', props: obj({ self: bool, viewed_user_id: id }) },

  // ─── 7.5 Opinions - read section 5 before touching these ───────────────────
  // Never add author_id, the anonymous id, or any text to an Opinions event.
  opinions_tab_opened: { source: 'client', priority: 'P0', props: obj({ source: z.enum(['tab', 'notification', 'deep_link', 'search']) }) },
  opinion_topic_created: { source: 'server', priority: 'P0', props: obj({ topic_id: id, name_len: len, desc_len: len }) },
  opinion_topic_create_failed: { source: 'client', priority: 'P0', props: obj({ reason: z.enum(['exists', 'invalid_chars', 'name_too_long', 'desc_too_long', 'server']) }) },
  opinion_topic_viewed: { source: 'client', priority: 'P0', props: obj({ topic_id: id, source: s, opinion_count: int, is_owner: bool }) },
  opinion_composer_opened: { source: 'client', priority: 'P0', props: obj({ topic_id: id, entry: z.enum(['topic_card', 'thread']) }) },
  opinion_posted: { source: 'server', priority: 'P0', props: obj({ opinion_id: id, topic_id: id, length_bucket: lengthBucket, is_topic_owner: bool, is_first_opinion: bool }) },
  opinion_voted: { source: 'server', priority: 'P0', props: obj({ opinion_id: id, topic_id: id, vote: z.enum(['up', 'down', 'clear']), previous: z.enum(['up', 'down', 'none']) }) },
  opinion_viewed: { source: 'client', priority: 'P0', props: obj({ opinion_id: id, topic_id: id, position: int, surface: z.enum(['topic_preview', 'thread']) }) },
  opinion_shared: { source: 'client', priority: 'P0', props: obj({ topic_id: id, opinion_id: id.optional(), dest: z.enum(['external', 'copy_link']) }) },
  opinion_saved: { source: 'server', priority: 'P0', props: obj({ opinion_id: id, topic_id: id }) },
  opinion_unsaved: { source: 'server', priority: 'P0', props: obj({ opinion_id: id, topic_id: id }) },
  my_opinions_opened: { source: 'client', priority: 'P0', props: obj({ opinion_count: int }) },
  opinion_deleted: { source: 'server', priority: 'P1', props: obj({ opinion_id: id, topic_id: id }) },

  // ─── 7.6 Messages ──────────────────────────────────────────────────────────
  message_sent: { source: 'server', priority: 'P0', props: obj({ conversation_id: id, is_request: bool, has_media: bool, length_bucket: lengthBucket }) },
  message_request_accepted: { source: 'server', priority: 'P0', props: obj({ conversation_id: id }) },
  conversation_opened: { source: 'client', priority: 'P0', props: obj({ conversation_id: id, unread_count: int }) },

  // ─── 7.7 Web Network ───────────────────────────────────────────────────────
  // `top_category` feeds the admin's "Top Web Network categories" card
  // (admin spec 3): the category the search was classified into.
  wn_search_submitted: { source: 'server', priority: 'P0', props: obj({ query_id: id, query_len: len, has_media: z.enum(['none', 'link', 'image', 'video']), top_category: s.optional() }) },
  wn_insight_shown: { source: 'client', priority: 'P0', props: obj({ query_id: id, category_count: int }) },
  wn_guidance_shown: { source: 'client', priority: 'P0', props: obj({ query_id: id, step_count: int }) },
  wn_tool_impression: { source: 'client', priority: 'P0', props: obj({ tool_id: id, position: int, source: z.enum(['search', 'recommended', 'promoted']) }) },
  // `query_id` is how search-to-click rate is computed: a search counts as
  // clicked when any click carries its id (admin spec 3). Sent when
  // `source = 'search'`; absent otherwise, so it is optional.
  wn_tool_clicked: { source: 'client', priority: 'P0', props: obj({ tool_id: id, position: int, source: s, query_id: id.optional() }) },
  wn_tool_opened: { source: 'client', priority: 'P0', props: obj({ tool_id: id }) },
  wn_tool_uploaded: { source: 'server', priority: 'P0', props: obj({ tool_id: id, visibility: z.enum(['network', 'private']), size_mb: num }) },
  wn_collaboration_requested: { source: 'server', priority: 'P0', props: obj({ tool_id: id, target_user_id: id }) },
  wn_collaboration_accepted: { source: 'server', priority: 'P0', props: obj({ tool_id: id }) },
  wn_library_opened: { source: 'client', priority: 'P0', props: obj({ tool_id: id }) },

  // ─── 7.9 iOS surfaces ──────────────────────────────────────────────────────
  // Added 2026-11-04. Every one of these was already being sent by the shipped
  // iOS app and rejected here as `unknown_event`, so the data was thrown away
  // on arrival. Props are what the Swift call sites actually pass.
  camera_opened: { source: 'client', priority: 'P1', props: obj({ conversation_id: id }) },
  camera_captured: { source: 'client', priority: 'P1', props: obj({ conversation_id: id, kind: z.enum(['photo', 'video']), duration_bucket: s.optional() }) },
  media_permission_result: { source: 'client', priority: 'P1', props: obj({ permission: s, granted: bool }) },
  composer_plus_opened: { source: 'client', priority: 'P1', props: obj({ conversation_id: id }) },
  composer_option_tapped: { source: 'client', priority: 'P1', props: obj({ conversation_id: id, option: s, enabled: bool.optional() }) },
  poll_composer_closed: { source: 'client', priority: 'P1', props: obj({ outcome: s, option_count: int.optional(), sent: bool.optional() }) },
  voice_record_finished: { source: 'client', priority: 'P1', props: obj({ outcome: s, duration_bucket: s.optional(), locked: bool.optional() }) },
  message_actions_opened: { source: 'client', priority: 'P1', props: obj({ conversation_id: id, is_mine: bool.optional(), message_type: s.optional(), source: s.optional() }) },
  message_action_selected: { source: 'client', priority: 'P1', props: obj({ conversation_id: id, action: s }) },
  // `reason` here is an enum-ish code from MessageBlock.swift, never anything
  // the sender typed.
  message_blocked_private: { source: 'client', priority: 'P1', props: obj({ reason: s, source: s.optional() }) },
  private_list_locked_shown: { source: 'client', priority: 'P1', props: obj({ list: s }) },
  developer_consult_opened: { source: 'client', priority: 'P1', props: obj({ source: s }) },

  // Refer & User Fest (D1 of the pack).
  refer_hub_viewed: { source: 'client', priority: 'P1', props: obj({ joining_state: s, diwali_state: s }) },
  refer_page_viewed: { source: 'client', priority: 'P1', props: obj({ page: s }) },
  refer_link_shared: { source: 'client', priority: 'P1', props: obj({ page: s, method: s }) },
  refer_gifts_viewed: { source: 'client', priority: 'P1', props: obj({ page: s }) },
  refer_claim_started: { source: 'client', priority: 'P1', props: obj({ campaign: s }) },
  refer_gift_revealed: { source: 'client', priority: 'P1', props: obj({ campaign: s, gift_id: s }) },
  refer_claim_failed: { source: 'client', priority: 'P1', props: obj({ campaign: s, code: s }) },
  refer_invite_signup: { source: 'client', priority: 'P1', props: obj({ source: s }) },
  refer_invited_follow: { source: 'client', priority: 'P1', props: obj({}) },
  refer_gift_drawn: { source: 'server', priority: 'P1', props: obj({ campaign: s, gift_id: s, review: z.boolean() }) },

  // NOT catalogued here on purpose: corporate_view_opened, resume_uploaded,
  // resume_parse_succeeded, resume_parse_failed and zadran_query_sent are in
  // RETIRED_EVENTS. iOS still declares them in AnalyticsEvent.swift, but no
  // call site fires them, so nothing is lost. Reviving one means taking it out
  // of RETIRED_EVENTS first.

  // ─── 7.8 Global search ─────────────────────────────────────────────────────
  // `work` is gone from the tab enum: Jobs/Work was removed (section 12).
  search_page_opened: { source: 'client', priority: 'P1', props: obj({}) },
  global_search_submitted: { source: 'client', priority: 'P1', props: obj({ query_len: len, tab: z.enum(['posts', 'people', 'web_network', 'opinions', 'drop_events', 'all']) }) },
  search_tab_changed: { source: 'client', priority: 'P1', props: obj({ from_tab: s, to_tab: s }) },
  search_result_clicked: { source: 'client', priority: 'P1', props: obj({ tab: s, object_id: id, position: int }) },

  // ─── 7.9 Profile ───────────────────────────────────────────────────────────
  profile_viewed: { source: 'client', priority: 'P1', props: obj({ self: bool, viewed_user_id: id, source: s }) },
  // `photo_added` is true only on the transition from no photo to a photo.
  // It drives the admin's "Profile photo added" trigger AND the cancel
  // condition on the "Add a profile photo" automation, so a plain profile
  // save must not set it (admin spec 3).
  profile_updated: { source: 'server', priority: 'P1', props: obj({ fields: z.array(s).max(60), photo_added: bool.optional() }) },
  /**
   * Emitted ONCE per user, the first time the profile has both a photo and a
   * bio (admin spec 3). The funnel's "Completed profile" step and the
   * automation trigger of the same name both count distinct users, so a
   * repeat emission would inflate both.
   */
  profile_completed: { source: 'server', priority: 'P0', props: obj({}) },
  /** The admin's "Left Edit profile" trigger. `has_photo` is the screen state. */
  profile_edit_closed: { source: 'client', priority: 'P0', props: obj({ saved: bool, has_photo: bool }) },

  // ─── 7.10 Notifications - these feed the engine's reports ──────────────────
  // `source_id` is the campaign or automation id for types `campaign` and
  // `automation`, so the admin can count a single campaign's numbers
  // (admin spec 3). Absent for every other type.
  notification_created: { source: 'server', priority: 'P0', props: obj({ notification_id: id, type: s, category: z.enum(['exempt', 'capped_activity', 'capped_nudge', 'capped_reengage', 'transactional', 'inapp']), actor_is_bot: bool, source_id: id.optional() }) },
  // `is_test` marks a send triggered from the admin's Test button; every
  // report leaves those out, or one developer testing a campaign shows up as
  // delivery (admin spec 3).
  notification_sent: { source: 'server', priority: 'P0', props: obj({ notification_id: id, type: s, category: s, variant: z.enum(['A', 'B', 'grouped']), grouped_count: int.optional(), dry_run: bool, is_test: bool.optional(), source_id: id.optional() }) },
  // `disabled` is the reason when an admin has switched the type off (admin
  // spec 7.1). Without it in the enum, validation would DROP those events and
  // a switched-off type would look like it was simply never triggered.
  notification_suppressed: { source: 'server', priority: 'P0', props: obj({ notification_id: id, type: s, category: s, reason: z.enum(['daily_cap', 'nudge_cap', 'reengage_cap', 'cooldown', 'quiet_hours', 'user_pref', 'muted', 'blocked', 'self_action', 'internal_or_bot', 'object_deleted', 'no_device_token', 'duplicate', 'disabled']), source_id: id.optional() }) },
  notification_received: { source: 'client', priority: 'P0', props: obj({ notification_id: id, type: s }) },
  // In-app campaign prompts (lib/campaigns.ts), not push campaigns. Emitted
  // when someone taps one of a prompt's actions; the answer is the signal the
  // prompt exists to collect.
  campaign_action: { source: 'server', priority: 'P1', props: obj({ campaign_id: id, action_id: id }) },
  notification_opened: { source: 'client', priority: 'P0', props: obj({ notification_id: id, type: s, variant: s.optional(), channel: z.enum(['push', 'in_app']) }) },
  notification_settings_changed: { source: 'server', priority: 'P0', props: obj({ setting: s, value: z.union([bool, s]) }) },
  push_permission_prompted: { source: 'client', priority: 'P0', props: obj({}) },
  push_permission_result: { source: 'client', priority: 'P0', props: obj({ result: z.enum(['granted', 'denied']) }) },

  // ─── 7.11 Money and Developer Help ─────────────────────────────────────────
  paywall_viewed: { source: 'client', priority: 'P0', props: obj({ source: s, suggested_plan: s.optional() }) },
  subscription_started: { source: 'server', priority: 'P0', props: obj({ plan: s, amount: num, period: s }) },
  subscription_cancelled: { source: 'server', priority: 'P0', props: obj({ plan: s }) },
  devhelp_booking_started: { source: 'client', priority: 'P0', props: obj({}) },
  devhelp_booking_submitted: { source: 'server', priority: 'P0', props: obj({ booking_id: id, stack: s, has_screenshot: bool }) },
  devhelp_call_connected: { source: 'server', priority: 'P0', props: obj({ booking_id: id }) },
  devhelp_call_completed: { source: 'server', priority: 'P0', props: obj({ booking_id: id, duration_sec: num, amount: num }) },

  // ─── 7.12 Ads and creators ─────────────────────────────────────────────────
  ad_impression: { source: 'client', priority: 'P1', props: obj({ placement: z.enum(['feed', 'clips', 'wn_search', 'wn_tool_page', 'drops', 'opinions']), ad_id: id }) },
  ad_clicked: { source: 'client', priority: 'P1', props: obj({ placement: s, ad_id: id }) },
  tool_promoted: { source: 'server', priority: 'P1', props: obj({ tool_id: id, duration: num, spend: num }) },
  creator_eligibility_reached: { source: 'server', priority: 'P1', props: obj({ tier: s }) },
  payout_requested: { source: 'server', priority: 'P1', props: obj({ amount: num }) },

  // ─── 7.13 Safety ───────────────────────────────────────────────────────────
  report_submitted: { source: 'server', priority: 'P1', props: obj({ target_type: z.enum(['post', 'reply', 'user', 'message', 'drop', 'drop_event', 'opinion', 'opinion_topic']), reason: s }) },
  user_blocked: { source: 'server', priority: 'P1', props: obj({ target_user_id: id }) },
  user_unblocked: { source: 'server', priority: 'P1', props: obj({ target_user_id: id }) },

  // ─── 7.14 Later ────────────────────────────────────────────────────────────
  share_external: { source: 'client', priority: 'P2', props: obj({ object_type: s, dest: s }) },
  // Route pattern only - never ids or query strings (section 5.2).
  app_opened_from_deep_link: { source: 'client', priority: 'P2', props: obj({ path: s }) },
  api_error: { source: 'client', priority: 'P2', props: obj({ screen: s, code: s }) },

  // Settings & Privacy (Android handoff item 1, D1). Lengths, ids and enums only - never typed text.
  settings_opened: { source: 'client', priority: 'P1', props: obj({ source: s.optional() }) },
  settings_page_viewed: { source: 'client', priority: 'P1', props: obj({ page: s.optional() }) },
  settings_search_used: { source: 'client', priority: 'P1', props: obj({ query_length: len.optional(), results: len.optional(), opened_row: s.nullish() }) },
  setting_changed: { source: 'client', priority: 'P1', props: obj({ key: s, value: s.nullish(), from: s.optional(), scope: z.enum(['device', 'account']).optional() }) },
  setting_save_failed: { source: 'client', priority: 'P1', props: obj({ key: s, error: s.optional() }) },
  settings_v2_fallback: { source: 'client', priority: 'P1', props: obj({ status: int.optional() }) },
  privacy_checkup_started: { source: 'client', priority: 'P1', props: obj({ from: s.optional() }) },
  privacy_checkup_completed: { source: 'client', priority: 'P1', props: obj({ from: s.optional() }) },
  privacy_checkup_card_dismissed: { source: 'client', priority: 'P1', props: obj({}) },
} as const satisfies Record<string, EventDef>;

export type EventName = keyof typeof EVENTS;

export const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

export function isEventName(name: string): name is EventName {
  return Object.prototype.hasOwnProperty.call(EVENTS, name);
}

/**
 * Events a signed-out client may send (section 4.5). Everything else needs a
 * token, so an anonymous device cannot forge activity for a real account.
 */
export const SIGNED_OUT_ALLOWED: ReadonlySet<string> = new Set([
  'signup_started',
  'session_started',
  'session_ended',
  'app_opened_from_deep_link',
]);

/**
 * Removed features (section 12). Named rather than silently unknown so the
 * rejection counter can tell "an old app build is still sending Clubs events"
 * apart from "someone typo'd an event name".
 */
export const RETIRED_EVENTS: ReadonlySet<string> = new Set([
  'corporate_view_opened',
  'resume_uploaded',
  'resume_parse_succeeded',
  'resume_parse_failed',
  'zadran_query_sent',
  'job_viewed',
  'job_applied',
  'hot_application_purchased',
  'hot_job_purchased',
  'club_opened',
  'club_joined',
  'club_post_created',
]);

export type ValidationResult =
  | { ok: true; props: Record<string, unknown> }
  | { ok: false; reason: string };

/**
 * Validate one event's properties against the catalogue.
 *
 * Unknown keys are dropped rather than rejected: a newer app build sending an
 * extra field must not lose the whole event, and storing unvetted keys is how
 * free text ends up in the table (section 5).
 */
export function validateProps(name: EventName, props: unknown): ValidationResult {
  const def = EVENTS[name] as EventDef;
  const parsed = def.props.safeParse(props ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, reason: `invalid_props:${first?.path.join('.') || '?'}` };
  }
  return { ok: true, props: parsed.data as Record<string, unknown> };
}
