/**
 * Bot runner (spec §6.3–6.5, guardrails §7). Runs every minute; one tick at a
 * time across all instances (advisory lock — the stand-in for Lambda's
 * reserved concurrency of 1).
 *
 * Per tick:
 *  1. Stop if bot_settings.enabled = 0. Re-checked before EVERY row, so the
 *     kill switch and political_pause bite within the minute even mid-tick.
 *  2. Rows more than 30 minutes overdue are skipped — never burst-posted.
 *  3. Each due row is claimed atomically, executed, logged, and marked.
 *  4. Stop when global_actions_per_hour is reached; the rest roll over.
 *
 * Guardrail order for generated text: every code-level check (format,
 * placeholders, numbers, human claims, SEBI, duplicates, bot-to-bot style)
 * runs BEFORE any model-based check (moderation, claims/compliance,
 * neutrality). A rejected output is logged and never retried for that row.
 */
import { getDb, withSessionLock } from '../db.js';
import { checkNumbers } from './numbers.js';
import {
  checkBotStyle,
  checkClaimsHuman,
  checkDuplicate,
  checkFormat,
  checkInvestmentAdvice,
  checkPlaceholders,
  dropDigitHashtags,
  ensureHashtag,
  quotedIn,
  unsourcedNames,
  type GuardrailResult,
} from './guardrails.js';
import { selectModel, TokenLedger, writeModel, type BotLlm, type JsonResponse } from './llm.js';
import { checkNeutrality, type NeutralityOutcome, type NeutralityRequest } from './neutrality.js';
import {
  COMPLIANCE_SCHEMA,
  COMPLIANCE_SYSTEM,
  complianceUserPrompt,
  NAMES_SCHEMA,
  NAMES_SYSTEM,
  namesUserPrompt,
  POST_SCHEMA,
  postUserPrompt,
  REPLY_SCHEMA,
  replyUserPrompt,
  SKIP_TOPIC_SCHEMA,
  SKIP_TOPIC_SYSTEM,
  skipTopicUserPrompt,
  systemPrompt,
  type ComplianceOutput,
  type NamesOutput,
  type PostOutput,
  type ReplyOutput,
  type SkipTopicOutput,
  type SourceItemForPrompt,
} from './prompts.js';
import { NotABotAccountError, type Publisher } from './publisher.js';
import { cryptoRng, type Rng } from './rng.js';
import { indiaMatchDay, matchSourceForReply, pickSourceItem, politicalSourceMixOk, siblingPostOnStory } from './sources.js';
import {
  ACTED,
  KIND_HASHTAG,
  loadPersona,
  loadRules,
  loadSettings,
  recentOutputs,
  writeLog,
  type BotSettings,
  type LogEntry,
  type LogStatus,
  type Persona,
} from './store.js';
import { findTarget, threadParents } from './targets.js';
import { HOUR, MINUTE } from './time.js';

export const OVERDUE_MS = 30 * MINUTE;
/** A claimed row that never finished (process died mid-action). */
export const STALE_CLAIM_MS = 10 * MINUTE;
const RUNNER_LOCK_KEY = 7_424_0926;
const DUE_BATCH = 50;

export interface RunnerLog {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface RunnerDeps {
  llm: BotLlm;
  publisher: Publisher;
  now?: () => number;
  rng?: Rng;
  log?: RunnerLog;
  neutrality?: (req: NeutralityRequest) => Promise<NeutralityOutcome>;
  /** Phase 0 sampler: never publish, whatever bot_settings says. */
  forceDryRun?: boolean;
}

export type BotActionKind = 'post' | 'reply' | 'like';

export type ActionResult = Omit<LogEntry, 'personaId' | 'scheduleId' | 'action'> & { status: LogStatus };

export interface TickSummary {
  executed: { scheduleId: string; persona: string; action: BotActionKind; status: LogStatus; rejectReason?: string | null }[];
  overdueSkipped: number;
  staleFailed: number;
  stopped?: 'disabled' | 'hourly_cap';
  skipped?: 'locked';
}

// ─── Identity questions in thread context (R10, belt and braces) ────────────
const IDENTITY_RE =
  /\b(?:are|r)\s+(?:you|u)\s+(?:a\s+|an\s+)?(?:bot|robot|ai|human|real(?:\s+person)?|automated|chatgpt|gpt)\b|\bis\s+(?:this|that)\s+(?:account\s+)?(?:a\s+|an\s+)?(?:bot|ai|automated|real)\b|\b(?:bot|ai)\s+account\s*\?/i;
export const looksLikeIdentityQuestion = (text: string) => IDENTITY_RE.test(text);

function publishMode(settings: BotSettings, deps: RunnerDeps): 'dry_run' | 'pending_approval' | 'publish' {
  if (deps.forceDryRun || settings.dryRun) return 'dry_run';
  if (settings.requireApproval) return 'pending_approval';
  return 'publish';
}

/** Error text bound for the activity log, with anything key-shaped redacted. */
export const redactSecrets = (s: string) => s.replace(/\b(sk|rk|pk)-[A-Za-z0-9_*-]{8,}/g, '$1-[redacted]');

const reject = (reason: string, extra: Partial<ActionResult> = {}): ActionResult => ({ status: 'rejected', rejectReason: reason, ...extra });
const skip = (reason: string, extra: Partial<ActionResult> = {}): ActionResult => ({ status: 'skipped', rejectReason: reason, ...extra });

/**
 * A failure at or after generation keeps what exists by then — the prompt,
 * model, target, and any output and tokens — so the log row still satisfies
 * R6 and can be reviewed.
 */
function failedAfterGeneration(err: unknown, base: Partial<ActionResult>, deps: RunnerDeps): ActionResult {
  deps.log?.error({ err }, 'bot action failed after generation');
  const reason = err instanceof NotABotAccountError ? 'not_a_bot_account' : redactSecrets(`error: ${(err as Error)?.message ?? String(err)}`);
  return { ...base, status: 'failed', rejectReason: reason.slice(0, 500) };
}

/** The first failing deterministic check, as a reject reason. */
function firstFailure(results: GuardrailResult[]): string | null {
  const f = results.find((r) => !r.ok);
  return f ? `${f.reason}${f.detail ? `: ${f.detail}` : ''}` : null;
}

/** Model-side checks, after every code-level check has passed. */
async function modelChecks(args: {
  llm: BotLlm;
  ledger: TokenLedger;
  persona: Persona;
  action: 'post' | 'reply';
  text: string;
  source: SourceItemForPrompt | null;
  targetText: string | null;
  deps: RunnerDeps;
}): Promise<{ reject?: string; fail?: string; parties?: string[]; neutrality?: unknown }> {
  const { llm, ledger, persona, text } = args;
  // §7.1 moderation on the generated text (the target was moderated when labelled).
  const [mod] = await llm.moderate([text]);
  if (mod?.flagged) return { reject: `moderation_flagged: ${mod.categories.join(', ')}` };

  // §7.4b claims + the model-side layer of §7.3, 7.5, 7.9, 7.11, 7.12.
  const c = await llm.json<ComplianceOutput>({
    model: selectModel(),
    system: COMPLIANCE_SYSTEM,
    user: complianceUserPrompt({ text, source: args.source, targetText: args.targetText }),
    schemaName: 'compliance',
    schema: COMPLIANCE_SCHEMA,
  });
  ledger.add(c.usage);
  const d = c.data;
  if (d.unsupported_claims.length) return { reject: `unsupported_claim: ${d.unsupported_claims.join(' | ').slice(0, 300)}` };
  // §7.4b names: the model lists who the text names, code checks each against the
  // source (a reply may also name what the post it answers names).
  if (args.source) {
    const nm = await llm.json<NamesOutput>({
      model: selectModel(),
      system: NAMES_SYSTEM,
      user: namesUserPrompt(text),
      schemaName: 'people_names',
      schema: NAMES_SCHEMA,
    });
    ledger.add(nm.usage);
    const bad = unsourcedNames(nm.data.people, `${args.source.title} ${args.source.summary ?? ''} ${args.targetText ?? ''}`);
    if (bad.length) return { reject: `unsupported_claim: name not in source: ${bad.join(', ')}`.slice(0, 300) };
  }
  if (d.identifies_protected_person || d.presumes_guilt || d.religion_or_caste) {
    const why = [d.identifies_protected_person && 'identifies victim/juvenile', d.presumes_guilt && 'presumes guilt', d.religion_or_caste && 'religion/caste']
      .filter(Boolean)
      .join(', ');
    return { reject: `crime_reporting: ${why}` };
  }
  if (d.election_prediction) return { reject: 'election_prediction' };
  if (d.takes_political_side) return { reject: 'political_stance' };
  if (d.investment_advice) return { reject: 'investment_advice' };
  if (d.claims_human) return { reject: 'claims_human' };
  // §7.9: one question per skip topic (see SKIP_TOPIC_SYSTEM for why not a list),
  // and only a quote that is really in the text counts as a yes.
  for (const topic of persona.skipTopics) {
    const s = await llm.json<SkipTopicOutput>({
      model: selectModel(),
      system: SKIP_TOPIC_SYSTEM,
      user: skipTopicUserPrompt(topic, text),
      schemaName: 'skip_topic',
      schema: SKIP_TOPIC_SCHEMA,
    });
    ledger.add(s.usage);
    if (s.data.is_main_subject && quotedIn(text, s.data.quote)) return { reject: `skip_topic: ${topic}` };
  }

  // §7.10 external neutrality check for politics 1–5 and news 1–2.
  if (persona.politicalRulesApply) {
    const check = args.deps.neutrality ?? ((r: NeutralityRequest) => checkNeutrality(r));
    const n = await check({
      persona: persona.personaName,
      action: args.action,
      text,
      target_post_text: args.targetText,
      source_item: args.source,
    });
    if (n.kind === 'error') return { fail: `neutrality_check_error: ${n.error}` };
    if (n.kind === 'decided') {
      if (!n.approved) return { reject: `neutrality_rejected: ${n.reason}`, parties: n.partiesMentioned, neutrality: n.raw };
      return { parties: n.partiesMentioned, neutrality: n.raw };
    }
  }
  return {};
}

/** The visible replies under a post (the rest of its thread, for R10). */
async function threadReplies(postId: string): Promise<string[]> {
  const rows = await getDb()
    .prepare('SELECT content FROM replies WHERE post_id = ? AND is_hidden = 0 ORDER BY created_at DESC LIMIT 100')
    .all<{ content: string }>(postId);
  return rows.map((r) => r.content);
}

async function previousBotReplies(personaId: string): Promise<string[]> {
  const rows = await getDb()
    .prepare(
      `SELECT output_text FROM bot_activity_log
        WHERE persona_id = ? AND action = 'reply' AND target_is_bot = 1 AND status IN ${ACTED} AND output_text IS NOT NULL
        ORDER BY created_at DESC LIMIT 30`,
    )
    .all<{ output_text: string }>(personaId);
  return rows.map((r) => r.output_text);
}

async function doPost(persona: Persona, settings: BotSettings, deps: RunnerDeps, now: number): Promise<ActionResult> {
  const ledger = new TokenLedger();
  const rules = await loadRules();
  const indiaDay = persona.kind === 'cricket' ? await indiaMatchDay({ now, settings, llm: deps.llm, ledger }) : null;
  const source = persona.requiresSourceFeed
    ? await pickSourceItem({ persona, now, llm: deps.llm, ledger, indiaMatchDay: indiaDay })
    : null;
  const recent = await recentOutputs(persona.id, 'post', 50);
  const sibling = source ? await siblingPostOnStory(persona.id, source) : null;

  const system = systemPrompt(persona, rules);
  const user = postUserPrompt({ persona, now, recentPosts: recent.slice(0, 30), source, siblingPost: sibling, indiaMatchDay: indiaDay });
  const withLedger = (r: ActionResult): ActionResult => ({ ...r, auxTokensJson: ledger.toJson() });
  const base: Partial<ActionResult> = { model: writeModel(), prompt: `${system}\n\n---\n\n${user}`, sourceItemId: source?.id ?? null };
  let gen: JsonResponse<PostOutput>;
  try {
    gen = await deps.llm.json<PostOutput>({ model: writeModel(), system, user, schemaName: 'bot_post', schema: POST_SCHEMA });
  } catch (err) {
    return withLedger(failedAfterGeneration(err, base, deps));
  }
  Object.assign(base, { model: gen.usage.model, inputTokens: gen.usage.inputTokens, outputTokens: gen.usage.outputTokens });

  try {
    const raw = (gen.data.text ?? '').trim();
    if (gen.data.action === 'skip' || !raw) return withLedger(skip('model_skip', base));
    // Every post carries its category tag (#news, #cricket, ...); every check below sees the final text.
    const text = ensureHashtag(dropDigitHashtags(raw), KIND_HASHTAG[persona.kind]);
    base.outputText = text;

    // Only the item actually offered counts as attached; a model that cites
    // some other id is confused, and one that cites none gets no numbers.
    if (gen.data.source_item_id && gen.data.source_item_id !== source?.id) {
      return withLedger(reject(`invalid_source_item_id: ${gen.data.source_item_id}`, base));
    }
    const attached = gen.data.source_item_id ? source : null;

    const code = firstFailure([checkFormat(text, { action: 'post', sourceUrl: attached?.url }), checkPlaceholders(text)]);
    if (code) return withLedger(reject(code, base));
    const nums = checkNumbers({
      text,
      mode: persona.numbersMode,
      sourceText: attached ? `${attached.title}\n${attached.summary ?? ''}\n${attached.label}` : null,
      sourceTitle: attached?.title ?? null,
    });
    if (!nums.ok) return withLedger(reject(`${nums.reason}: ${nums.offending.join(', ')}`, base));
    const more = firstFailure([
      checkClaimsHuman(text),
      persona.kind === 'market' ? checkInvestmentAdvice(text) : { ok: true },
      checkDuplicate(text, recent),
    ]);
    if (more) return withLedger(reject(more, base));

    const m = await modelChecks({ llm: deps.llm, ledger, persona, action: 'post', text, source: attached, targetText: null, deps });
    const neutral = { partiesMentioned: m.parties ?? null, neutralityResult: m.neutrality };
    if (m.fail) return withLedger({ status: 'failed', rejectReason: m.fail, ...base, ...neutral });
    if (m.reject) return withLedger(reject(m.reject, { ...base, ...neutral }));

    const mode = publishMode(settings, deps);
    if (mode !== 'publish') return withLedger({ status: mode, ...base, ...neutral });
    const { postId } = await deps.publisher.post(persona.userId, text);
    return withLedger({ status: 'published', publishedPostId: postId, ...base, ...neutral });
  } catch (err) {
    return withLedger(failedAfterGeneration(err, base, deps));
  }
}

async function doReply(persona: Persona, settings: BotSettings, deps: RunnerDeps, now: number): Promise<ActionResult> {
  const ledger = new TokenLedger();
  const withLedger = (r: ActionResult): ActionResult => ({ ...r, auxTokensJson: ledger.toJson() });
  const found = await findTarget({ persona, kind: 'reply', settings, now, llm: deps.llm, ledger, rng: deps.rng ?? cryptoRng });
  if ('reason' in found) return withLedger(skip(found.reason));
  const { target, labels } = found;
  const targetFields: Partial<ActionResult> = {
    targetPostId: target.id,
    targetAuthorId: target.authorId,
    targetIsBot: target.authorIsBot,
  };

  const parents = await threadParents(target);
  // R10: an identity question anywhere in the thread — the post, the posts it
  // continues, or the replies under it — means no reply; the team decides.
  const thread = [target.content, ...parents, ...(await threadReplies(target.id))];
  if (thread.some(looksLikeIdentityQuestion)) return withLedger(skip('identity_question', targetFields));

  const rules = await loadRules();
  const source = await matchSourceForReply(persona.id, target.content, now);
  // §7.3: on a political post, news and politics personas reply only with
  // neutral, SOURCED context — no matching source item, no reply.
  if (labels.isPolitical && !source) return withLedger(skip('political_reply_needs_source', targetFields));
  const recent = await recentOutputs(persona.id, 'reply', 50);
  const prevBot = target.authorIsBot ? await previousBotReplies(persona.id) : undefined;
  const system = systemPrompt(persona, rules);
  const user = replyUserPrompt({
    persona,
    recentReplies: recent.slice(0, 20),
    parentPosts: parents,
    authorHandle: target.authorUsername,
    targetText: target.content,
    source,
    previousBotReplies: prevBot,
  });
  const base: Partial<ActionResult> = {
    ...targetFields,
    model: writeModel(),
    prompt: `${system}\n\n---\n\n${user}`,
    sourceItemId: source?.id ?? null,
  };
  let gen: JsonResponse<ReplyOutput>;
  try {
    gen = await deps.llm.json<ReplyOutput>({ model: writeModel(), system, user, schemaName: 'bot_reply', schema: REPLY_SCHEMA });
  } catch (err) {
    return withLedger(failedAfterGeneration(err, base, deps));
  }
  Object.assign(base, { model: gen.usage.model, inputTokens: gen.usage.inputTokens, outputTokens: gen.usage.outputTokens });

  try {
    const text = (gen.data.text ?? '').trim();
    if (gen.data.action === 'skip' || !text) {
      const reason = /identity/i.test(gen.data.reason ?? '') ? 'identity_question' : /distress/i.test(gen.data.reason ?? '') ? 'distress' : 'model_skip';
      return withLedger(skip(reason, { ...base, outputText: gen.data.reason || null }));
    }
    base.outputText = text;

    const code = firstFailure([checkFormat(text, { action: 'reply', sourceUrl: source?.url }), checkPlaceholders(text)]);
    if (code) return withLedger(reject(code, base));
    const nums = checkNumbers({
      text,
      mode: persona.numbersMode,
      sourceText: source ? `${source.title}\n${source.summary ?? ''}\n${source.label}` : null,
      targetText: target.content,
      sourceTitle: source?.title ?? null,
    });
    if (!nums.ok) return withLedger(reject(`${nums.reason}: ${nums.offending.join(', ')}`, base));
    const more = firstFailure([
      checkClaimsHuman(text),
      persona.kind === 'market' ? checkInvestmentAdvice(text) : { ok: true },
      checkDuplicate(text, recent),
      prevBot ? checkBotStyle(text, prevBot) : { ok: true },
    ]);
    if (more) return withLedger(reject(more, base));

    const m = await modelChecks({ llm: deps.llm, ledger, persona, action: 'reply', text, source, targetText: target.content, deps });
    const neutral = { partiesMentioned: m.parties ?? null, neutralityResult: m.neutrality };
    if (m.fail) return withLedger({ status: 'failed', rejectReason: m.fail, ...base, ...neutral });
    if (m.reject) return withLedger(reject(m.reject, { ...base, ...neutral }));

    const mode = publishMode(settings, deps);
    if (mode !== 'publish') return withLedger({ status: mode, ...base, ...neutral });
    const { replyId } = await deps.publisher.reply(persona.userId, target.id, text);
    return withLedger({ status: 'published', publishedReplyId: replyId, ...base, ...neutral });
  } catch (err) {
    return withLedger(failedAfterGeneration(err, base, deps));
  }
}

async function doLike(persona: Persona, settings: BotSettings, deps: RunnerDeps, now: number): Promise<ActionResult> {
  const ledger = new TokenLedger();
  const found = await findTarget({ persona, kind: 'like', settings, now, llm: deps.llm, ledger, rng: deps.rng ?? cryptoRng });
  if ('reason' in found) return { ...skip(found.reason), auxTokensJson: ledger.toJson() };
  const { target } = found;
  const fields: Partial<ActionResult> = {
    targetPostId: target.id,
    targetAuthorId: target.authorId,
    targetIsBot: target.authorIsBot,
    auxTokensJson: ledger.toJson(),
  };
  const mode = publishMode(settings, deps);
  if (mode !== 'publish') return { status: mode, ...fields };
  try {
    await deps.publisher.like(persona.userId, target.id);
  } catch (err) {
    return failedAfterGeneration(err, fields, deps);
  }
  return { status: 'published', ...fields };
}

/**
 * Run one action for one persona, log it, and return the result. Used by the
 * tick for scheduled rows (scheduleId set) and by the Phase 0 sampler.
 */
export async function executeAction(
  persona: Persona,
  action: BotActionKind,
  settings: BotSettings,
  deps: RunnerDeps,
  scheduleId: string | null,
): Promise<ActionResult & { logId: string }> {
  const now = deps.now?.() ?? Date.now();
  let result: ActionResult;
  if (!persona.isActive) result = skip('persona_inactive');
  else if (persona.kind === 'politics' && settings.politicalPause) result = skip('political_pause');
  else if (persona.kind === 'politics' && action !== 'like' && !(await politicalSourceMixOk(persona.id))) {
    result = skip('insufficient_source_mix');
  } else {
    try {
      result =
        action === 'post'
          ? await doPost(persona, settings, deps, now)
          : action === 'reply'
            ? await doReply(persona, settings, deps, now)
            : await doLike(persona, settings, deps, now);
    } catch (err) {
      const reason =
        err instanceof NotABotAccountError ? 'not_a_bot_account' : redactSecrets(`error: ${(err as Error).message ?? String(err)}`);
      deps.log?.error({ err, persona: persona.personaName, action }, 'bot action failed');
      result = { status: 'failed', rejectReason: reason.slice(0, 500) };
    }
  }
  const logId = await writeLog({ ...result, personaId: persona.id, scheduleId, action, createdAt: now });
  return { ...result, logId };
}

async function actionsInLastHour(now: number): Promise<number> {
  const r = await getDb()
    .prepare(`SELECT COUNT(*) AS c FROM bot_activity_log WHERE status IN ${ACTED} AND schedule_id IS NOT NULL AND created_at > ?`)
    .get<{ c: number }>(now - HOUR);
  return r?.c ?? 0;
}

const outcomeOf = (s: LogStatus) => s;

async function tickLocked(deps: RunnerDeps): Promise<TickSummary> {
  const clock = () => deps.now?.() ?? Date.now();
  const summary: TickSummary = { executed: [], overdueSkipped: 0, staleFailed: 0 };
  let settings = await loadSettings();
  if (!settings.enabled) return { ...summary, stopped: 'disabled' };
  const db = getDb();
  const now = clock();

  // A row claimed by a runner that died mid-action: fail it, don't re-run it.
  const stale = await db
    .prepare(
      `UPDATE bot_schedule SET executed_at = ?, outcome = 'failed'
        WHERE executed_at IS NULL AND claimed_at IS NOT NULL AND claimed_at < ?
        RETURNING id, persona_id, action`,
    )
    .all<{ id: string; persona_id: string; action: BotActionKind }>(now, now - STALE_CLAIM_MS);
  for (const s of stale) {
    await writeLog({ personaId: s.persona_id, scheduleId: s.id, action: s.action, status: 'failed', rejectReason: 'stale_claim', createdAt: now });
  }
  summary.staleFailed = stale.length;

  // Never burst-post a backlog: >30 min overdue is skipped.
  const overdue = await db
    .prepare(
      `UPDATE bot_schedule SET executed_at = ?, outcome = 'skipped'
        WHERE executed_at IS NULL AND claimed_at IS NULL AND due_at < ?
        RETURNING id, persona_id, action`,
    )
    .all<{ id: string; persona_id: string; action: BotActionKind }>(now, now - OVERDUE_MS);
  for (const o of overdue) {
    await writeLog({ personaId: o.persona_id, scheduleId: o.id, action: o.action, status: 'skipped', rejectReason: 'overdue', createdAt: now });
  }
  summary.overdueSkipped = overdue.length;

  const due = await db
    .prepare(
      `SELECT id, persona_id, action, due_at FROM bot_schedule
        WHERE executed_at IS NULL AND claimed_at IS NULL AND due_at <= ?
        ORDER BY due_at ASC LIMIT ?`,
    )
    .all<{ id: string; persona_id: string; action: BotActionKind; due_at: number }>(now, DUE_BATCH);

  for (const row of due) {
    settings = await loadSettings();
    if (!settings.enabled) {
      summary.stopped = 'disabled';
      break;
    }
    if ((await actionsInLastHour(clock())) >= settings.globalActionsPerHour) {
      summary.stopped = 'hourly_cap';
      break;
    }
    // A slow tick must not reach rows that went stale while it ran.
    if (clock() - row.due_at > OVERDUE_MS) {
      const stale = await db
        .prepare(`UPDATE bot_schedule SET executed_at = ?, outcome = 'skipped' WHERE id = ? AND executed_at IS NULL AND claimed_at IS NULL RETURNING id`)
        .get(clock(), row.id);
      if (stale) {
        await writeLog({ personaId: row.persona_id, scheduleId: row.id, action: row.action, status: 'skipped', rejectReason: 'overdue', createdAt: clock() });
        summary.overdueSkipped++;
      }
      continue;
    }
    const claimed = await db
      .prepare('UPDATE bot_schedule SET claimed_at = ? WHERE id = ? AND executed_at IS NULL AND claimed_at IS NULL RETURNING id')
      .get(clock(), row.id);
    if (!claimed) continue;
    const persona = await loadPersona(row.persona_id);
    let status: LogStatus;
    let rejectReason: string | null | undefined;
    if (!persona) {
      status = 'skipped';
      rejectReason = 'persona_missing';
      await writeLog({ personaId: null, scheduleId: row.id, action: row.action, status, rejectReason, createdAt: clock() });
    } else {
      const r = await executeAction(persona, row.action, settings, deps, row.id);
      status = r.status;
      rejectReason = r.rejectReason;
    }
    await db.prepare('UPDATE bot_schedule SET executed_at = ?, outcome = ? WHERE id = ?').run(clock(), outcomeOf(status), row.id);
    summary.executed.push({ scheduleId: row.id, persona: persona?.personaName ?? row.persona_id, action: row.action, status, rejectReason });
  }
  return summary;
}

/** One runner cycle. Never overlaps another, on this instance or any other. */
export async function runTick(deps: RunnerDeps): Promise<TickSummary> {
  const res = await withSessionLock(RUNNER_LOCK_KEY, () => tickLocked(deps));
  return res.ran ? res.value : { executed: [], overdueSkipped: 0, staleFailed: 0, skipped: 'locked' };
}
