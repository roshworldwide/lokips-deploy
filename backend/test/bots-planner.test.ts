import { describe, expect, it } from 'vitest';
import { planPersonaNight, type PersonaPlanInput, type PersonaPlan } from '../src/bots/planner.js';
import { cryptoRng, seededRng } from '../src/bots/rng.js';
import { activeWindow, istSecondOfDay, istTimeOnDate, MINUTE } from '../src/bots/time.js';

const DATE = '2026-09-25';
const full: PersonaPlanInput = {
  runDate: DATE,
  activeStart: '18:00',
  activeEnd: '23:59',
  posts: 15,
  replies: 20,
  likes: 30,
  minGapPostMinutes: 12,
  minGapAnyMinutes: 3,
};
const cricket: PersonaPlanInput = { ...full, posts: 5, replies: 10, likes: 20 };
const win = activeWindow(DATE, '18:00', '23:59');

function assertValid(plan: PersonaPlan, input: PersonaPlanInput) {
  const count = (a: string) => plan.actions.filter((x) => x.action === a).length;
  expect(count('post')).toBe(input.posts);
  expect(count('reply')).toBe(input.replies);
  expect(count('like')).toBe(input.likes);
  expect(plan.dropped).toEqual({ post: 0, reply: 0, like: 0 });

  const times = plan.actions.map((a) => a.dueAt);
  for (const t of times) {
    expect(t).toBeGreaterThanOrEqual(win.start);
    expect(t).toBeLessThanOrEqual(win.end);
  }
  const sorted = [...plan.actions].sort((a, b) => a.dueAt - b.dueAt);
  for (let i = 1; i < sorted.length; i++) expect(sorted[i].dueAt - sorted[i - 1].dueAt).toBeGreaterThanOrEqual(input.minGapAnyMinutes * MINUTE - 1);
  const posts = sorted.filter((a) => a.action === 'post');
  for (let i = 1; i < posts.length; i++) expect(posts[i].dueAt - posts[i - 1].dueAt).toBeGreaterThanOrEqual(input.minGapPostMinutes * MINUTE - 1);

  expect(plan.quiet.length).toBeGreaterThanOrEqual(1);
  expect(plan.quiet.length).toBeLessThanOrEqual(2);
  for (const q of plan.quiet) {
    expect(q.end - q.start).toBeGreaterThanOrEqual(20 * MINUTE - 1);
    expect(q.end - q.start).toBeLessThanOrEqual(40 * MINUTE + 1);
    for (const t of times) expect(t <= q.start + 1 || t >= q.end - 1).toBe(true);
  }
}

describe('§6.2 schedule planner', () => {
  it('fills the full 15/20/30 quota inside 18:00–23:59 IST with every gap and quiet stretch respected', () => {
    assertValid(planPersonaNight(full, seededRng(1)), full);
  });

  it('fills the cricket 5/10/20 quota', () => {
    assertValid(planPersonaNight(cricket, seededRng(2)), cricket);
  });

  it('never jams: 300 random nights all valid', () => {
    for (let seed = 1; seed <= 300; seed++) assertValid(planPersonaNight(full, seededRng(seed * 7919)), full);
  });

  it('uses random seconds, not round minutes', () => {
    const plan = planPersonaNight(full, seededRng(3));
    const withSeconds = plan.actions.filter((a) => a.dueAt % MINUTE !== 0).length;
    expect(withSeconds).toBeGreaterThan(plan.actions.length * 0.9);
  });

  it('two consecutive nights differ and share no time (production randomness, as planNight wires it)', () => {
    const sec = (p: PersonaPlan) => p.actions.map((x) => istSecondOfDay(x.dueAt));
    for (let i = 0; i < 50; i++) {
      const a = planPersonaNight(full, cryptoRng);
      // planNight passes last night's seconds-of-day. Without them, two independent
      // nights of 65 actions share a second ~18% of the time (birthday effect).
      const b = planPersonaNight({ ...full, runDate: '2026-09-26', avoidSecondsOfDay: new Set(sec(a)) }, cryptoRng);
      expect(sec(a)).not.toEqual(sec(b));
      expect(sec(b).filter((s) => new Set(sec(a)).has(s))).toEqual([]);
    }
  });

  it("never reuses a second-of-day from last night, even when forced to redraw", () => {
    const first = planPersonaNight(full, seededRng(11));
    const avoid = new Set(first.actions.map((a) => istSecondOfDay(a.dueAt)));
    // Same seed again would reproduce the same seconds — the planner must redraw.
    const second = planPersonaNight({ ...full, avoidSecondsOfDay: avoid }, seededRng(11));
    expect(second.actions.some((a) => avoid.has(istSecondOfDay(a.dueAt)))).toBe(false);
  });

  it('planning late only schedules after notBefore (no backlog burst)', () => {
    const notBefore = istTimeOnDate(DATE, '21:10');
    const plan = planPersonaNight({ ...full, notBefore }, seededRng(5));
    expect(plan.actions.every((a) => a.dueAt >= notBefore)).toBe(true);
    // Less than three hours left: some quota won't fit, and that is reported rather than crammed in.
    const dropped = plan.dropped.post + plan.dropped.reply + plan.dropped.like;
    expect(plan.actions.length + dropped).toBe(65);
  });

  it('lets clusters happen (some actions only a few minutes apart)', () => {
    const plan = planPersonaNight(full, seededRng(8));
    const sorted = plan.actions.map((a) => a.dueAt).sort((a, b) => a - b);
    const tight = sorted.slice(1).filter((t, i) => t - sorted[i] < 5 * MINUTE).length;
    expect(tight).toBeGreaterThan(5);
  });
});
