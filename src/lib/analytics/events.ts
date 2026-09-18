export const ANALYTICS_EVENTS = {
  p0: [
    'signup_started', 'signup_completed', 'login_succeeded', 'login_failed',
    'otp_sent', 'otp_verified', 'otp_failed', 'password_reset_requested',
    'password_reset_completed', 'onboarding_interests_saved',
    'onboarding_follows_saved', 'session_started', 'session_ended',
    'feed_viewed', 'feed_refreshed', 'post_created', 'post_viewed',
    'post_liked', 'post_unliked', 'reply_created', 'post_shared',
    'user_followed', 'user_unfollowed',
    'video_started', 'video_watched_3s', 'video_completed', 'video_liked',
    'video_swiped',
    'wn_search_submitted', 'wn_insight_shown', 'wn_guidance_shown',
    'wn_tool_impression', 'wn_tool_clicked', 'wn_tool_opened',
    'wn_tool_uploaded', 'wn_collaboration_requested',
    'wn_collaboration_accepted', 'wn_library_opened',
    'notification_received', 'notification_opened',
    'paywall_viewed', 'subscription_started', 'subscription_cancelled',
    'devhelp_booking_started', 'devhelp_booking_submitted',
    'devhelp_call_connected', 'devhelp_call_completed',
  ],
  p1: [
    'search_page_opened', 'global_search_submitted', 'search_tab_changed',
    'search_result_clicked',
    'profile_viewed', 'corporate_view_opened', 'resume_uploaded',
    'resume_parse_succeeded', 'resume_parse_failed', 'zadran_query_sent',
    'club_opened', 'club_joined', 'club_post_created',
    'ad_impression', 'ad_clicked', 'tool_promoted',
    'creator_eligibility_reached', 'payout_requested',
  ],
  p2: [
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
