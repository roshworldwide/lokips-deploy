/**
 * Typed access to the bot tables. Rows keep the codebase's storage
 * conventions (0/1 integers, *_json text); this module is the one place they
 * become booleans and arrays.
 */
import { getDb } from '../db.js';
import { makeId } from '../lib/paginate.js';

export type PersonaKind = 'cricket' | 'news' | 'market' | 'business' | 'startup' | 'politics';

/** The category hashtag every post of a persona kind carries (runner.ts adds it when the model leaves it out). */
export const KIND_HASHTAG: Record<PersonaKind, string> = {
  cricket: '#cricket',
  news: '#news',
  market: '#stockmarket',
  business: '#business',
  startup: '#startups',
  politics: '#politics',
};

export interface Persona {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  isActive: boolean;
  personaName: string;
  kind: PersonaKind;
  politicalRulesApply: boolean;
  beat: string | null;
  personaBrief: string;
  tone: string;
  topics: string[];
  postTypes: string[];
  replyStyle: string;
  replyScope: string[];
  skipTopics: string[];
  requiresSourceFeed: boolean;
  numbersMode: 'source_only' | 'none';
  coverageRules: string | null;
  examplePosts: string[];
  exampleReplies: string[];
  extraRules: string | null;
  postsPerDay: number;
  repliesPerDay: number;
  likesPerDay: number;
  activeStartIst: string;
  activeEndIst: string;
  minGapPostMinutes: number;
  minGapAnyMinutes: number;
}

export interface BotSettings {
  enabled: boolean;
  dryRun: boolean;
  requireApproval: boolean;
  showBotBadge: boolean;
  badgeLabel: string;
  politicalPause: boolean;
  globalActionsPerHour: number;
  botToBotMaxShare: number;
  maxBotRepliesPerPost: number;
  maxBotLikesPerPost: number;
  maxBotInteractionsPerUserDay: number;
  cricketIndiaDayOverride: 'auto' | 'yes' | 'no';
}

/** bot_settings.badge_label's schema default, and the fallback for a blank one. */
export const DEFAULT_BOT_BADGE_LABEL = 'Automated';

export interface BotRules {
  global: string[];
  political: string[];
}

const arr = (s: string | null | undefined): string[] => {
  try {
    const v = JSON.parse(s ?? '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};

/** First word of the persona name: "startup ino 1" → startup, "politics 3" → politics. */
export function personaKindOf(personaName: string): PersonaKind {
  const k = personaName.trim().split(/\s+/)[0]?.toLowerCase();
  const known: PersonaKind[] = ['cricket', 'news', 'market', 'business', 'startup', 'politics'];
  if (!known.includes(k as PersonaKind)) throw new Error(`unknown persona kind in "${personaName}"`);
  return k as PersonaKind;
}

type PersonaRow = Record<string, unknown> & { username: string; name: string };

function toPersona(r: PersonaRow): Persona {
  return {
    id: r.id as string,
    userId: r.user_id as string,
    username: r.username,
    displayName: r.name,
    isActive: r.is_active === 1,
    personaName: r.persona_name as string,
    kind: r.persona_kind as PersonaKind,
    politicalRulesApply: r.political_rules_apply === 1,
    beat: (r.beat as string | null) ?? null,
    personaBrief: r.persona_brief as string,
    tone: r.tone as string,
    topics: arr(r.topics_json as string),
    postTypes: arr(r.post_types_json as string),
    replyStyle: r.reply_style as string,
    replyScope: arr(r.reply_scope_json as string),
    skipTopics: arr(r.skip_topics_json as string),
    requiresSourceFeed: r.requires_source_feed === 1,
    numbersMode: r.numbers_mode as 'source_only' | 'none',
    coverageRules: (r.coverage_rules as string | null) ?? null,
    examplePosts: arr(r.example_posts_json as string),
    exampleReplies: arr(r.example_replies_json as string),
    extraRules: (r.extra_rules as string | null) ?? null,
    postsPerDay: r.posts_per_day as number,
    repliesPerDay: r.replies_per_day as number,
    likesPerDay: r.likes_per_day as number,
    activeStartIst: r.active_start_ist as string,
    activeEndIst: r.active_end_ist as string,
    minGapPostMinutes: r.min_gap_post_minutes as number,
    minGapAnyMinutes: r.min_gap_any_minutes as number,
  };
}

const PERSONA_SELECT = `SELECT bp.*, u.username, u.name FROM bot_personas bp JOIN users u ON u.id = bp.user_id`;

export async function loadPersona(id: string): Promise<Persona | null> {
  const r = await getDb().prepare(`${PERSONA_SELECT} WHERE bp.id = ?`).get<PersonaRow>(id);
  return r ? toPersona(r) : null;
}

export async function loadPersonas(opts: { activeOnly?: boolean } = {}): Promise<Persona[]> {
  const rows = await getDb()
    .prepare(`${PERSONA_SELECT} ${opts.activeOnly ? 'WHERE bp.is_active = 1' : ''} ORDER BY bp.persona_name`)
    .all<PersonaRow>();
  return rows.map(toPersona);
}

export async function loadSettings(): Promise<BotSettings> {
  const r = await getDb().prepare('SELECT * FROM bot_settings WHERE id = 1').get<Record<string, unknown>>();
  // A missing row reads as the schema defaults: disabled, dry run, no badge.
  const n = (k: string, d: number) => (typeof r?.[k] === 'number' ? (r[k] as number) : d);
  return {
    enabled: n('enabled', 0) === 1,
    dryRun: n('dry_run', 1) === 1,
    requireApproval: n('require_approval', 0) === 1,
    showBotBadge: n('show_bot_badge', 0) === 1,
    badgeLabel:
      typeof r?.badge_label === 'string' && r.badge_label.trim() ? r.badge_label.trim() : DEFAULT_BOT_BADGE_LABEL,
    politicalPause: n('political_pause', 0) === 1,
    globalActionsPerHour: n('global_actions_per_hour', 150),
    botToBotMaxShare: n('bot_to_bot_max_share', 0.15),
    maxBotRepliesPerPost: n('max_bot_replies_per_post', 2),
    maxBotLikesPerPost: n('max_bot_likes_per_post', 3),
    maxBotInteractionsPerUserDay: n('max_bot_interactions_per_user_day', 4),
    cricketIndiaDayOverride: ((r?.cricket_india_day_override as string) ?? 'auto') as 'auto' | 'yes' | 'no',
  };
}

export async function loadRules(): Promise<BotRules> {
  const rows = await getDb().prepare('SELECT key, rules_json FROM bot_rules').all<{ key: string; rules_json: string }>();
  const get = (k: string) => arr(rows.find((r) => r.key === k)?.rules_json);
  return { global: get('global'), political: get('political') };
}

// ─── Activity log ───────────────────────────────────────────────────────────

export type LogStatus = 'published' | 'dry_run' | 'pending_approval' | 'rejected' | 'failed' | 'skipped';

export interface LogEntry {
  personaId: string | null;
  scheduleId: string | null;
  action: 'post' | 'reply' | 'like';
  status: LogStatus;
  rejectReason?: string | null;
  targetPostId?: string | null;
  targetAuthorId?: string | null;
  targetIsBot?: boolean | null;
  sourceItemId?: string | null;
  model?: string | null;
  prompt?: string | null;
  outputText?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  auxTokensJson?: string | null;
  partiesMentioned?: string[] | null;
  neutralityResult?: unknown;
  publishedPostId?: string | null;
  publishedReplyId?: string | null;
  createdAt?: number;
}

export async function writeLog(e: LogEntry): Promise<string> {
  const id = makeId('blg');
  await getDb()
    .prepare(
      `INSERT INTO bot_activity_log
         (id, persona_id, schedule_id, action, target_post_id, target_author_id, target_is_bot, source_item_id,
          model, prompt, output_text, input_tokens, output_tokens, aux_tokens_json, status, reject_reason,
          parties_mentioned_json, neutrality_result_json, published_post_id, published_reply_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      e.personaId,
      e.scheduleId,
      e.action,
      e.targetPostId ?? null,
      e.targetAuthorId ?? null,
      e.targetIsBot == null ? null : e.targetIsBot ? 1 : 0,
      e.sourceItemId ?? null,
      e.model ?? null,
      e.prompt ?? null,
      e.outputText ?? null,
      e.inputTokens ?? null,
      e.outputTokens ?? null,
      e.auxTokensJson ?? null,
      e.status,
      e.rejectReason ?? null,
      e.partiesMentioned ? JSON.stringify(e.partiesMentioned) : null,
      e.neutralityResult === undefined ? null : JSON.stringify(e.neutralityResult),
      e.publishedPostId ?? null,
      e.publishedReplyId ?? null,
      e.createdAt ?? Date.now(),
    );
  return id;
}

/** Statuses that count as an action having happened (for quotas, caps and rules). */
export const ACTED = `('published','dry_run','pending_approval')`;

/** The persona's recent outputs of one kind, newest first (for prompts and duplicate checks). */
export async function recentOutputs(personaId: string, action: 'post' | 'reply', limit: number): Promise<string[]> {
  const rows = await getDb()
    .prepare(
      `SELECT output_text FROM bot_activity_log
        WHERE persona_id = ? AND action = ? AND status IN ${ACTED} AND output_text IS NOT NULL
        ORDER BY created_at DESC LIMIT ?`,
    )
    .all<{ output_text: string }>(personaId, action, limit);
  return rows.map((r) => r.output_text);
}
