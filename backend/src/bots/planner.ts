/**
 * Random daily schedule (spec §6.2). Decides only WHEN each persona acts
 * tonight; what it posts is decided at run time from the freshest sources.
 *
 * Placement uses the spacing transform rather than draw-and-reject: draw n
 * uniform points in [0, L - (n-1)·gap], sort, and shift the i-th by i·gap.
 * That yields a uniformly random arrangement that satisfies the minimum gap
 * by construction. Draw-and-reject jams at these densities — a full persona
 * is 65 actions three minutes apart in as little as 279 usable minutes, about
 * 70% packing, right at the 1-D random-parking limit — so it would randomly
 * fail to place the last few actions of a night.
 */
import { getDb, withSessionLock } from '../db.js';
import { makeId } from '../lib/paginate.js';
import { activeWindow, istDate, istSecondOfDay, istTimeOnDate, MINUTE, previousIstDate } from './time.js';
import { cryptoRng, intBetween, shuffle, uniform, type Rng } from './rng.js';

export type BotAction = 'post' | 'reply' | 'like';

export interface PersonaPlanInput {
  runDate: string;
  activeStart: string;
  activeEnd: string;
  posts: number;
  replies: number;
  likes: number;
  minGapPostMinutes: number;
  minGapAnyMinutes: number;
  /** Planning after the window opened: nothing before this instant (no backlog burst). */
  notBefore?: number;
  /** IST seconds-of-day used by this persona last night — never reused (§6.2.5). */
  avoidSecondsOfDay?: ReadonlySet<number>;
}

export interface PlannedAction {
  action: BotAction;
  dueAt: number;
}

export interface Interval {
  start: number;
  end: number;
}

export interface PersonaPlan {
  actions: PlannedAction[];
  quiet: Interval[];
  /** Quota that could not fit tonight (only when planning late or quotas exceed the window). */
  dropped: Record<BotAction, number>;
}

/** Remove the open interval (cut.start, cut.end) from each segment. */
function subtract(segs: Interval[], cut: Interval): Interval[] {
  const out: Interval[] = [];
  for (const s of segs) {
    if (cut.end <= s.start || cut.start >= s.end) {
      out.push(s);
      continue;
    }
    if (cut.start > s.start) out.push({ start: s.start, end: cut.start });
    if (cut.end < s.end) out.push({ start: cut.end, end: s.end });
  }
  return out;
}

const totalLength = (segs: Interval[]) => segs.reduce((a, s) => a + (s.end - s.start), 0);

/** Position along the concatenated segments → wall-clock instant. Monotone. */
function toWallClock(segs: Interval[], x: number): number {
  let rem = x;
  for (const s of segs) {
    const len = s.end - s.start;
    if (rem <= len) return s.start + rem;
    rem -= len;
  }
  const last = segs[segs.length - 1];
  return last.end;
}

/** n points in [0, L], sorted, pairwise ≥ gap apart; null if they cannot fit. */
function spaced(rng: Rng, n: number, length: number, gap: number): number[] | null {
  if (n <= 0) return [];
  const slack = length - (n - 1) * gap;
  if (slack < 0) return null;
  const u = Array.from({ length: n }, () => rng.next() * slack).sort((a, b) => a - b);
  return u.map((v, i) => v + i * gap);
}

/** How many points of pairwise gap `gap` fit on a timeline of `length`. */
const capacity = (length: number, gap: number) => (length < 0 ? 0 : Math.floor(length / gap) + 1);

/** 1–2 quiet stretches of 20–40 minutes, non-overlapping, inside the window. */
function drawQuietStretches(rng: Rng, win: Interval): Interval[] {
  const want = intBetween(rng, 1, 2);
  const out: Interval[] = [];
  for (let attempt = 0; out.length < want && attempt < 50; attempt++) {
    const len = uniform(rng, 20 * MINUTE, 40 * MINUTE);
    if (win.end - win.start <= len) break;
    const start = uniform(rng, win.start, win.end - len);
    const q = { start, end: start + len };
    if (out.every((o) => q.end <= o.start || q.start >= o.end)) out.push(q);
  }
  return out.sort((a, b) => a.start - b.start);
}

function planOnce(rng: Rng, input: PersonaPlanInput, withQuiet: boolean): PersonaPlan {
  const base = activeWindow(input.runDate, input.activeStart, input.activeEnd);
  const win = { start: Math.max(base.start, input.notBefore ?? -Infinity), end: base.end };
  const dropped: Record<BotAction, number> = { post: 0, reply: 0, like: 0 };
  if (win.end - win.start < MINUTE) {
    return { actions: [], quiet: [], dropped: { post: input.posts, reply: input.replies, like: input.likes } };
  }

  const gapAny = Math.max(0, input.minGapAnyMinutes) * MINUTE;
  const gapPost = Math.max(input.minGapPostMinutes * MINUTE, gapAny);

  const quiet = withQuiet ? drawQuietStretches(rng, win) : [];
  let usable: Interval[] = [win];
  for (const q of quiet) usable = subtract(usable, q);
  const usableLen = totalLength(usable);

  // Posts first, with their own larger gap.
  const nPosts = Math.min(input.posts, capacity(usableLen, gapPost));
  dropped.post = input.posts - nPosts;
  const postPos = spaced(rng, nPosts, usableLen, gapPost) ?? [];
  const postTimes = postPos.map((x) => toWallClock(usable, x));

  // Replies and likes fill what is left, at least gapAny from every post and
  // from each other: carve (p - gapAny, p + gapAny) around each post.
  let free = usable;
  for (const p of postTimes) free = subtract(free, { start: p - gapAny, end: p + gapAny });
  const freeLen = totalLength(free);
  const wantRest = input.replies + input.likes;
  const nRest = Math.min(wantRest, capacity(freeLen, gapAny));
  // Shed likes before replies when the night is short.
  const cut = wantRest - nRest;
  dropped.like = Math.min(input.likes, cut);
  dropped.reply = cut - dropped.like;
  const nReplies = input.replies - dropped.reply;
  const nLikes = input.likes - dropped.like;
  const restPos = spaced(rng, nRest, freeLen, gapAny) ?? [];
  const kinds = shuffle(rng, [
    ...Array<BotAction>(nReplies).fill('reply'),
    ...Array<BotAction>(nLikes).fill('like'),
  ]);

  const actions: PlannedAction[] = [
    ...postTimes.map((dueAt) => ({ action: 'post' as const, dueAt: Math.round(dueAt) })),
    ...restPos.map((x, i) => ({ action: kinds[i], dueAt: Math.round(toWallClock(free, x)) })),
  ].sort((a, b) => a.dueAt - b.dueAt);

  return { actions, quiet, dropped };
}

/**
 * Plan one persona's night. Retries with a fresh draw if any time lands on a
 * second already used last night, and gives up the quiet stretches before it
 * gives up any quota.
 */
export function planPersonaNight(input: PersonaPlanInput, rng: Rng = cryptoRng): PersonaPlan {
  const total = (p: PersonaPlan) => p.dropped.post + p.dropped.reply + p.dropped.like;
  let best: PersonaPlan | null = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    let plan = planOnce(rng, input, true);
    if (total(plan) > 0) {
      const noQuiet = planOnce(rng, input, false);
      if (total(noQuiet) < total(plan)) plan = noQuiet;
    }
    const avoid = input.avoidSecondsOfDay;
    const reused = avoid ? plan.actions.some((a) => avoid.has(istSecondOfDay(a.dueAt))) : false;
    if (!reused) return plan;
    best = plan;
  }
  return best!;
}

// ─── Database side ──────────────────────────────────────────────────────────

/**
 * The day is planned just after midnight IST, before any persona's active
 * window opens (08:00 by default). The spec's 17:45 (§3) only fitted its
 * original 18:00–23:59 window.
 */
export const PLAN_AT_IST = '00:05';
const PLANNER_LOCK_KEY = 7_424_0924;

export interface PlanNightSummary {
  runDate: string;
  planned: { personaId: string; personaName: string; count: number; dropped: Record<BotAction, number> }[];
  alreadyPlanned: number;
  skipped?: 'too_early' | 'locked';
}

interface PlannerPersonaRow {
  id: string;
  persona_name: string;
  posts_per_day: number;
  replies_per_day: number;
  likes_per_day: number;
  active_start_ist: string;
  active_end_ist: string;
  min_gap_post_minutes: number;
  min_gap_any_minutes: number;
}

/**
 * Create tonight's bot_schedule rows for every active persona that has none.
 * Idempotent and safe across instances (advisory lock + per-persona check).
 */
export async function planNight(
  opts: { now?: number; runDate?: string; rng?: Rng; force?: boolean } = {},
): Promise<PlanNightSummary> {
  const now = opts.now ?? Date.now();
  const runDate = opts.runDate ?? istDate(now);
  const summary: PlanNightSummary = { runDate, planned: [], alreadyPlanned: 0 };
  if (!opts.force && now < istTimeOnDate(runDate, PLAN_AT_IST)) return { ...summary, skipped: 'too_early' };

  const res = await withSessionLock(PLANNER_LOCK_KEY, async () => {
    const db = getDb();
    const personas = await db
      .prepare(
        `SELECT id, persona_name, posts_per_day, replies_per_day, likes_per_day, active_start_ist,
                active_end_ist, min_gap_post_minutes, min_gap_any_minutes
           FROM bot_personas WHERE is_active = 1 ORDER BY persona_name`,
      )
      .all<PlannerPersonaRow>();
    for (const p of personas) {
      const existing = await db
        .prepare('SELECT COUNT(*) AS c FROM bot_schedule WHERE persona_id = ? AND run_date = ?')
        .get<{ c: number }>(p.id, runDate);
      if ((existing?.c ?? 0) > 0) {
        summary.alreadyPlanned += 1;
        continue;
      }
      const prev = await db
        .prepare('SELECT due_at FROM bot_schedule WHERE persona_id = ? AND run_date = ?')
        .all<{ due_at: number }>(p.id, previousIstDate(runDate));
      const win = activeWindow(runDate, p.active_start_ist, p.active_end_ist);
      const plan = planPersonaNight(
        {
          runDate,
          activeStart: p.active_start_ist,
          activeEnd: p.active_end_ist,
          posts: p.posts_per_day,
          replies: p.replies_per_day,
          likes: p.likes_per_day,
          minGapPostMinutes: p.min_gap_post_minutes,
          minGapAnyMinutes: p.min_gap_any_minutes,
          notBefore: now > win.start ? now + 2 * MINUTE : undefined,
          avoidSecondsOfDay: new Set(prev.map((r) => istSecondOfDay(r.due_at))),
        },
        opts.rng ?? cryptoRng,
      );
      await db.transaction(async () => {
        const ins = db.prepare(
          'INSERT INTO bot_schedule (id, persona_id, run_date, action, due_at) VALUES (?, ?, ?, ?, ?)',
        );
        for (const a of plan.actions) await ins.run(makeId('bsc'), p.id, runDate, a.action, a.dueAt);
      })();
      summary.planned.push({ personaId: p.id, personaName: p.persona_name, count: plan.actions.length, dropped: plan.dropped });
    }
    await db
      .prepare(
        `INSERT INTO bot_day_state (run_date, planned_at) VALUES (?, ?)
         ON CONFLICT (run_date) DO UPDATE SET planned_at = EXCLUDED.planned_at`,
      )
      .run(runDate, now);
  });
  if (!res.ran) return { ...summary, skipped: 'locked' };
  return summary;
}
