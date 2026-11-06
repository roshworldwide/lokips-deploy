/**
 * Seeding (spec §5): load docs/bots/personas.json into the database.
 *
 *  1. Creates each bot's user row if missing — handle, display name, bio, no
 *     avatar (clients draw their initials placeholder), `is_bot = 1`. Bots
 *     get NO usable password: the hash is of a random secret that is
 *     discarded, and the email is on an undeliverable internal domain, so no
 *     reset code can ever reach anyone. They act only through the runner.
 *     Bots never answer DMs, so messaging is closed on them through the
 *     same setting a person can pick: who_can_message = 'following' (only
 *     people the bot follows — bots follow nobody). allow_messages stays 1,
 *     since no app lets a person turn it off and a closed account would
 *     stand out.
 *  2. Inserts the bot_personas row, applying personas.json `defaults` where a
 *     persona doesn't override them (the cricket quotas and market 1's
 *     numbers_mode = 'none' are per-persona overrides).
 *  3. Stores global_rules / political_rules in bot_rules.
 *  4. Leaves bot_sources empty — the team adds real feeds (§6.1).
 *
 * Idempotent. By default an existing persona is left exactly as it is, so a
 * re-run never clobbers prompt tuning done in the database; pass `update` to
 * overwrite persona text and rules from the file on purpose.
 *
 * A handle already owned by a REAL user is never converted into a bot: that
 * persona is reported as a conflict and skipped.
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../db.js';
import { makeId } from '../lib/paginate.js';
import { personaKindOf } from './store.js';

const USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;
export const BOT_EMAIL_DOMAIN = 'bots.lokips.internal';

const Persona = z
  .object({
    handle: z.string().min(2),
    display_name: z.string().trim().min(1).max(60),
    persona_name: z.string().trim().min(1),
    beat: z.string().optional(),
    bio: z.string().max(300).default(''),
    /**
     * Internal accounts (profiles pack, 5 Nov 2026). `category` + `sort` are
     * the order of the Internal accounts tab on admin.lokips.com; the pack
     * calls `sort` "position in the category". `like_keywords` pick which real
     * users' posts the account likes.
     */
    category: z.enum(['politics', 'news', 'business', 'markets', 'cricket', 'startups']).optional(),
    sort: z.number().int().min(0).max(999).optional(),
    like_keywords: z.array(z.string()).default([]),
    persona_brief: z.string().min(1),
    tone: z.string().min(1),
    topics: z.array(z.string()).min(1),
    post_types: z.array(z.string()).min(1),
    reply_style: z.string().min(1),
    reply_scope: z.array(z.string()).min(1),
    skip_topics: z.array(z.string()).default([]),
    requires_source_feed: z.boolean().default(true),
    source_feed_types: z.array(z.string()).default([]),
    example_posts: z.array(z.string()).default([]),
    example_replies: z.array(z.string()).default([]),
    posts_per_day: z.number().int().min(0).max(100).optional(),
    replies_per_day: z.number().int().min(0).max(100).optional(),
    likes_per_day: z.number().int().min(0).max(200).optional(),
    numbers_mode: z.enum(['source_only', 'none']).optional(),
    coverage_rules: z.string().optional(),
    compliance_note: z.string().optional(),
  })
  .strict();

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PersonasFile = z.object({
  version: z.string(),
  updated: z.string().optional(),
  notes_for_dev_team: z.array(z.string()).optional(),
  defaults: z.object({
    language: z.string().optional(),
    posts_per_day: z.number().int().min(0),
    replies_per_day: z.number().int().min(0),
    likes_per_day: z.number().int().min(0),
    active_hours_ist: z.object({ start: HHMM, end: HHMM }),
    timing: z.string().optional(),
    min_gap_between_posts_minutes: z.number().int().min(0),
    min_gap_between_any_actions_minutes: z.number().int().min(0),
    numbers_mode: z.enum(['source_only', 'none']),
  }),
  political_rules: z.object({
    applies_to: z.array(z.string()),
    rules: z.array(z.string()),
    source_mix: z.string().optional(),
  }),
  global_rules: z.array(z.string()).min(1),
  personas: z.array(Persona).min(1),
});

export type PersonasFileT = z.infer<typeof PersonasFile>;

export interface SeedReport {
  created: string[];
  updated: string[];
  unchanged: string[];
  conflicts: { handle: string; reason: string }[];
  rules: 'created' | 'updated' | 'unchanged';
  /** Personas switched off because the file no longer lists them (--deactivate-missing). */
  deactivated?: string[];
}

/** "@Shital0998" → "shital0998" (usernames are lowercase on this platform). */
export function usernameFromHandle(handle: string): string {
  return handle.replace(/^@/, '').trim().toLowerCase();
}

export async function seedPersonas(
  input: unknown,
  opts: { update?: boolean; now?: number; deactivateMissing?: boolean } = {},
): Promise<SeedReport> {
  const file = PersonasFile.parse(input);
  const now = opts.now ?? Date.now();
  const db = getDb();
  const report: SeedReport = { created: [], updated: [], unchanged: [], conflicts: [], rules: 'unchanged' };
  const d = file.defaults;
  const politicalNames = new Set(file.political_rules.applies_to.map((n) => n.trim().toLowerCase()));

  // Validate every handle before writing anything.
  const seen = new Set<string>();
  for (const p of file.personas) {
    const u = usernameFromHandle(p.handle);
    if (!USERNAME_RE.test(u)) throw new Error(`persona "${p.persona_name}": handle ${p.handle} is not a valid Lokips username`);
    if (seen.has(u)) throw new Error(`duplicate handle ${p.handle}`);
    seen.add(u);
    personaKindOf(p.persona_name); // throws on an unknown kind
  }

  for (const p of file.personas) {
    const username = usernameFromHandle(p.handle);
    await db.transaction(async () => {
      const existing = await db
        .prepare('SELECT id, is_bot FROM users WHERE username = ?')
        .get<{ id: string; is_bot: number }>(username);
      if (existing && existing.is_bot !== 1) {
        report.conflicts.push({ handle: p.handle, reason: `@${username} belongs to a real user — not converted` });
        return;
      }
      let userId = existing?.id;
      if (!userId) {
        userId = makeId('usr');
        // A secret nobody ever sees: the account cannot be logged into.
        const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
        await db
          .prepare(
            `INSERT INTO users (id, name, username, email, password_hash, bio, is_onboarded, email_verified, email_verified_at,
                                type, joined_date, created_at, updated_at, is_bot, allow_messages, who_can_message)
             VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, 'individual', ?, ?, ?, 1, 1, 'following')`,
          )
          .run(userId, p.display_name, username, `${username}@${BOT_EMAIL_DOMAIN}`, passwordHash, p.bio, now, new Date(now).toISOString(), now, now);
      } else if (opts.update) {
        await db
          .prepare(
            `UPDATE users SET name = ?, bio = ?, allow_messages = 1, who_can_message = 'following', updated_at = ?
              WHERE id = ?`,
          )
          .run(p.display_name, p.bio, now, userId);
      }

      const fields = {
        persona_name: p.persona_name,
        persona_kind: personaKindOf(p.persona_name),
        political_rules_apply: politicalNames.has(p.persona_name.trim().toLowerCase()) ? 1 : 0,
        beat: p.beat ?? null,
        category: p.category ?? null,
        category_sort: p.sort ?? 0,
        like_keywords_json: JSON.stringify(p.like_keywords),
        persona_brief: p.persona_brief,
        tone: p.tone,
        topics_json: JSON.stringify(p.topics),
        post_types_json: JSON.stringify(p.post_types),
        reply_style: p.reply_style,
        reply_scope_json: JSON.stringify(p.reply_scope),
        skip_topics_json: JSON.stringify(p.skip_topics),
        requires_source_feed: p.requires_source_feed ? 1 : 0,
        numbers_mode: p.numbers_mode ?? d.numbers_mode,
        coverage_rules: p.coverage_rules ?? null,
        example_posts_json: JSON.stringify(p.example_posts),
        example_replies_json: JSON.stringify(p.example_replies),
        extra_rules: p.compliance_note ?? null,
        source_feed_types_json: JSON.stringify(p.source_feed_types),
        posts_per_day: p.posts_per_day ?? d.posts_per_day,
        replies_per_day: p.replies_per_day ?? d.replies_per_day,
        likes_per_day: p.likes_per_day ?? d.likes_per_day,
        active_start_ist: d.active_hours_ist.start,
        active_end_ist: d.active_hours_ist.end,
        min_gap_post_minutes: d.min_gap_between_posts_minutes,
        min_gap_any_minutes: d.min_gap_between_any_actions_minutes,
      };
      const cols = Object.keys(fields);
      const vals = Object.values(fields);

      const persona = await db.prepare('SELECT id FROM bot_personas WHERE user_id = ?').get<{ id: string }>(userId);
      if (!persona) {
        await db
          .prepare(
            `INSERT INTO bot_personas (id, user_id, ${cols.join(', ')}, created_at, updated_at)
             VALUES (?, ?, ${cols.map(() => '?').join(', ')}, ?, ?)`,
          )
          .run(makeId('bpe'), userId, ...vals, now, now);
        report.created.push(p.handle);
      } else if (opts.update) {
        await db
          .prepare(`UPDATE bot_personas SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
          .run(...vals, now, persona.id);
        report.updated.push(p.handle);
      } else {
        report.unchanged.push(p.handle);
      }
    })();
  }

  for (const [key, rules] of [
    ['global', file.global_rules],
    ['political', file.political_rules.rules],
  ] as const) {
    const r = await db
      .prepare(
        opts.update
          ? `INSERT INTO bot_rules (key, rules_json, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (key) DO UPDATE SET rules_json = EXCLUDED.rules_json, updated_at = EXCLUDED.updated_at`
          : 'INSERT INTO bot_rules (key, rules_json, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING',
      )
      .run(key, JSON.stringify(rules), now);
    if (r.changes) report.rules = opts.update ? 'updated' : 'created';
  }
  await db.prepare('INSERT INTO bot_settings (id) VALUES (1) ON CONFLICT DO NOTHING').run();

  /**
   * Personas the file no longer lists (internal accounts pack section 1:
   * "stop all their activity ... bot_personas.active = false" before deleting).
   *
   * **Opt-in**, because the default has to stay safe: seeding a partial file —
   * one persona, say, while testing — would otherwise silently stop every
   * other account. It only ever deactivates; nothing here deletes a persona,
   * a user or a post. Deleting the accounts is a separate, irreversible step
   * run by hand (docs/bots/internal-accounts-todo.md).
   */
  if (opts.deactivateMissing) {
    const keep = file.personas.map((p) => p.persona_name);
    const rows = await db
      .prepare(
        `UPDATE bot_personas SET is_active = 0, updated_at = ?
          WHERE is_active = 1 AND persona_name <> ALL(?)
          RETURNING persona_name`,
      )
      .all<{ persona_name: string }>(now, keep);
    report.deactivated = rows.map((r) => r.persona_name);
  }

  return report;
}
