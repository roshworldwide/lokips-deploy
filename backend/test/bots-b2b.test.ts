import { describe, expect, it } from 'vitest';
import { checkBotTarget, pickTarget, withinShareCap, type Interaction } from '../src/bots/botToBot.js';
import { seededRng } from '../src/bots/rng.js';
import { DAY, HOUR } from '../src/bots/time.js';

const NOW = Date.UTC(2026, 8, 25, 15, 0);
const A = 'usr_botA';
const B = 'usr_botB';

function hist(n: number, opts: Partial<Interaction> = {}): Interaction[] {
  return Array.from({ length: n }, (_, i) => ({
    actorUserId: A,
    targetUserId: `usr_real${i}`,
    kind: 'reply',
    targetIsBot: false,
    targetPostId: `pst_${i}`,
    at: NOW - HOUR * (i + 1),
    ...opts,
  }));
}

describe('§6.7 rule 1 — share cap', () => {
  it('a persona with no history cannot open with a bot target', () => {
    expect(withinShareCap([], 'reply', NOW, 0.15)).toBe(false);
  });
  it('allows the first bot reply once enough real replies exist (1/7 ≈ 14.3%)', () => {
    expect(withinShareCap(hist(5), 'reply', NOW, 0.15)).toBe(false); // 1/6 = 16.7%
    expect(withinShareCap(hist(6), 'reply', NOW, 0.15)).toBe(true); // 1/7 = 14.3%
  });
  it('holds the rolling 7-day share at or below 15%', () => {
    const h = [...hist(17), ...hist(3, { targetIsBot: true, targetUserId: B })]; // 3/20 already = 15%
    expect(withinShareCap(h, 'reply', NOW, 0.15)).toBe(false); // 4/21 = 19%
  });
  it('counts replies and likes separately', () => {
    const likes = hist(20, { kind: 'like' });
    expect(withinShareCap(likes, 'reply', NOW, 0.15)).toBe(false);
    expect(withinShareCap(likes, 'like', NOW, 0.15)).toBe(true);
  });
  it('forgets interactions older than 7 days', () => {
    const old = hist(10, { targetIsBot: true, at: NOW - 8 * DAY });
    expect(withinShareCap([...old, ...hist(6)], 'reply', NOW, 0.15)).toBe(true);
  });
});

const base = { actorUserId: A, targetUserId: B, now: NOW, maxShare: 0.15, targetHistory: [] as Interaction[] };
const roomy = hist(40); // plenty of real interactions, so the share cap never decides

describe('§6.7 rules 2–4', () => {
  it('rule 2: replies to the same bot at most once every 3 days', () => {
    const h = [...roomy, { ...hist(1, { targetUserId: B, targetIsBot: true })[0], at: NOW - 2 * DAY }];
    expect(checkBotTarget({ ...base, kind: 'reply', actorHistory: h })).toEqual({ ok: false, reason: 'bot_pair_reply_3d' });
    const older = [...roomy, { ...hist(1, { targetUserId: B, targetIsBot: true })[0], at: NOW - 3 * DAY - 1 }];
    expect(checkBotTarget({ ...base, kind: 'reply', actorHistory: older })).toEqual({ ok: true });
  });
  it("rule 2: likes the same bot's posts at most once a day", () => {
    const likes = hist(40, { kind: 'like' });
    const h = [...likes, { ...hist(1, { kind: 'like', targetUserId: B, targetIsBot: true })[0], at: NOW - 20 * HOUR }];
    expect(checkBotTarget({ ...base, kind: 'like', actorHistory: h })).toEqual({ ok: false, reason: 'bot_pair_like_1d' });
  });
  it('rule 3: no reciprocal interaction within 24h', () => {
    const theirs: Interaction[] = [{ actorUserId: B, targetUserId: A, kind: 'like', targetIsBot: true, targetPostId: 'p', at: NOW - 5 * HOUR }];
    expect(checkBotTarget({ ...base, kind: 'reply', actorHistory: roomy, targetHistory: theirs })).toEqual({ ok: false, reason: 'bot_reciprocal_24h' });
    const stale = [{ ...theirs[0], at: NOW - 25 * HOUR }];
    expect(checkBotTarget({ ...base, kind: 'reply', actorHistory: roomy, targetHistory: stale })).toEqual({ ok: true });
  });
  it('rule 4: a thread holds at most one bot-to-bot reply', () => {
    expect(checkBotTarget({ ...base, kind: 'reply', actorHistory: roomy, botToBotRepliesOnPost: 1 })).toEqual({ ok: false, reason: 'bot_only_thread' });
    expect(checkBotTarget({ ...base, kind: 'reply', actorHistory: roomy, botToBotRepliesOnPost: 0 })).toEqual({ ok: true });
  });
});

describe('§6.7 rules 6–7 — random, real users first', () => {
  const real = Array.from({ length: 5 }, (_, i) => ({ postId: `r${i}`, authorId: `u${i}`, authorIsBot: false, repliesCount: i }));
  const bots = [{ postId: 'b0', authorId: B, authorIsBot: true, repliesCount: 0 }];

  it('prefers real users, taking a bot only occasionally (≈ maxShare/2)', () => {
    const rng = seededRng(42);
    let botPicks = 0;
    for (let i = 0; i < 4000; i++) if (pickTarget(rng, real, bots, 0.15)?.authorIsBot) botPicks++;
    expect(botPicks / 4000).toBeGreaterThan(0.04);
    expect(botPicks / 4000).toBeLessThan(0.11);
  });
  it('is random, never a rotation or the single best match', () => {
    const rng = seededRng(7);
    const picks = new Set(Array.from({ length: 200 }, () => pickTarget(rng, real, [], 0.15)!.postId));
    expect(picks.size).toBe(5);
  });
  it('weights toward posts with fewer replies', () => {
    const rng = seededRng(9);
    const n = { r0: 0, r4: 0 } as Record<string, number>;
    for (let i = 0; i < 5000; i++) {
      const p = pickTarget(rng, real, [], 0.15)!.postId;
      if (p in n) n[p]++;
    }
    expect(n.r0).toBeGreaterThan(n.r4 * 3);
  });
  it('falls back to bots only when no real post is eligible', () => {
    expect(pickTarget(seededRng(1), [], bots, 0.15)?.postId).toBe('b0');
    expect(pickTarget(seededRng(1), [], [], 0.15)).toBeUndefined();
  });
});
