import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ALL_ANALYTICS_EVENTS, ANALYTICS_EVENTS, priorityOf } from './events';
import {
  track, trackOnce, identify, isInternalAccount,
  startSession, endSession, __analyticsInternals,
} from './analytics';

/**
 * The spec transcribed by hand, deliberately duplicated rather than derived
 * from `ANALYTICS_EVENTS`: a test that reads the same list it checks proves
 * only that the list equals itself. Must stay identical to the iOS
 * transcription in AnalyticsSpecTests.swift.
 */
const SPEC_P0 = [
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
];
const SPEC_P1 = [
  'search_page_opened', 'global_search_submitted', 'search_tab_changed',
  'search_result_clicked',
  'profile_viewed', 'corporate_view_opened', 'resume_uploaded',
  'resume_parse_succeeded', 'resume_parse_failed', 'zadran_query_sent',
  'club_opened', 'club_joined', 'club_post_created',
  'ad_impression', 'ad_clicked', 'tool_promoted',
  'creator_eligibility_reached', 'payout_requested',
];
const SPEC_P2 = [
  'report_submitted', 'user_blocked', 'share_external',
  'app_opened_from_deep_link', 'api_error',
];

describe('event catalogue matches the spec', () => {
  it('contains every spec event', () => {
    const missing = [...SPEC_P0, ...SPEC_P1, ...SPEC_P2]
      .filter((e) => !(ALL_ANALYTICS_EVENTS as readonly string[]).includes(e));
    expect(missing).toEqual([]);
  });

  it('contains nothing beyond the spec', () => {
    const all = new Set([...SPEC_P0, ...SPEC_P1, ...SPEC_P2]);
    const extra = ALL_ANALYTICS_EVENTS.filter((e) => !all.has(e));
    expect(extra).toEqual([]);
  });

  it('classifies priorities as the spec does', () => {
    for (const e of SPEC_P0) expect(priorityOf(e as never)).toBe('p0');
    for (const e of SPEC_P1) expect(priorityOf(e as never)).toBe('p1');
    for (const e of SPEC_P2) expect(priorityOf(e as never)).toBe('p2');
  });

  it('has the counts the spec has', () => {
    expect(ANALYTICS_EVENTS.p0.length).toBe(47);
    // 18, not the original 22: job_viewed / job_applied /
    // hot_application_purchased / hot_job_purchased retired with the Work
    // section (12 Sep 2026). iOS AnalyticsEvent + AnalyticsSpecTests match.
    expect(ANALYTICS_EVENTS.p1.length).toBe(18);
    expect(ANALYTICS_EVENTS.p2.length).toBe(5);
    expect(ALL_ANALYTICS_EVENTS.length).toBe(70);
  });

  it('uses snake_case only — the rule that keeps the three clients aligned', () => {
    for (const e of ALL_ANALYTICS_EVENTS) {
      expect(e).toBe(e.toLowerCase());
      expect(e).not.toMatch(/[ -]/);
    }
  });
});

describe('tracker behaviour', () => {
  beforeEach(() => {
    __analyticsInternals().reset();
    vi.stubGlobal('crypto', { randomUUID: () => 'test-session' });
  });

  it('attaches the global properties to every event', () => {
    identify({ userId: 'usr_1', accountType: 'individual', plan: 'portfolio', isInternal: false });
    track('post_liked', { post_id: 'pst_1' });
    const [e] = __analyticsInternals().getQueue();
    expect(e.properties.user_id).toBe('usr_1');
    expect(e.properties.account_type).toBe('individual');
    expect(e.properties.plan).toBe('portfolio');
    expect(e.properties.platform).toBe('web');
    expect(e.properties.is_internal).toBe(false);
    expect(e.properties.timestamp).toBeTypeOf('number');
    expect(e.properties.post_id).toBe('pst_1');
  });

  it('never sends the properties the spec forbids', () => {
    track('login_failed', {
      method: 'email', password: 'hunter2', otp: '123456',
      token: 'eyJ', message: 'the whole DM',
    });
    const [e] = __analyticsInternals().getQueue();
    expect(e.properties.method).toBe('email');
    for (const k of ['password', 'otp', 'token', 'message']) {
      expect(e.properties[k]).toBeUndefined();
    }
  });

  it('fires an impression once per id however often it re-renders', () => {
    for (let i = 0; i < 5; i++) trackOnce('post_viewed', 'pst_1', { post_id: 'pst_1' });
    trackOnce('post_viewed', 'pst_2', { post_id: 'pst_2' });
    expect(__analyticsInternals().getQueue()).toHaveLength(2);
  });

  it('scopes dedupe per event, not globally', () => {
    trackOnce('post_viewed', 'id_1');
    trackOnce('wn_tool_impression', 'id_1');
    expect(__analyticsInternals().getQueue()).toHaveLength(2);
  });

  it('ignores endSession when no session is open', () => {
    // A tab can fire visibilitychange before anything started; ending there
    // reported a session that never began.
    endSession();
    expect(__analyticsInternals().getQueue()).toHaveLength(0);
  });

  it('does not start a second session for one visit', () => {
    startSession('cold');
    startSession('cold');
    const started = __analyticsInternals().getQueue().filter((e) => e.event === 'session_started');
    expect(started).toHaveLength(1);
  });

  it('reports a duration when the session ends', () => {
    startSession('notif');
    endSession();
    const q = __analyticsInternals().getQueue();
    expect(q.find((e) => e.event === 'session_started')?.properties.source).toBe('notif');
    expect(q.find((e) => e.event === 'session_ended')?.properties.duration_sec).toBeTypeOf('number');
  });

  it('caps the queue so a missing endpoint cannot grow it forever', () => {
    for (let i = 0; i < 600; i++) track('post_liked', { post_id: `p${i}` });
    const q = __analyticsInternals().getQueue();
    expect(q.length).toBeLessThanOrEqual(500);
    expect(q[q.length - 1].properties.post_id).toBe('p599');
  });
});

describe('is_internal', () => {
  it('flags staff and seeded accounts', () => {
    expect(isInternalAccount(null, 'qa_reviewer')).toBe(true);
    expect(isInternalAccount(null, 'QAcheck801373')).toBe(true);
    expect(isInternalAccount('someone@lokips.com', 'bob')).toBe(true);
    expect(isInternalAccount('real@gmail.com', 'bob')).toBe(false);
    expect(isInternalAccount(null, null)).toBe(false);
  });
});
