/**
 * Bot-to-bot interaction rules (spec R8, §6.7): allowed, but only as
 * occasional random activity — never fixed pairs or repeating patterns.
 *
 * Pure functions over interaction history, so each rule is testable on its
 * own. The runner feeds them from bot_activity_log (published, dry_run and
 * pending_approval rows all count — a dry run must obey the same limits a live
 * night would, or it proves nothing).
 */
import { DAY } from './time.js';
import { weightedPick, type Rng } from './rng.js';

export type InteractionKind = 'reply' | 'like';

export interface Interaction {
  /** Bot user who acted. */
  actorUserId: string;
  /** Author of the post acted on. */
  targetUserId: string;
  kind: InteractionKind;
  targetIsBot: boolean;
  targetPostId: string;
  at: number;
}

export type BotToBotReason =
  | 'bot_share_cap'
  | 'bot_pair_reply_3d'
  | 'bot_pair_like_1d'
  | 'bot_reciprocal_24h'
  | 'bot_only_thread';

export interface BotToBotCheck {
  actorUserId: string;
  targetUserId: string;
  kind: InteractionKind;
  now: number;
  /** bot_settings.bot_to_bot_max_share (default 0.15). */
  maxShare: number;
  /** Everything the actor did in the last 7 days. */
  actorHistory: Interaction[];
  /** Everything the TARGET bot did in the last 24 hours. */
  targetHistory: Interaction[];
  /** Replies only: how many bot-to-bot replies the target post already has. */
  botToBotRepliesOnPost?: number;
}

/**
 * Rule 1, share cap: over any rolling 7 days, at most `maxShare` of a
 * persona's replies (and separately of its likes) may target bots. The check
 * includes the interaction being considered, so a persona with no history
 * cannot open with a bot target: (bots + 1) / (total + 1) must stay ≤ cap.
 */
export function withinShareCap(history: Interaction[], kind: InteractionKind, now: number, maxShare: number): boolean {
  const recent = history.filter((h) => h.kind === kind && now - h.at < 7 * DAY);
  const bots = recent.filter((h) => h.targetIsBot).length;
  return (bots + 1) / (recent.length + 1) <= maxShare + 1e-9;
}

/** Rules 1–4. Rule 5 (repeated style) runs on the generated text; 6–7 in selection. */
export function checkBotTarget(c: BotToBotCheck): { ok: true } | { ok: false; reason: BotToBotReason } {
  if (!withinShareCap(c.actorHistory, c.kind, c.now, c.maxShare)) return { ok: false, reason: 'bot_share_cap' };

  // Rule 2, no fixed pairs.
  const withTarget = c.actorHistory.filter((h) => h.targetUserId === c.targetUserId && h.kind === c.kind);
  if (c.kind === 'reply' && withTarget.some((h) => c.now - h.at < 3 * DAY)) return { ok: false, reason: 'bot_pair_reply_3d' };
  if (c.kind === 'like' && withTarget.some((h) => c.now - h.at < DAY)) return { ok: false, reason: 'bot_pair_like_1d' };

  // Rule 3, no reciprocal loops: B can't act on A within 24h of A acting on B.
  if (c.targetHistory.some((h) => h.targetUserId === c.actorUserId && c.now - h.at < DAY)) {
    return { ok: false, reason: 'bot_reciprocal_24h' };
  }

  // Rule 4, no bot-only threads: at most one bot-to-bot reply per thread. Bots
  // only ever reply to posts, never to replies, so the spec's second clause
  // (never answer a bot reply that was itself a reply to a bot) cannot arise.
  if (c.kind === 'reply' && (c.botToBotRepliesOnPost ?? 0) >= 1) return { ok: false, reason: 'bot_only_thread' };

  return { ok: true };
}

export interface Candidate {
  postId: string;
  authorId: string;
  authorIsBot: boolean;
  repliesCount: number;
}

/**
 * Rules 6 and 7 plus §6.5's weighting. Pick at random — never the single best
 * match, never a rotation — weighted toward real users' posts with few or no
 * replies. When an eligible real-user post exists, a bot post is chosen only
 * occasionally (with probability maxShare / 2); otherwise bots fill in.
 */
export function pickTarget<T extends Candidate>(
  rng: Rng,
  real: T[],
  bots: T[],
  maxShare: number,
): T | undefined {
  const weight = (c: Candidate) => 1 / (1 + Math.max(0, c.repliesCount));
  if (real.length && (!bots.length || rng.next() >= maxShare / 2)) return weightedPick(rng, real, weight);
  if (bots.length) return weightedPick(rng, bots, weight);
  return undefined;
}
