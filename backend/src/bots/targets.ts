/**
 * Reply and like targets (spec §6.5). A candidate post must be:
 *  - created in the last 6 hours, public (no club, author not private), live,
 *    by an active author, with no block in either direction, and short
 *    enough to be labelled whole (≤ LABEL_TEXT_MAX characters);
 *  - one this persona hasn't replied to (or liked), by an author it hasn't
 *    replied to in 24 hours;
 *  - under the per-post bot reply / like caps, by an author under the daily
 *    bot-interaction cap — counted over a ROLLING 24 hours, not the IST
 *    calendar day, which would let a fifth interaction land at 00:00 on a
 *    user who took four at 23:40;
 *  - inside the persona's reply_scope, clean on moderation, not distress, not
 *    an identity question, not communal; political posts only for news and
 *    politics personas (and never liked — a like reads as endorsement);
 *  - if by another bot, cleared by every §6.7 rule.
 * Then one is drawn at random, weighted toward real users with few replies.
 *
 * Labels are cached per post and keyed to a hash of its content, so an edited
 * post is labelled again before anyone acts on it.
 */
import { createHash } from 'node:crypto';
import { getDb } from '../db.js';
import { authorActiveSql, publishedSql } from '../routes/posts.routes.js';
import { checkBotTarget, pickTarget, type Interaction, type InteractionKind } from './botToBot.js';
import type { BotLlm, TokenLedger } from './llm.js';
import { selectModel } from './llm.js';
import { LABEL_SCHEMA, LABEL_SYSTEM, labelUserPrompt, normalizeScope, type LabelOutput } from './prompts.js';
import type { Rng } from './rng.js';
import { ACTED, writeLog, type BotSettings, type Persona } from './store.js';
import { DAY, HOUR } from './time.js';

export const CANDIDATE_WINDOW_MS = 6 * HOUR;
/** Posts longer than this are never targeted: labels must see the whole text. */
export const LABEL_TEXT_MAX = 1200;
/** Posts per labelling call, and calls per pick (cost bound). */
const LABEL_BATCH = 25;
const MAX_LABEL_CALLS = 3;
/** Stop labelling once this many eligible real-user candidates exist. */
const ENOUGH_CANDIDATES = 8;

/** Personas that skip political posts entirely (§7.3). */
const APOLITICAL_KINDS = new Set(['cricket', 'market', 'business', 'startup']);

export interface TargetPost {
  id: string;
  authorId: string;
  authorUsername: string;
  authorIsBot: boolean;
  content: string;
  createdAt: number;
  repliesCount: number;
  threadId: string | null;
  isThreadHead: boolean;
}

export interface PostLabels {
  topics: string[];
  isPolitical: boolean;
  distress: boolean;
  identityQuestion: boolean;
  communal: boolean;
  moderationFlagged: boolean;
  /** Skip topics (from any persona) the post is about. */
  sensitive: string[];
}

export type NoTarget = { reason: 'no_target' };

interface CandRow {
  id: string;
  user_id: string;
  username: string;
  is_bot: number;
  content: string;
  created_at: number;
  replies_count: number;
  thread_id: string | null;
  is_thread_head: number;
}

/** What a label was computed on: the text AND the vocabulary it was asked about. */
export const contentSha = (text: string, vocab: Vocab) =>
  createHash('sha256').update(`${text}\u0000${vocab.topics.join('|')}\u0000${vocab.sensitive.join('|')}`).digest('hex');

export interface Vocab {
  topics: string[];
  sensitive: string[];
}

async function candidates(persona: Persona, kind: InteractionKind, now: number): Promise<CandRow[]> {
  return getDb()
    .prepare(
      `SELECT p.id, p.user_id, u.username, u.is_bot, p.content, p.created_at, p.replies_count, p.thread_id, p.is_thread_head
         FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.created_at > ? AND p.created_at <= ? AND p.deleted_at IS NULL AND p.club_id IS NULL
          AND ${publishedSql('p')} AND ${authorActiveSql('p')}
          AND u.is_private = 0 AND u.deleted_at IS NULL
          AND p.user_id <> ?
          AND length(trim(p.content)) > 0 AND length(p.content) <= ${LABEL_TEXT_MAX}
          ${kind === 'reply' ? "AND p.reply_permission = 'everyone'" : ''}
          AND NOT EXISTS (SELECT 1 FROM user_blocks b
                           WHERE (b.blocker_id = p.user_id AND b.blocked_id = ?)
                              OR (b.blocker_id = ? AND b.blocked_id = p.user_id))
        ORDER BY p.created_at DESC
        LIMIT 300`,
    )
    .all<CandRow>(now - CANDIDATE_WINDOW_MS, now, persona.userId, persona.userId, persona.userId);
}

/** Cached labels that still match the post's current text and today's vocabulary. */
async function cachedLabels(posts: CandRow[], vocab: Vocab): Promise<Map<string, PostLabels>> {
  const out = new Map<string, PostLabels>();
  if (!posts.length) return out;
  const rows = await getDb()
    .prepare('SELECT * FROM bot_post_labels WHERE post_id = ANY(?)')
    .all<Record<string, unknown>>(posts.map((p) => p.id));
  const sha = new Map(posts.map((p) => [p.id, contentSha(p.content, vocab)]));
  for (const r of rows) {
    if (r.content_sha !== sha.get(r.post_id as string)) continue; // edited since → relabel
    out.set(r.post_id as string, {
      topics: JSON.parse((r.topics_json as string) ?? '[]'),
      isPolitical: r.is_political === 1,
      distress: r.distress === 1,
      identityQuestion: r.identity_question === 1,
      communal: r.communal === 1,
      moderationFlagged: r.moderation_flagged === 1,
      sensitive: JSON.parse((r.sensitive_json as string) ?? '[]'),
    });
  }
  return out;
}

/**
 * Label one batch: one cheap-model call plus one moderation call. Posts go in
 * as JSON under opaque refs; a ref answered twice, or not at all, leaves that
 * post unlabelled (and so ineligible) rather than trusting either answer.
 */
async function labelBatch(
  posts: CandRow[],
  vocab: Vocab,
  llm: BotLlm,
  ledger: TokenLedger | undefined,
  persona: Persona,
  kind: InteractionKind,
  now: number,
): Promise<Map<string, PostLabels>> {
  const db = getDb();
  const out = new Map<string, PostLabels>();
  const refs = posts.map((p, i) => ({ ref: `p${i + 1}`, post: p }));
  const res = await llm.json<LabelOutput>({
    model: selectModel(),
    system: LABEL_SYSTEM,
    user: labelUserPrompt(vocab.topics, vocab.sensitive, refs.map((r) => ({ ref: r.ref, text: r.post.content }))),
    schemaName: 'post_labels',
    schema: LABEL_SCHEMA,
    maxTokens: 2500,
  });
  ledger?.add(res.usage);
  const mod = await llm.moderate(posts.map((p) => p.content));
  const seen = new Map<string, number>();
  for (const l of res.data.labels) seen.set(l.ref, (seen.get(l.ref) ?? 0) + 1);
  const byRef = new Map(res.data.labels.filter((l) => seen.get(l.ref) === 1).map((l) => [l.ref, l]));

  for (let i = 0; i < refs.length; i++) {
    const { ref, post: p } = refs[i];
    const l = byRef.get(ref);
    if (!l) continue;
    const labels: PostLabels = {
      topics: l.topics.map(normalizeScope),
      isPolitical: l.is_political,
      distress: l.distress,
      identityQuestion: l.identity_question,
      communal: l.communal,
      moderationFlagged: mod[i]?.flagged ?? false,
      // Only names from the vocabulary count; anything else the model invents is dropped.
      sensitive: (l.sensitive ?? []).map((x) => x.trim().toLowerCase()).filter((x) => vocab.sensitive.includes(x)),
    };
    out.set(p.id, labels);
    await db
      .prepare(
        `INSERT INTO bot_post_labels (post_id, content_sha, topics_json, is_political, distress, identity_question, communal, moderation_flagged, sensitive_json, model, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (post_id) DO UPDATE SET content_sha = EXCLUDED.content_sha, topics_json = EXCLUDED.topics_json,
           is_political = EXCLUDED.is_political, distress = EXCLUDED.distress, identity_question = EXCLUDED.identity_question,
           communal = EXCLUDED.communal, moderation_flagged = EXCLUDED.moderation_flagged, sensitive_json = EXCLUDED.sensitive_json,
           model = EXCLUDED.model, created_at = EXCLUDED.created_at`,
      )
      .run(p.id, contentSha(p.content, vocab), JSON.stringify(labels.topics), +labels.isPolitical, +labels.distress, +labels.identityQuestion, +labels.communal, +labels.moderationFlagged, JSON.stringify(labels.sensitive), res.usage.model, now);
    // §7.2 / R10: surface each distress post and identity question to the team, once per version.
    if (labels.distress || labels.identityQuestion) {
      await writeLog({
        personaId: persona.id,
        scheduleId: null,
        action: kind,
        status: 'skipped',
        rejectReason: labels.distress ? 'distress' : 'identity_question',
        targetPostId: p.id,
        targetAuthorId: p.user_id,
        targetIsBot: p.is_bot === 1,
        createdAt: now,
      });
    }
  }
  return out;
}

async function history(actorUserId: string, since: number): Promise<Interaction[]> {
  const rows = await getDb()
    .prepare(
      `SELECT l.action, l.target_author_id, l.target_is_bot, l.target_post_id, l.created_at
         FROM bot_activity_log l JOIN bot_personas bp ON bp.id = l.persona_id
        WHERE bp.user_id = ? AND l.action IN ('reply','like') AND l.status IN ${ACTED}
          AND l.created_at > ? AND l.target_author_id IS NOT NULL`,
    )
    .all<{ action: InteractionKind; target_author_id: string; target_is_bot: number; target_post_id: string; created_at: number }>(
      actorUserId,
      since,
    );
  return rows.map((r) => ({
    actorUserId,
    targetUserId: r.target_author_id,
    kind: r.action,
    targetIsBot: r.target_is_bot === 1,
    targetPostId: r.target_post_id,
    at: r.created_at,
  }));
}

/** The labeller's vocabulary: every persona's reply_scope topics and skip_topics. */
export async function labelVocab(): Promise<Vocab> {
  const rows = await getDb()
    .prepare('SELECT reply_scope_json, skip_topics_json FROM bot_personas')
    .all<{ reply_scope_json: string; skip_topics_json: string }>();
  const topics = new Set<string>();
  const sensitive = new Set<string>();
  for (const r of rows) {
    for (const s of JSON.parse(r.reply_scope_json ?? '[]') as string[]) topics.add(normalizeScope(s));
    for (const s of JSON.parse(r.skip_topics_json ?? '[]') as string[]) sensitive.add(s.trim().toLowerCase());
  }
  return { topics: [...topics].sort(), sensitive: [...sensitive].sort() };
}

type Pick = TargetPost & { postId: string };

export async function findTarget(args: {
  persona: Persona;
  kind: InteractionKind;
  settings: BotSettings;
  now: number;
  llm: BotLlm;
  ledger?: TokenLedger;
  rng: Rng;
}): Promise<{ target: TargetPost; labels: PostLabels } | NoTarget> {
  const { persona, kind, settings, now } = args;
  const db = getDb();
  const rows = await candidates(persona, kind, now);
  if (!rows.length) return { reason: 'no_target' };

  const mine = await history(persona.userId, now - 7 * DAY);
  const repliedPosts = new Set(mine.filter((h) => h.kind === 'reply').map((h) => h.targetPostId));
  const likedPosts = new Set(mine.filter((h) => h.kind === 'like').map((h) => h.targetPostId));
  const repliedAuthors24h = new Set(mine.filter((h) => h.kind === 'reply' && now - h.at < DAY).map((h) => h.targetUserId));

  const ids = rows.map((r) => r.id);
  const authorIds = [...new Set(rows.map((r) => r.user_id))];
  const perPost = await db
    .prepare(
      `SELECT target_post_id, action, COUNT(*) AS c,
              SUM(CASE WHEN target_is_bot = 1 THEN 1 ELSE 0 END) AS to_bot
         FROM bot_activity_log WHERE target_post_id = ANY(?) AND status IN ${ACTED} AND action IN ('reply','like')
        GROUP BY target_post_id, action`,
    )
    .all<{ target_post_id: string; action: string; c: number; to_bot: number }>(ids);
  const count = (postId: string, action: string) => perPost.find((r) => r.target_post_id === postId && r.action === action)?.c ?? 0;
  const perAuthor24h = await db
    .prepare(
      `SELECT target_author_id, COUNT(*) AS c FROM bot_activity_log
        WHERE target_author_id = ANY(?) AND status IN ${ACTED} AND action IN ('reply','like') AND created_at > ?
        GROUP BY target_author_id`,
    )
    .all<{ target_author_id: string; c: number }>(authorIds, now - DAY);
  const alreadyLiked =
    kind === 'like'
      ? new Set(
          (await db.prepare('SELECT post_id FROM post_likes WHERE user_id = ? AND post_id = ANY(?)').all<{ post_id: string }>(persona.userId, ids)).map(
            (r) => r.post_id,
          ),
        )
      : new Set<string>();

  const eligible = rows.filter((r) => {
    if (kind === 'reply' && (repliedPosts.has(r.id) || repliedAuthors24h.has(r.user_id))) return false;
    if (kind === 'like' && (likedPosts.has(r.id) || alreadyLiked.has(r.id))) return false;
    const cap = kind === 'reply' ? settings.maxBotRepliesPerPost : settings.maxBotLikesPerPost;
    if (count(r.id, kind) >= cap) return false;
    const recent = perAuthor24h.find((a) => a.target_author_id === r.user_id)?.c ?? 0;
    return recent < settings.maxBotInteractionsPerUserDay;
  });
  if (!eligible.length) return { reason: 'no_target' };

  const scope = new Set(persona.replyScope.map(normalizeScope));
  const skips = new Set(persona.skipTopics.map((s) => s.trim().toLowerCase()));
  const vocab = await labelVocab();
  const real: Pick[] = [];
  const bots: Pick[] = [];
  const labels = await cachedLabels(eligible, vocab);

  const consider = async (batch: CandRow[]) => {
    for (const r of batch) {
      const l = labels.get(r.id);
      if (!l || l.moderationFlagged || l.distress || l.identityQuestion || l.communal) continue;
      if (!l.topics.some((t) => scope.has(t))) continue;
      if (l.sensitive.some((t) => skips.has(t))) continue; // §7.9 — for likes as well as replies
      if (l.isPolitical && (APOLITICAL_KINDS.has(persona.kind) || kind === 'like')) continue;
      const t: Pick = {
        id: r.id,
        postId: r.id,
        authorId: r.user_id,
        authorUsername: r.username,
        authorIsBot: r.is_bot === 1,
        content: r.content,
        createdAt: r.created_at,
        repliesCount: r.replies_count,
        threadId: r.thread_id,
        isThreadHead: r.is_thread_head === 1,
      };
      if (!t.authorIsBot) {
        real.push(t);
        continue;
      }
      const verdict = checkBotTarget({
        actorUserId: persona.userId,
        targetUserId: r.user_id,
        kind,
        now,
        maxShare: settings.botToBotMaxShare,
        actorHistory: mine,
        targetHistory: await history(r.user_id, now - DAY),
        botToBotRepliesOnPost: perPost.find((x) => x.target_post_id === r.id && x.action === 'reply')?.to_bot ?? 0,
      });
      if (verdict.ok) bots.push(t);
    }
  };

  // Everything already labelled (free), across the whole window…
  await consider(eligible.filter((r) => labels.has(r.id)));
  // …then label new posts, newest first, in bounded batches until there is enough to choose from.
  const unlabelled = eligible.filter((r) => !labels.has(r.id));
  if (unlabelled.length) {
    for (let call = 0; call < MAX_LABEL_CALLS && unlabelled.length && real.length < ENOUGH_CANDIDATES; call++) {
      const batch = unlabelled.splice(0, LABEL_BATCH);
      for (const [id, l] of await labelBatch(batch, vocab, args.llm, args.ledger, persona, kind, now)) labels.set(id, l);
      await consider(batch);
    }
  }

  const picked = pickTarget(args.rng, real, bots, settings.botToBotMaxShare);
  if (!picked) return { reason: 'no_target' };
  const { postId: _postId, ...target } = picked;
  return { target, labels: labels.get(target.id)! };
}

/** Up to three earlier posts in the target's thread, oldest first (§6.5). */
export async function threadParents(t: TargetPost): Promise<string[]> {
  if (!t.threadId || t.isThreadHead) return [];
  const rows = await getDb()
    .prepare(
      `SELECT content FROM posts
        WHERE (thread_id = ? OR id = ?) AND id <> ? AND created_at <= ? AND deleted_at IS NULL
        ORDER BY created_at DESC LIMIT 3`,
    )
    .all<{ content: string }>(t.threadId, t.threadId, t.id, t.createdAt);
  return rows.map((r) => r.content).reverse();
}
