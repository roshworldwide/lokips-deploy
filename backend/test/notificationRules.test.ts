import { describe, expect, it } from 'vitest';
import {
  CAPPED_PER_DAY,
  NUDGES_PER_DAY,
  QUIET_END_HOUR,
  QUIET_START_HOUR,
  REENGAGE_PER_DAY,
  RULES,
  isCapped,
  writesInAppRow,
  type NotifyContext,
} from '../src/lib/notifications/rules.js';
import { istDate, istHour } from '../src/lib/notifications/engine.js';
import { templateTypes } from '../src/lib/notifications/render.js';

/**
 * The parts of "Lokips - Notifications v3" that can be checked without a
 * database: the rule table's own consistency, the IST boundaries, and the
 * structural half of the Opinions anonymity rule.
 *
 * The cap, concurrency, quiet-hours and grouping behaviours need real rows and
 * live in `notifications.test.ts`.
 */

const ctx = (over: Partial<NotifyContext> = {}): NotifyContext => ({
  recipientId: 'u_recipient',
  actorId: 'u_actor',
  objectId: 'obj_1',
  ids: {
    postId: 'p1', replyId: 'r1', topicId: 't1', opinionId: 'o1',
    conversationId: 'c1', toolId: 'tool1', dropId: 'd1', dropEventId: 'de1',
    bookingId: 'b1',
  },
  ...over,
});

const types = Object.keys(RULES);

describe('rule table', () => {
  /**
   * The two types whose words do NOT come from the deck.
   *
   * A campaign's and an automation's copy is written in the admin portal and
   * stored on their own row (admin spec 7.6), then passed to `notify()` as
   * `input.copy`. They are the one deliberate exception to "every rule has a
   * template", and listing them here is what keeps the rule below strict for
   * everything else — the alternative is deleting the check that a type
   * nobody wrote copy for can never be sent.
   */
  const COPY_FROM_CALLER = new Set(['campaign', 'automation']);

  it('covers every template in the deck, and defines nothing extra', () => {
    const tpl = new Set(templateTypes());
    const ruled = new Set(types);
    // A template with no rule can never be sent; a rule with no template
    // renders nothing. Either is a bug, so both directions are checked.
    expect([...tpl].filter((t) => !ruled.has(t))).toEqual([]);
    expect([...ruled].filter((t) => !tpl.has(t) && !COPY_FROM_CALLER.has(t))).toEqual([]);
  });

  it('keeps the caller-supplied types to exactly the two the spec names', () => {
    // So a third one cannot be added without someone deciding to.
    for (const t of COPY_FROM_CALLER) {
      expect(types, `${t} should still have a rule`).toContain(t);
      // Both are nudges: capped, push-only, governed by "reminders" (7.7).
      expect(RULES[t].category, t).toBe('capped_nudge');
      expect(RULES[t].pref, t).toBe('reminders');
    }
  });

  it('uses the config values the spec names', () => {
    expect(CAPPED_PER_DAY).toBe(5);
    expect(NUDGES_PER_DAY).toBe(2);
    expect(REENGAGE_PER_DAY).toBe(1);
    // 00:00-08:00, not v2's 22:00-08:00: Drops and Opinions peak before
    // midnight, so the old window silenced the app at its liveliest.
    expect(QUIET_START_HOUR).toBe(0);
    expect(QUIET_END_HOUR).toBe(8);
  });

  it('gives every type a deep link that opens a real screen', () => {
    // Section 8.2: "Every notification opens the exact screen where the thing
    // happened, never just the home screen."
    const bad = types
      .map((t) => ({ t, link: RULES[t].deepLink(ctx()) }))
      .filter((x) => !x.link.startsWith('lokips://') || x.link === 'lokips://')
      .map((x) => `${x.t}: ${x.link}`);
    expect(bad).toEqual([]);
  });

  it('puts every nudge and re-engagement type in the right category', () => {
    for (const t of types) {
      if (t.startsWith('nudge_')) expect(RULES[t].category, t).toBe('capped_nudge');
      if (t.startsWith('reengage_')) expect(RULES[t].category, t).toBe('capped_reengage');
      if (t.startsWith('tx_')) expect(RULES[t].category, t).toBe('transactional');
      if (t.startsWith('inapp_')) expect(RULES[t].category, t).toBe('inapp');
    }
  });

  it('never writes an in-app row for a nudge or re-engagement', () => {
    // Section 2.3: these are push-only. Suppressed means dropped, not saved
    // and shown later, which would turn a missed reminder into clutter.
    expect(writesInAppRow('capped_nudge')).toBe(false);
    expect(writesInAppRow('capped_reengage')).toBe(false);
    for (const c of ['exempt', 'capped_activity', 'transactional', 'inapp'] as const) {
      expect(writesInAppRow(c), c).toBe(true);
    }
  });

  it('counts only the three capped categories against the daily limit', () => {
    expect(isCapped('capped_activity')).toBe(true);
    expect(isCapped('capped_nudge')).toBe(true);
    expect(isCapped('capped_reengage')).toBe(true);
    // Exempt and transactional are never counted and never blocked (2.2).
    expect(isCapped('exempt')).toBe(false);
    expect(isCapped('transactional')).toBe(false);
    expect(isCapped('inapp')).toBe(false);
  });

  it('groups every exempt type the spec gives a group key for', () => {
    const EXPECTED: Record<string, string> = {
      post_like: 'like:post:p1',
      post_reply: 'reply:post:p1',
      post_repost: 'repost:post:p1',
      drop_like: 'like:drop:d1',
      drop_reply: 'reply:drop:d1',
      topic_opinion: 'opinion:topic:t1',
      new_follower: 'follow:u_recipient',
      message: 'dm:c1',
    };
    for (const [type, key] of Object.entries(EXPECTED)) {
      expect(RULES[type]?.groupKey?.(ctx()), type).toBe(key);
    }
  });

  it('leaves security notifications with no off switch', () => {
    // Section 2.8: "Security (tx_password_changed) cannot be turned off."
    expect(RULES.tx_password_changed.pref).toBeUndefined();
  });

  it('never caps or quiets a transactional type', () => {
    for (const t of types.filter((x) => x.startsWith('tx_'))) {
      expect(isCapped(RULES[t].category), t).toBe(false);
    }
  });

  it('flags the Drops types as unwired, and nothing else', () => {
    const unwired = types.filter((t) => RULES[t].unwired);
    // tx_drop_upload_failed is a local notification sent by the app itself.
    const notDrops = unwired.filter((t) => !t.includes('drop'));
    expect(notDrops).toEqual([]);
    expect(unwired.length).toBeGreaterThan(5);
  });
});

describe('Opinions anonymity (structural half of test 7)', () => {
  it('routes topic_opinion to the topic, never to a person', () => {
    const link = RULES.topic_opinion.deepLink(ctx());
    expect(link).toContain('opinions/topic/t1');
    // Nothing in the link may identify the author.
    expect(link).not.toContain('u_actor');
    expect(link).not.toContain('profile');
  });

  it('groups opinions by topic, so the key leaks nobody', () => {
    const key = RULES.topic_opinion.groupKey?.(ctx());
    expect(key).toBe('opinion:topic:t1');
    expect(key).not.toContain('u_actor');
    expect(key).not.toContain('o1');
  });

  it('keeps opinion notifications under the Opinions preference', () => {
    for (const t of ['topic_opinion', 'opinion_upvote_milestone', 'opinion_top', 'topic_milestone']) {
      expect(RULES[t].pref, t).toBe('opinions');
    }
  });
});

describe('IST boundaries', () => {
  /**
   * Test 5: the counter resets at 00:00 IST, not 00:00 UTC. IST is UTC+5:30
   * with no DST, so 18:30 UTC is already the next IST day - the exact case a
   * UTC-based reset gets wrong.
   */
  it('rolls the day at 00:00 IST, not UTC', () => {
    const justBefore = Date.parse('2026-03-01T18:29:00Z'); // 23:59 IST on 1 Mar
    const justAfter = Date.parse('2026-03-01T18:30:00Z'); // 00:00 IST on 2 Mar
    expect(istDate(justBefore)).toBe('2026-03-01');
    expect(istDate(justAfter)).toBe('2026-03-02');
  });

  it('reads the IST hour, not the UTC hour', () => {
    // 20:00 UTC is 01:30 IST - inside quiet hours even though UTC says 20:00.
    expect(istHour(Date.parse('2026-03-01T20:00:00Z'))).toBe(1);
    // 03:00 UTC is 08:30 IST - outside quiet hours.
    expect(istHour(Date.parse('2026-03-01T03:00:00Z'))).toBe(8);
  });

  it('treats 01:00 IST as quiet and 09:00 IST as open', () => {
    const quiet = istHour(Date.parse('2026-03-01T19:30:00Z')); // 01:00 IST
    const open = istHour(Date.parse('2026-03-01T03:30:00Z')); // 09:00 IST
    expect(quiet >= QUIET_START_HOUR && quiet < QUIET_END_HOUR).toBe(true);
    expect(open >= QUIET_START_HOUR && open < QUIET_END_HOUR).toBe(false);
  });
});
