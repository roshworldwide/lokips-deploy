/**
 * Source-item selection for posts (spec §6.4.1, §7.7, §7.13) and replies
 * (§6.5), plus India-match-day detection for the cricket personas (§6.6).
 *
 * Items arrive per persona (each persona has its own feeds), so the same
 * article can exist as several rows. Reuse limits therefore key on the STORY
 * — its URL, else its external id — not on the row: at most two personas per
 * story, at least 30 minutes apart.
 */
import { getDb } from '../db.js';
import type { BotLlm, TokenLedger } from './llm.js';
import { selectModel } from './llm.js';
import {
  INDIA_DAY_SCHEMA,
  INDIA_DAY_SYSTEM,
  PICK_SOURCE_SCHEMA,
  PICK_SOURCE_SYSTEM,
  pickSourceUserPrompt,
  type IndiaDayOutput,
  type PickSourceOutput,
  type SourceItemForPrompt,
} from './prompts.js';
import { ACTED, type BotSettings, type Persona } from './store.js';
import { HOUR, istDate, MINUTE } from './time.js';

/** A post's source must be fresh news, not last week's. */
export const POST_SOURCE_MAX_AGE_MS = 24 * HOUR;
/** Cricket on an India match day: only the latest updates. */
export const CRICKET_MATCH_DAY_MAX_AGE_MS = 6 * HOUR;
export const MAX_PERSONAS_PER_ITEM = 2;
export const MIN_GAP_BETWEEN_PERSONAS_MS = 30 * MINUTE;

interface ItemRow {
  id: string;
  title: string;
  summary: string | null;
  url: string | null;
  external_id: string;
  label: string;
  published_at: number | null;
  fetched_at: number;
}

const storyKey = (r: { url: string | null; external_id: string }) =>
  (r.url ?? '').trim().toLowerCase().replace(/\/$/, '') || `ext:${r.external_id}`;

const toPrompt = (r: ItemRow): SourceItemForPrompt => ({ id: r.id, title: r.title, summary: r.summary, label: r.label, url: r.url });

/** Who has already used this story, and when. */
async function storyUsage(r: ItemRow): Promise<{ persona_id: string; used_at: number }[]> {
  return getDb()
    .prepare(
      `SELECT u.persona_id, u.used_at
         FROM bot_source_item_usage u JOIN bot_source_items i ON i.id = u.source_item_id
        WHERE (? <> '' AND lower(rtrim(i.url, '/')) = ?) OR i.external_id = ?`,
    )
    .all(r.url ? 'x' : '', storyKey(r), r.external_id);
}

/**
 * §7.13: a politics persona needs ≥3 active news sources of different
 * editorial leanings plus at least one official source before it may act.
 */
export async function politicalSourceMixOk(personaId: string): Promise<boolean> {
  const rows = await getDb()
    .prepare(`SELECT DISTINCT lower(leaning) AS leaning FROM bot_sources WHERE persona_id = ? AND is_active = 1 AND leaning IS NOT NULL`)
    .all<{ leaning: string }>(personaId);
  const leanings = rows.map((r) => r.leaning);
  const news = leanings.filter((l) => l !== 'official' && l !== 'fact_check');
  return news.length >= 3 && leanings.includes('official');
}

/**
 * §6.4.1: the freshest relevant item this persona hasn't used and fewer than
 * two personas have used. Records the pick in bot_source_item_usage. Returns
 * null when nothing fresh fits — the caller then writes a no-numbers post.
 */
export async function pickSourceItem(args: {
  persona: Persona;
  now: number;
  llm: BotLlm | null;
  ledger?: TokenLedger;
  indiaMatchDay: boolean | null;
}): Promise<SourceItemForPrompt | null> {
  const { persona, now } = args;
  const maxAge = persona.kind === 'cricket' && args.indiaMatchDay ? CRICKET_MATCH_DAY_MAX_AGE_MS : POST_SOURCE_MAX_AGE_MS;
  const rows = await getDb()
    .prepare(
      `SELECT i.id, i.title, i.summary, i.url, i.external_id, s.label, i.published_at, i.fetched_at
         FROM bot_source_items i JOIN bot_sources s ON s.id = i.source_id
        WHERE s.persona_id = ? AND s.is_active = 1
          AND COALESCE(i.published_at, i.fetched_at) > ?
        ORDER BY COALESCE(i.published_at, i.fetched_at) DESC
        LIMIT 60`,
    )
    .all<ItemRow>(persona.id, now - maxAge);

  const candidates: ItemRow[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const key = storyKey(r);
    if (seen.has(key)) continue;
    seen.add(key);
    const usage = await storyUsage(r);
    const others = usage.filter((u) => u.persona_id !== persona.id);
    if (usage.some((u) => u.persona_id === persona.id)) continue;
    if (new Set(others.map((u) => u.persona_id)).size >= MAX_PERSONAS_PER_ITEM) continue;
    if (others.some((u) => now - u.used_at < MIN_GAP_BETWEEN_PERSONAS_MS)) continue;
    candidates.push(r);
    if (candidates.length >= 15) break;
  }
  if (!candidates.length) return null;

  let chosen: ItemRow | null = candidates[0];
  if (args.llm && candidates.length > 1) {
    try {
      const res = await args.llm.json<PickSourceOutput>({
        model: selectModel(),
        system: PICK_SOURCE_SYSTEM,
        user: pickSourceUserPrompt(persona, candidates.map(toPrompt), args.indiaMatchDay),
        schemaName: 'pick_source',
        schema: PICK_SOURCE_SCHEMA,
      });
      args.ledger?.add(res.usage);
      chosen = res.data.source_item_id ? candidates.find((c) => c.id === res.data.source_item_id) ?? null : null;
    } catch {
      // Freshest is a sound fallback — except on an India match day, when the
      // item must be about the India match and only the selector can tell.
      chosen = persona.kind === 'cricket' && args.indiaMatchDay ? null : candidates[0];
    }
  } else if (persona.kind === 'cricket' && args.indiaMatchDay && args.llm) {
    // One candidate on a match day still has to be about the India match.
    try {
      const res = await args.llm.json<PickSourceOutput>({
        model: selectModel(),
        system: PICK_SOURCE_SYSTEM,
        user: pickSourceUserPrompt(persona, candidates.map(toPrompt), true),
        schemaName: 'pick_source',
        schema: PICK_SOURCE_SCHEMA,
      });
      args.ledger?.add(res.usage);
      chosen = res.data.source_item_id === candidates[0].id ? candidates[0] : null;
    } catch {
      chosen = null;
    }
  }
  if (!chosen) return null;

  await getDb()
    .prepare('INSERT INTO bot_source_item_usage (source_item_id, persona_id, used_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
    .run(chosen.id, persona.id, now);
  return toPrompt(chosen);
}

/** Another persona's post on the same story (§6.6: cricket 2 must not repeat cricket 1). */
export async function siblingPostOnStory(personaId: string, item: SourceItemForPrompt): Promise<string | null> {
  const row = await getDb()
    .prepare(
      `SELECT l.output_text FROM bot_activity_log l
         JOIN bot_source_items i ON i.id = l.source_item_id
        WHERE l.persona_id <> ? AND l.action = 'post' AND l.status IN ${ACTED}
          AND ((? <> '' AND lower(rtrim(i.url, '/')) = lower(rtrim(?, '/'))) OR i.title = ?)
        ORDER BY l.created_at DESC LIMIT 1`,
    )
    .get<{ output_text: string }>(personaId, item.url ?? '', item.url ?? '', item.title);
  return row?.output_text ?? null;
}

const STOP = new Set(
  'about after again also another because been before being between both could every from have into just like more most much news only other over said says same some such than that their them then there these they this those through under very what when where which while will with would your'.split(
    ' ',
  ),
);
const keywords = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .split(/[^\p{L}\p{Nd}]+/u)
      .filter((w) => w.length >= 4 && !STOP.has(w)),
  );

/** §6.5: "a matching source item if one exists" — keyword overlap, ≥2 shared words. */
export async function matchSourceForReply(personaId: string, targetText: string, now: number): Promise<SourceItemForPrompt | null> {
  const rows = await getDb()
    .prepare(
      `SELECT i.id, i.title, i.summary, i.url, i.external_id, s.label, i.published_at, i.fetched_at
         FROM bot_source_items i JOIN bot_sources s ON s.id = i.source_id
        WHERE s.persona_id = ? AND s.is_active = 1 AND i.fetched_at > ?
        ORDER BY i.fetched_at DESC LIMIT 200`,
    )
    .all<ItemRow>(personaId, now - 48 * HOUR);
  const want = keywords(targetText);
  let best: { row: ItemRow; score: number } | null = null;
  for (const r of rows) {
    const have = keywords(`${r.title} ${r.summary ?? ''}`);
    let score = 0;
    for (const w of want) if (have.has(w)) score++;
    if (score >= 2 && (!best || score > best.score)) best = { row: r, score };
  }
  return best ? toPrompt(best.row) : null;
}

/**
 * §6.6: is India's senior men's or women's team playing an international
 * today (IST)? bot_settings.cricket_india_day_override wins when set; otherwise
 * the cheap model reads today's cricket items, cached per day for an hour.
 */
export async function indiaMatchDay(args: {
  now: number;
  settings: BotSettings;
  llm: BotLlm | null;
  ledger?: TokenLedger;
}): Promise<boolean> {
  if (args.settings.cricketIndiaDayOverride === 'yes') return true;
  if (args.settings.cricketIndiaDayOverride === 'no') return false;
  const date = istDate(args.now);
  const db = getDb();
  const cached = await db
    .prepare('SELECT india_match_day, detected_at FROM bot_day_state WHERE run_date = ?')
    .get<{ india_match_day: number | null; detected_at: number | null }>(date);
  if (cached?.india_match_day != null && cached.detected_at && args.now - cached.detected_at < HOUR) {
    return cached.india_match_day === 1;
  }
  if (!args.llm) return cached?.india_match_day === 1;

  const items = await db
    .prepare(
      `SELECT i.title, i.summary FROM bot_source_items i
         JOIN bot_sources s ON s.id = i.source_id JOIN bot_personas p ON p.id = s.persona_id
        WHERE p.persona_kind = 'cricket' AND COALESCE(i.published_at, i.fetched_at) > ?
        ORDER BY COALESCE(i.published_at, i.fetched_at) DESC LIMIT 40`,
    )
    .all<{ title: string; summary: string | null }>(args.now - 24 * HOUR);

  // Nothing ingested yet (cold start): answer "no" but don't cache it, or the
  // first real items would be ignored for an hour.
  if (!items.length) return false;

  let playing = false;
  let detail = '';
  {
    try {
      const res = await args.llm.json<IndiaDayOutput>({
        model: selectModel(),
        system: INDIA_DAY_SYSTEM,
        user: `Today (IST): ${date}\n\n${items.map((i) => `- ${i.title} — ${i.summary ?? ''}`).join('\n')}`,
        schemaName: 'india_match_day',
        schema: INDIA_DAY_SCHEMA,
      });
      args.ledger?.add(res.usage);
      playing = res.data.india_playing_today;
      detail = res.data.detail;
    } catch {
      return cached?.india_match_day === 1; // keep the last answer rather than flip on an outage
    }
  }
  await db
    .prepare(
      `INSERT INTO bot_day_state (run_date, india_match_day, india_match_detail, detected_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (run_date) DO UPDATE SET india_match_day = EXCLUDED.india_match_day,
         india_match_detail = EXCLUDED.india_match_detail, detected_at = EXCLUDED.detected_at`,
    )
    .run(date, playing ? 1 : 0, detail, args.now);
  return playing;
}
