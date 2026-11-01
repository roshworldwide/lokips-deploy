import { describe, expect, it } from 'vitest';
import {
  EVENTS,
  EVENT_NAMES,
  RETIRED_EVENTS,
  SIGNED_OUT_ALLOWED,
  isEventName,
  validateProps,
  type EventDef,
  type EventName,
} from '../src/lib/analytics/catalogue.js';

/**
 * Catalogue tests for "Lokips - Event Tracking v3". No database: these check
 * the shape of the contract itself, which is where the expensive mistakes
 * live. The write-path tests (section 11.1) need Postgres and live in
 * `tracking.test.ts`.
 *
 * The privacy assertions are the important ones. Section 5 forbids storing any
 * text a user typed, and section 3 forbids ever attaching an identity to an
 * Opinions event. Both are checkable from the schemas alone, and a test that
 * fails the moment someone adds `text` to an event is worth more than a
 * comment asking them not to.
 */

const defOf = (n: EventName) => EVENTS[n] as EventDef;

describe('event catalogue', () => {
  it('has every event the spec names, and no duplicates', () => {
    expect(EVENT_NAMES.length).toBeGreaterThan(100);
    expect(new Set(EVENT_NAMES).size).toBe(EVENT_NAMES.length);
  });

  it('uses snake_case names only (section 10: one name across all platforms)', () => {
    const bad = EVENT_NAMES.filter((n) => !/^[a-z][a-z0-9_]*$/.test(n));
    expect(bad).toEqual([]);
  });

  it('marks every event as exactly one of server or client', () => {
    const bad = EVENT_NAMES.filter((n) => !['server', 'client'].includes(defOf(n).source));
    expect(bad).toEqual([]);
  });

  it('never lists a removed feature as a live event', () => {
    const resurrected = [...RETIRED_EVENTS].filter((n) => isEventName(n));
    expect(resurrected).toEqual([]);
  });

  it('keeps the signed-out allowlist to events that are actually client-sent', () => {
    for (const n of SIGNED_OUT_ALLOWED) {
      expect(isEventName(n)).toBe(true);
      expect(defOf(n as EventName).source).toBe('client');
    }
  });

  // Jobs/Work is gone (section 12), including the `work` tab value.
  it('drops the work tab from global search', () => {
    const r = validateProps('global_search_submitted', { query_len: 3, tab: 'work' });
    expect(r.ok).toBe(false);
  });
});

describe('privacy rules (section 5)', () => {
  // Property names that would mean free text had been stored. `*_len` and
  // `length_bucket` are the sanctioned alternatives.
  const FORBIDDEN = [
    'text', 'body', 'content', 'message', 'caption', 'query', 'snippet',
    'name', 'title', 'description', 'desc', 'bio', 'handle', 'username', 'email', 'phone',
    'password', 'otp', 'token', 'card',
  ];

  it('no event accepts a property that would carry user text', () => {
    const offenders: string[] = [];
    for (const n of EVENT_NAMES) {
      const shape = (defOf(n).props as unknown as { shape?: Record<string, unknown> }).shape ?? {};
      for (const key of Object.keys(shape)) {
        // `query_len`, `name_len`, `desc_len`, `reply_len` are lengths, not text.
        if (key.endsWith('_len') || key === 'length_bucket') continue;
        if (FORBIDDEN.includes(key)) offenders.push(`${n}.${key}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  /**
   * Section 3: an Opinions event may carry the acting user (in the envelope,
   * not props) and nothing else that identifies anyone. No author id, no
   * anonymous `opnion…` handle, no text.
   */
  it('no Opinions event can carry an author or an anonymous id', () => {
    const opinionEvents = EVENT_NAMES.filter((n) => n.startsWith('opinion') || n === 'my_opinions_opened');
    expect(opinionEvents.length).toBeGreaterThan(5);
    const offenders: string[] = [];
    for (const n of opinionEvents) {
      const shape = (defOf(n).props as unknown as { shape?: Record<string, unknown> }).shape ?? {};
      for (const key of Object.keys(shape)) {
        if (/author|user_id|anonymous|opinion_handle|avatar/.test(key)) offenders.push(`${n}.${key}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('opinion_posted records a length bucket, never the opinion itself', () => {
    const ok = validateProps('opinion_posted', {
      opinion_id: 'opn_1', topic_id: 'top_1',
      length_bucket: '50_280', is_topic_owner: false, is_first_opinion: true,
    });
    expect(ok.ok).toBe(true);
    // An attempt to smuggle the text through is stripped, not stored.
    const smuggled = validateProps('opinion_posted', {
      opinion_id: 'opn_1', topic_id: 'top_1', length_bucket: '50_280',
      is_topic_owner: false, is_first_opinion: true, text: 'what I really think',
    });
    expect(smuggled.ok).toBe(true);
    if (smuggled.ok) expect(smuggled.props).not.toHaveProperty('text');
  });

  it('message_sent carries a conversation id and no message text', () => {
    const r = validateProps('message_sent', {
      conversation_id: 'c1', is_request: false, has_media: false,
      length_bucket: 'under_50', body: 'hello there',
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.props).not.toHaveProperty('body');
      expect(r.props.conversation_id).toBe('c1');
    }
  });

  it('search records a length, never the query', () => {
    const r = validateProps('wn_search_submitted', {
      query_id: 'q1', query_len: 12, has_media: 'none', query: 'how to build an app',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.props).not.toHaveProperty('query');
  });
});

describe('property validation (section 4.6)', () => {
  it('rejects a value outside an enum', () => {
    expect(validateProps('post_created', {
      post_id: 'p1', type: 'carousel', is_thread: false, hashtag_count: 0, mention_count: 0,
    }).ok).toBe(false);
  });

  it('rejects a missing required property', () => {
    expect(validateProps('post_liked', { post_id: 'p1' }).ok).toBe(false);
  });

  it('strips unknown keys rather than discarding the event', () => {
    const r = validateProps('post_liked', { post_id: 'p1', author_id: 'u1', junk: 'x' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r.props).sort()).toEqual(['author_id', 'post_id']);
  });

  it('caps strings at 200 characters', () => {
    expect(validateProps('login_failed', { method: 'x'.repeat(201), reason: 'other' }).ok).toBe(false);
  });
});

describe('Drops', () => {
  /**
   * These events were catalogued before Drops existed here, so the names and
   * shapes were agreed up front and nobody invented `dropPosted` later.
   *
   * The seven write paths `drops.routes.ts` actually has are wired
   * (2026-10-30), and the Android app now sends every client event
   * (2026-11-01: the viewer, the tray, the composer, the ... sheet, reporting,
   * mentions and reshare — `ui/feature/drops/DropsTracking.kt`). What is still
   * flagged is what nothing emits yet: `drop_reported`, `drop_reshared`,
   * `drop_event_ended` and `drop_expired` (server) and
   * `drop_mention_card_opened` (the Messages card).
   *
   * The flag is not decoration. Every Drops number in the admin portal (spec
   * section 5) reads these events, and `lib/adminSummaries.ts` reads the
   * `drops` tables directly precisely because the event stream was empty.
   */
  const WIRED_DROP_EVENTS = new Set([
    // Server events, emitted at their write paths in `drops.routes.ts`.
    'drop_posted',
    'drop_liked',
    'drop_unliked',
    'drop_reply_sent',
    'drop_deleted',
    'drop_event_created',
    'drop_event_deleted',
    // A client event the apps send when the Drops tab closes — it needs
    // nothing from this backend. It is the admin's "Left Drops" trigger.
    'drops_closed',
    // Client events the Android app sends (DropsTracking.kt).
    'drops_tab_opened',
    'drops_people_expanded',
    'drop_ring_opened',
    'drop_viewed',
    'drop_composer_opened',
    'drop_media_selected',
    'drop_media_rejected',
    'drop_upload_failed',
    'drop_event_create_failed',
    'drop_event_search_submitted',
    'drop_event_search_cleared',
    'drop_event_opened',
    'drop_event_drop_in_tapped',
    'drop_options_opened',
    'drop_options_action',
    'drop_report_started',
    'drop_report_reason_selected',
    'drop_report_abandoned',
    'drop_report_failed',
    'drop_reshare_started',
    'drop_reshare_discarded',
    'drop_tag_chip_shown',
  ]);

  it('is catalogued but marked unwired, with a reason', () => {
    const drops = EVENT_NAMES.filter(
      (n) => n.startsWith('drop') && !WIRED_DROP_EVENTS.has(n),
    );
    expect(drops.sort()).toEqual([
      'drop_event_ended',
      'drop_expired',
      'drop_mention_card_opened',
      'drop_reported',
      'drop_reshared',
    ]);
    for (const n of drops) {
      expect(defOf(n).unwired, `${n} should be flagged unwired`).toBeTruthy();
    }
  });

  it('has no unwired flag on the drop events that do not need one', () => {
    for (const n of WIRED_DROP_EVENTS) {
      expect(defOf(n).unwired, `${n} is wired and should not be flagged`).toBeFalsy();
    }
  });

  it('is the only thing flagged unwired', () => {
    const unwired = EVENT_NAMES.filter((n) => defOf(n).unwired);
    expect(unwired.every((n) => n.startsWith('drop'))).toBe(true);
  });

  it('takes what the Android viewer, report flow and reshare send, and keeps the details text out', () => {
    expect(validateProps('drop_options_action', { drop_id: 'd1', action: 'cancel_request' }).ok).toBe(true);
    expect(validateProps('drop_options_action', { drop_id: 'd1', action: 'block' }).ok).toBe(false);
    expect(validateProps('drop_report_reason_selected', { drop_id: 'd1', reason: 'self_harm' }).ok).toBe(true);
    expect(validateProps('drop_report_failed', { drop_id: 'd1', error: 'rate_limited' }).ok).toBe(true);
    const abandoned = validateProps('drop_report_abandoned', {
      drop_id: 'd1', step: 'details', had_details: true, details: 'what the reporter typed',
    });
    expect(abandoned.ok).toBe(true);
    if (abandoned.ok) expect(abandoned.props).not.toHaveProperty('details');
    expect(validateProps('drop_viewed', {
      drop_id: 'd1', author_id: 'u1', ring_type: 'person', drop_event_id: null, kind: 'video',
      watch_ms: 4200, completed: false, exit: 'tap_next', position: 0,
    }).ok).toBe(true);
    expect(validateProps('drop_tag_chip_shown', { drop_id: 'd1', target: 'reshare' }).ok).toBe(true);
    expect(validateProps('profile_photo_viewed', { self: false, viewed_user_id: 'u2' }).ok).toBe(true);
  });
});
