/**
 * Every event name in the Lokips tracking spec, verbatim.
 *
 * The spec's first implementation rule is that all three clients use the same
 * exact snake_case names — "Do not invent LikeClicked on Android and
 * post_liked on iOS". This list is the web half of that contract and must stay
 * character-for-character identical to `AnalyticsEvent` in
 * `ios/LokipsiOS/Core/Analytics/AnalyticsEvent.swift`.
 *
 * `as const` plus the `AnalyticsEventName` union makes a typo a type error
 * rather than a silently-misnamed event that shows up as its own row in the
 * dashboard three weeks later.
 */
export const ANALYTICS_EVENTS = {
  p0: [
    // 3. AUTH
    'signup_started', 'signup_completed', 'login_succeeded', 'login_failed',
    'otp_sent', 'otp_verified', 'otp_failed', 'password_reset_requested',
    'password_reset_completed', 'onboarding_interests_saved',
    'onboarding_follows_saved', 'session_started', 'session_ended',
    // 4. SOCIAL FEED
    'feed_viewed', 'feed_refreshed', 'post_created', 'post_viewed',
    'post_liked', 'post_unliked', 'reply_created', 'post_shared',
    'user_followed', 'user_unfollowed',
    // 5. VIDEOS
    'video_started', 'video_watched_3s', 'video_completed', 'video_liked',
    'video_swiped',
    // 6. WEB NETWORK
    'wn_search_submitted', 'wn_insight_shown', 'wn_guidance_shown',
    'wn_tool_impression', 'wn_tool_clicked', 'wn_tool_opened',
    'wn_tool_uploaded', 'wn_collaboration_requested',
    'wn_collaboration_accepted', 'wn_library_opened',
    // 7. NOTIFICATIONS
    'notification_received', 'notification_opened',
    // 8. MONEY
    'paywall_viewed', 'subscription_started', 'subscription_cancelled',
    'devhelp_booking_started', 'devhelp_booking_submitted',
    'devhelp_call_connected', 'devhelp_call_completed',
  ],
  p1: [
    // 9. GLOBAL SEARCH
    'search_page_opened', 'global_search_submitted', 'search_tab_changed',
    'search_result_clicked',
    // 10. PROFILE & CORPORATE VIEW
    'profile_viewed', 'corporate_view_opened', 'resume_uploaded',
    'resume_parse_succeeded', 'resume_parse_failed', 'zadran_query_sent',
    // 11. JOBS, CLUBS, ADS, CREATOR
    'job_viewed', 'job_applied', 'hot_application_purchased',
    'hot_job_purchased', 'club_opened', 'club_joined', 'club_post_created',
    'ad_impression', 'ad_clicked', 'tool_promoted',
    'creator_eligibility_reached', 'payout_requested',
  ],
  p2: [
    // 12. LATER
    'report_submitted', 'user_blocked', 'share_external',
    'app_opened_from_deep_link', 'api_error',
  ],
} as const;

export type AnalyticsEventName =
  | (typeof ANALYTICS_EVENTS.p0)[number]
  | (typeof ANALYTICS_EVENTS.p1)[number]
  | (typeof ANALYTICS_EVENTS.p2)[number];

export const ALL_ANALYTICS_EVENTS: readonly AnalyticsEventName[] = [
  ...ANALYTICS_EVENTS.p0,
  ...ANALYTICS_EVENTS.p1,
  ...ANALYTICS_EVENTS.p2,
];

export function priorityOf(name: AnalyticsEventName): 'p0' | 'p1' | 'p2' {
  if ((ANALYTICS_EVENTS.p0 as readonly string[]).includes(name)) return 'p0';
  if ((ANALYTICS_EVENTS.p1 as readonly string[]).includes(name)) return 'p1';
  return 'p2';
}
