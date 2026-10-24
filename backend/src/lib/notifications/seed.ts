import type { Db } from '../../db.js';
import { makeId } from '../paginate.js';
import { RULES } from './rules.js';
import { loadDeck } from './render.js';
import { SEED_BANNED_WORDS } from '../../admin/copyRules.js';

/**
 * One-time seed of the notification configuration tables — admin spec 7.1,
 * 7.3 and the three automations in 8.4.
 *
 * Everything here is **derived**, not retyped:
 *
 * - the copy comes from `config/notification_templates.json`, the same deck the
 *   engine renders from today;
 * - `category` and `can_disable` come from the engine's own `RULES`, so the
 *   portal cannot disagree with the engine about what a type is;
 * - `variables` are scanned out of the copy itself.
 *
 * A second hand-maintained list of 56 types with their categories would be
 * wrong within a month, and wrong in a way nothing would catch.
 *
 * Idempotent: every statement is ON CONFLICT DO NOTHING, so a re-run adds
 * nothing and — importantly — never overwrites copy an admin has since edited.
 */

/** Section 7.1 and the Opinions removal: these are not seeded. */
function isOpinionsTemplate(key: string): boolean {
  return key.includes('opinion') || key.includes('topic');
}

/** Section 7.1's area rules, in their stated order — the first match wins. */
export function areaFor(key: string): string {
  if (key.includes('drop')) return 'drops';
  if (key.startsWith('wn_') || key.includes('_wn_')) return 'web_network';
  if (key.startsWith('tx_')) return 'account';
  if (key.startsWith('nudge_') || key.startsWith('reengage_') || key.startsWith('inapp_')) {
    return 'nudges';
  }
  return 'social';
}

/** "drop_like" → "Drop like". A label, not an identifier. */
export function labelFor(key: string): string {
  const words = key.replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every `{variable}` used anywhere in a template's copy. */
export function variablesIn(...texts: (string | undefined | null)[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const match of (text ?? '').matchAll(/\{([a-z0-9_]+)\}/gi)) found.add(match[1]);
  }
  return [...found].sort();
}

/**
 * Preview values for the editor. Only the variables the deck actually uses.
 * Chosen to be realistic lengths, because the editor's preview is how someone
 * notices a title that overflows once a real name is substituted.
 */
const SAMPLES: Record<string, string> = {
  name: 'Ananya',
  count: '12',
  event: 'IND vs AUS Wankhede',
  topic: 'GenZvoice',
  tool: 'Resume Builder',
  snippet: 'this is going to be good',
  amount: '₹1,200',
  days: '3',
  views: '1.2K',
  minutes: '30',
  plan: 'Premium',
};

export async function seedNotificationConfig(db: Db): Promise<void> {
  const now = Date.now();

  // ── Rules: the single row the engine reads ───────────────────────────────
  // Defaults match Notifications v3's constants (cap 5, quiet 00:00-08:00,
  // 40/90), so seeding changes no behaviour — it only makes them editable.
  await db
    .prepare(
      `INSERT INTO notification_rules (id, banned_words, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT (id) DO NOTHING`,
    )
    .run(SEED_BANNED_WORDS as unknown as string[], now);

  // ── Templates ────────────────────────────────────────────────────────────
  const deck = loadDeck();
  for (const [key, variants] of Object.entries(deck.templates)) {
    if (isOpinionsTemplate(key)) continue;
    const a = variants.A;
    // A type with no A variant has nothing to edit and nothing to send.
    if (!a) continue;

    const rule = RULES[key];
    const vars = variablesIn(
      a.title, a.body,
      variants.B?.title, variants.B?.body,
      variants.grouped?.title, variants.grouped?.body,
    );
    const samples: Record<string, string> = {};
    for (const v of vars) if (SAMPLES[v]) samples[v] = SAMPLES[v];

    await db
      .prepare(
        `INSERT INTO notification_templates
           (key, name, category, area, enabled, can_disable,
            a_title, a_body, b_title, b_body, grouped_title, grouped_body,
            variables, sample_values, version, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, 1, ?)
         ON CONFLICT (key) DO NOTHING`,
      )
      .run(
        key,
        labelFor(key),
        // An unknown key cannot happen while the deck and RULES agree; if one
        // ever does, 'capped_activity' is the conservative guess because it is
        // subject to the daily cap rather than exempt from it.
        rule?.category ?? 'capped_activity',
        areaFor(key),
        // Section 7.1: can_disable is false for the types that must always
        // send. The engine already encodes exactly that as "has no preference
        // toggle" (rules.ts, Notifications v3 section 2.8), so this reads the
        // engine rather than keeping a second list of payment and security
        // types that someone would forget to extend.
        rule && rule.pref === undefined ? 0 : 1,
        a.title,
        a.body,
        variants.B?.title ?? null,
        variants.B?.body ?? null,
        variants.grouped?.title ?? null,
        variants.grouped?.body ?? null,
        vars as unknown as string[],
        JSON.stringify(samples),
        now,
      );

    // Version 1, authored by nobody — the API reports `by` as "Lokips".
    await db
      .prepare(
        `INSERT INTO notification_template_versions (key, version, title, body, by, at)
         VALUES (?, 1, ?, ?, NULL, ?)
         ON CONFLICT (key, version) DO NOTHING`,
      )
      .run(key, a.title, a.body, now);
  }

  // ── The three seeded automations (section 8.4), all switched off ─────────
  // Copy taken from the frontend's sample data so the portal shows the same
  // words whether or not it is in mock mode.
  const AUTOMATIONS: Array<{
    name: string;
    trigger: string;
    cancelIf: string | null;
    delayValue: number;
    delayUnit: 'minutes' | 'hours' | 'days';
    title: string;
    body: string;
    deepLink: string;
    goalEvent: string | null;
    goalWithinHours: number | null;
  }> = [
    {
      name: 'Add a profile photo',
      trigger: 'left_edit_profile',
      cancelIf: 'profile_photo_added',
      delayValue: 10,
      delayUnit: 'minutes',
      title: 'Add a profile photo',
      body: 'People are more likely to follow you back when they can see who you are.',
      deepLink: 'edit_profile',
      goalEvent: 'profile_photo_added',
      goalWithinHours: 24,
    },
    {
      name: 'Post your first drop',
      trigger: 'signed_up',
      cancelIf: 'posted_drop',
      delayValue: 1,
      delayUnit: 'days',
      title: 'Share your first drop',
      body: 'Drops disappear in 24 hours. Post something from your day.',
      deepLink: 'drop_composer',
      goalEvent: 'posted_drop',
      goalWithinHours: 24,
    },
    {
      name: 'Try Web Network',
      trigger: 'signed_up',
      cancelIf: 'searched_web_network',
      delayValue: 3,
      delayUnit: 'days',
      title: 'Find an AI tool on Web Network',
      body: 'Search a thousand AI tools, read reviews and publish your own.',
      deepLink: 'web_network',
      goalEvent: 'searched_web_network',
      goalWithinHours: 24,
    },
  ];

  for (const a of AUTOMATIONS) {
    const exists = await db
      .prepare('SELECT id FROM automations WHERE name = ?')
      .get<{ id: string }>(a.name);
    if (exists) continue;
    await db
      .prepare(
        `INSERT INTO automations
           (id, name, enabled, trigger_event, conditions, delay_value, delay_unit,
            cancel_if_event, title, body, deep_link, frequency,
            goal_event, goal_within_hours, updated_at, created_at)
         VALUES (?, ?, 0, ?, '[]'::jsonb, ?, ?, ?, ?, ?, ?, 'once', ?, ?, ?, ?)`,
      )
      .run(
        makeId('aut'),
        a.name,
        a.trigger,
        a.delayValue,
        a.delayUnit,
        a.cancelIf,
        a.title,
        a.body,
        a.deepLink,
        a.goalEvent,
        a.goalWithinHours,
        now,
        now,
      );
  }
}
