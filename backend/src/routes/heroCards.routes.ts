import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { getDb } from '../db.js';
import { env, adminOrigins } from '../env.js';

/**
 * Curated Search cards — the admin panel's API (admin.lokips.com/) and the
 * News tab's public read. Spec: "Lokips Admin Panel — Developer Handoff"
 * (2026-10-09), §10 (API) and §11 (data rules); `GET /trending` lives in
 * trending.routes.ts.
 *
 *   GET    /admin/me                 → { email }               (panel's "test connection")
 *   POST   /admin/hero-cards         → 201 { id, slot, created_at } — goes live now,
 *                                      retiring the slot's live card in the same transaction
 *   GET    /admin/hero-cards         → { cards } last 50, newest first, incl. retired
 *   GET    /admin/hero-cards/active  → { cards } at most one per slot (what the app sees)
 *   DELETE /admin/hero-cards/:id     → { ok, id } — sets expires_at = NOW(); the row stays
 *   GET    /news                     → { heroes, features } (public, 60 s cache)
 *
 * This contract is the handoff's, not this API's house style, on purpose: the
 * panel (and its SQL fallback) speak it, so bodies are snake_case and errors
 * are `{ error: '<code>', details? }` rather than Fastify's default
 * `{ statusCode, code, error, message }`. Don't "normalise" either side alone —
 * `admin.lokips.com/src/api.ts` is the other half.
 *
 * Auth is NOT the user JWT: each admin has a personal bearer token from
 * ADMIN_TOKENS ("token:email" pairs). `created_by` is always that email,
 * server-side. Upgrade path: replace `requireAdmin`; routes only read
 * `req.adminEmail`.
 */

const SLOTS = ['trending_hero', 'news_hero_1', 'news_hero_2', 'news_feature_1', 'news_feature_2', 'news_feature_3'] as const;
type Slot = (typeof SLOTS)[number];

/** Which kinds each slot accepts (handoff §11). */
const SLOT_KINDS: Record<Slot, string[]> = {
  trending_hero: ['topic_broadcast'],
  news_hero_1: ['topic_broadcast'],
  news_hero_2: ['topic_broadcast', 'external_article'],
  news_feature_1: ['external_article'],
  news_feature_2: ['external_article'],
  news_feature_3: ['external_article'],
};

const BADGE_COLORS = ['blue', 'dark', 'red'];

const LIMITS = { badge_label: 32, headline: 160, hashtag: 64, article_source: 48, article_url: 2048, cta_label: 20, chip: 24, chips_max: 4 };

/** Postgres `integer` ceiling — post_count or an id past it would 500. */
const PG_INT_MAX = 2_147_483_647;

export interface HeroCardInput {
  slot: Slot;
  kind: 'topic_broadcast' | 'external_article';
  badge_label: string;
  badge_color: string;
  headline: string;
  hashtag: string | null;
  article_url: string | null;
  article_source: string | null;
  chips: string[];
  post_count: number;
  cta_label: string;
  expires_at: string | null;
}

/**
 * Only http/https. The URL opens when someone taps the card, so this is what
 * keeps `javascript:` / `data:` / `file:` out of three clients. They re-check
 * the scheme before opening anyway (defence in depth).
 */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * The handoff's `validate.js`, which it calls the spec ("mirror it exactly"):
 * lenient on shape (trims, adds the `#`, defaults the colour, floors the
 * count, ignores unknown fields) and returns EVERY problem at once, so the
 * panel can list them. The panel's `src/validate.ts` mirrors this; change both.
 * Deviation: post_count is also capped at Postgres's integer max.
 */
export function validateHeroCard(body: unknown): { ok: true; card: HeroCardInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const slot = str(b.slot);
  const kind = str(b.kind);
  const badge_label = str(b.badge_label);
  const badge_color = str(b.badge_color) || 'blue';
  const headline = str(b.headline);
  const cta_label = str(b.cta_label);
  let hashtag: string | null = str(b.hashtag) || null;
  const article_url = str(b.article_url) || null;
  const article_source = str(b.article_source) || null;

  if (!(SLOTS as readonly string[]).includes(slot)) errors.push(`slot must be one of: ${SLOTS.join(', ')}`);
  const kinds = SLOT_KINDS[slot as Slot];
  if (kinds && !kinds.includes(kind)) errors.push(`slot ${slot} accepts kind: ${kinds.join(' or ')}`);

  if (!badge_label) errors.push('badge_label is required');
  if (!headline) errors.push('headline is required');
  if (!cta_label) errors.push('cta_label is required');
  if (!BADGE_COLORS.includes(badge_color)) errors.push(`badge_color must be one of: ${BADGE_COLORS.join(', ')}`);

  if (badge_label.length > LIMITS.badge_label) errors.push(`badge_label max ${LIMITS.badge_label} chars`);
  if (headline.length > LIMITS.headline) errors.push(`headline max ${LIMITS.headline} chars`);
  if (cta_label.length > LIMITS.cta_label) errors.push(`cta_label max ${LIMITS.cta_label} chars`);

  if (kind === 'topic_broadcast') {
    // One or more tags however typed ("Delhi, #JantarMantar") → "#Delhi #JantarMantar";
    // the card's tap searches them all (search.routes.ts).
    hashtag = (hashtag ?? '').split(/[\s,]+/).map((t) => t.replace(/^#+/, '')).filter(Boolean).map((t) => `#${t}`).join(' ') || null;
    if (!hashtag) errors.push('hashtag is required for topic_broadcast');
    if (hashtag && hashtag.length > LIMITS.hashtag) errors.push(`hashtag max ${LIMITS.hashtag} chars`);
  }
  if (kind === 'external_article') {
    if (!article_url) errors.push('article_url is required for external_article');
    else if (!isSafeHttpUrl(article_url)) errors.push('article_url must start with https:// or http://');
    else if (article_url.length > LIMITS.article_url) errors.push('article_url too long');
    if (!article_source) errors.push('article_source is required for external_article');
    else if (article_source.length > LIMITS.article_source) errors.push(`article_source max ${LIMITS.article_source} chars`);
  }

  const chips = (Array.isArray(b.chips) ? b.chips : []).map(str).filter(Boolean);
  if (chips.length > LIMITS.chips_max) errors.push(`max ${LIMITS.chips_max} chips`);
  if (chips.some((c) => c.length > LIMITS.chip)) errors.push(`each chip max ${LIMITS.chip} chars`);

  const n = Number(b.post_count);
  const post_count = Number.isFinite(n) ? Math.min(PG_INT_MAX, Math.max(0, Math.floor(n))) : 0;

  let expires_at: string | null = null;
  if (b.expires_at) {
    const d = new Date(b.expires_at as string);
    if (isNaN(d.getTime())) errors.push('expires_at is not a valid date');
    else if (d.getTime() <= Date.now()) errors.push('expires_at must be in the future');
    else expires_at = d.toISOString();
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    card: {
      slot: slot as Slot,
      kind: kind as HeroCardInput['kind'],
      badge_label,
      badge_color,
      headline,
      hashtag: kind === 'topic_broadcast' ? hashtag : null,
      article_url: kind === 'external_article' ? article_url : null,
      article_source: kind === 'external_article' ? article_source : null,
      chips,
      post_count,
      cta_label,
      expires_at,
    },
  };
}

// ── Internal accounts (Lokips_Internal_Accounts_Profiles.md, 5 Nov 2026) ─────

/** The pack's category order (section 2), which is also the tab's order. */
const INTERNAL_CATEGORIES = ['politics', 'news', 'business', 'markets', 'cricket', 'startups'] as const;
type InternalCategory = (typeof INTERNAL_CATEGORIES)[number];

const INTERNAL_CATEGORY_LABEL: Record<string, string> = {
  politics: 'Politics',
  news: 'News',
  business: 'Business news',
  markets: 'Markets',
  cricket: 'Cricket',
  startups: 'Startups & tech',
};

interface InternalAccountRow {
  username: string;
  name: string;
  bio: string | null;
  avatar_url: string | null;
  category: string | null;
  category_sort: number;
  beat: string | null;
  tone: string;
  like_keywords_json: string;
  posts_per_day: number;
  replies_per_day: number;
  likes_per_day: number;
}

/** A hand-edited row must not take the whole tab down. */
function parseLikeKeywords(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/** Parse ADMIN_TOKENS ("token:email,…"). The email is after the LAST colon. */
function loadTokens(warn: (msg: string) => void): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of env.ADMIN_TOKENS.split(',').map((s) => s.trim()).filter(Boolean)) {
    const idx = entry.lastIndexOf(':');
    if (idx <= 0) continue;
    const token = entry.slice(0, idx).trim();
    const email = entry.slice(idx + 1).trim();
    if (token.length < 32) {
      warn(`[admin] ignoring short token for ${email} — use openssl rand -hex 32`);
      continue;
    }
    map.set(token, email);
  }
  if (map.size === 0) warn('[admin] ADMIN_TOKENS is empty — every /admin request will be refused');
  return map;
}

declare module 'fastify' {
  interface FastifyRequest {
    adminEmail?: string;
  }
}

/** Every live card, from the view. `chips` is a text[] → JS array via pg. */
const ACTIVE_SQL = 'SELECT * FROM v_active_hero_cards';
export const activeCards = async (slots: readonly string[]) =>
  getDb().prepare(`${ACTIVE_SQL} WHERE slot = ANY (?::text[]) ORDER BY slot`).all(slots);

const routes: FastifyPluginAsync = async (app) => {
  const tokens = loadTokens((msg) => app.log.warn(msg));

  // Constant-time compare so a token check doesn't leak timing.
  const findAdmin = (presented: string): string | null => {
    const p = Buffer.from(presented);
    for (const [token, email] of tokens) {
      const t = Buffer.from(token);
      if (t.length === p.length && timingSafeEqual(t, p)) return email;
    }
    return null;
  };

  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    // A browser request from anywhere but the panel is refused even with a
    // valid token. Native/curl requests send no Origin and pass.
    const origin = req.headers.origin;
    if (origin && !adminOrigins.includes(origin)) {
      return reply.code(403).send({ error: 'cors_blocked', message: `Origin ${origin} not allowed` });
    }
    const m = (req.headers.authorization ?? '').match(/^Bearer\s+(\S+)$/i);
    if (!m) return reply.code(401).send({ error: 'missing_token', message: 'Send Authorization: Bearer <token>' });
    const email = findAdmin(m[1]);
    if (!email) return reply.code(403).send({ error: 'invalid_token', message: 'Token not recognised' });
    req.adminEmail = email;
  };

  // 60 writes/min (handoff §10). Keyed per client IP by the global limiter's
  // keyGenerator — with a handful of admins, that is per admin in practice.
  const writeLimit = { rateLimit: { max: 60, timeWindow: '1 minute' } };

  app.get('/admin/me', { preHandler: requireAdmin }, async (req) => ({ email: req.adminEmail }));

  /**
   * `GET /admin/internal-accounts` — the Internal accounts tab on
   * admin.lokips.com (`Lokips_Internal_Accounts_Profiles.md`, Bapu, 5 Nov 2026).
   *
   * **It lives in this file, which is otherwise about hero cards, because this
   * is where `/admin/*` is.** `requireAdmin` closes over the ADMIN_TOKENS map
   * built when this plugin registers, so a separate file would have to
   * re-implement the token parsing and the constant-time compare — two copies
   * of an auth check is a worse trade than one off-topic route.
   *
   * It is deliberately **not** on the adminras API (`src/admin/`): that process
   * connects as `lokips_admin_api`, which may read exactly five columns of
   * `users` (`id, is_bot, is_internal, status, deleted_at`) and is asserted at
   * setup time to be unable to read more. Serving names, bios and photos from
   * there would mean widening that grant for every user on the platform, real
   * ones included, to show ten house accounts.
   *
   * Read-only. Profiles are set by seeding `docs/bots/personas.json` and by
   * uploading photos through the normal profile-photo flow, so there is
   * nothing here to write and no way to edit an account by accident.
   */
  app.get('/admin/internal-accounts', { preHandler: requireAdmin }, async () => {
    const rows = (await getDb()
      .prepare(
        `SELECT u.username, u.name, u.bio, u.avatar_url,
                p.category, p.category_sort, p.beat, p.tone,
                p.like_keywords_json, p.posts_per_day, p.replies_per_day, p.likes_per_day
           FROM bot_personas p
           JOIN users u ON u.id = p.user_id
          WHERE p.is_active = 1 AND u.deleted_at IS NULL`,
      )
      .all()) as InternalAccountRow[];

    const accounts = rows
      .map((r) => ({
        handle: r.username,
        displayName: r.name,
        bio: r.bio ?? '',
        // Null, never "": an empty string is not a URL and a client cannot
        // tell it from one. @reetucartel has no photo yet.
        avatarUrl: r.avatar_url || null,
        category: r.category,
        categoryLabel: r.category ? (INTERNAL_CATEGORY_LABEL[r.category] ?? r.category) : null,
        position: r.category_sort,
        beat: r.beat,
        voice: r.tone,
        likeKeywords: parseLikeKeywords(r.like_keywords_json),
        limits: {
          postsPerDay: r.posts_per_day,
          repliesPerDay: r.replies_per_day,
          likesPerDay: r.likes_per_day,
        },
      }))
      .sort((a, b) => {
        // A persona with no category sorts last rather than vanishing: that is
        // a seeding mistake, and the tab is where it should be visible.
        const ai = INTERNAL_CATEGORIES.indexOf(a.category as InternalCategory);
        const bi = INTERNAL_CATEGORIES.indexOf(b.category as InternalCategory);
        const an = ai < 0 ? INTERNAL_CATEGORIES.length : ai;
        const bn = bi < 0 ? INTERNAL_CATEGORIES.length : bi;
        return an - bn || a.position - b.position || a.handle.localeCompare(b.handle);
      });

    const categories = INTERNAL_CATEGORIES.filter((id) => accounts.some((a) => a.category === id)).map((id) => ({
      id,
      label: INTERNAL_CATEGORY_LABEL[id],
      count: accounts.filter((a) => a.category === id).length,
    }));

    return { categories, accounts };
  });

  app.post('/admin/hero-cards', { preHandler: requireAdmin, config: writeLimit }, async (req, reply) => {
    const result = validateHeroCard(req.body);
    if (!result.ok) return reply.code(400).send({ error: 'validation_failed', details: result.errors });
    const c = result.card;
    const db = getDb();
    let created = undefined as { id: number; slot: string; created_at: Date } | undefined;
    try {
      // One live card per slot: retire what's live, then insert. Without the
      // retire, an older card would silently come back when a newer one expires.
      await db.transaction(async () => {
        await db
          .prepare(`UPDATE curated_hero_cards SET expires_at = NOW() WHERE slot = ? AND (expires_at IS NULL OR expires_at > NOW())`)
          .run(c.slot);
        created = await db
          .prepare(
            `INSERT INTO curated_hero_cards
               (slot, kind, badge_label, badge_color, headline, hashtag, article_url, article_source,
                chips, post_count, cta_label, expires_at, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::text[], ?, ?, ?, ?)
             RETURNING id, slot, created_at`,
          )
          .get(
            c.slot, c.kind, c.badge_label, c.badge_color, c.headline, c.hashtag, c.article_url, c.article_source,
            c.chips, c.post_count, c.cta_label, c.expires_at, req.adminEmail,
          );
      })();
    } catch (err) {
      req.log.error({ err }, '[admin] hero card insert failed');
      return reply.code(500).send({ error: 'db_error', message: 'Could not save card' });
    }
    req.log.info({ admin: req.adminEmail, id: created!.id, slot: c.slot }, '[admin] hero card published');
    return reply.code(201).send(created);
  });

  app.get('/admin/hero-cards', { preHandler: requireAdmin }, async () => ({
    cards: await getDb()
      .prepare(
        `SELECT id, slot, kind, badge_label, badge_color, headline, hashtag, article_url, article_source,
                chips, post_count, cta_label, expires_at, created_by, created_at
           FROM curated_hero_cards ORDER BY created_at DESC LIMIT 50`,
      )
      .all(),
  }));

  app.get('/admin/hero-cards/active', { preHandler: requireAdmin }, async () => ({
    cards: await getDb().prepare(`${ACTIVE_SQL} ORDER BY slot`).all(),
  }));

  app.delete<{ Params: { id: string } }>(
    '/admin/hero-cards/:id',
    { preHandler: requireAdmin, config: writeLimit },
    async (req, reply) => {
      const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : 0;
      if (!Number.isSafeInteger(id) || id <= 0 || id > PG_INT_MAX) return reply.code(400).send({ error: 'bad_id' });
      const { changes } = await getDb().prepare('UPDATE curated_hero_cards SET expires_at = NOW() WHERE id = ?').run(id);
      if (changes === 0) return reply.code(404).send({ error: 'not_found' });
      req.log.info({ admin: req.adminEmail, id }, '[admin] hero card taken down');
      return { ok: true, id };
    },
  );

  // Public. The #news user posts under these come from the existing
  // GET /posts/news, unchanged.
  app.get('/news', async (_req, reply) => {
    const rows = await activeCards(['news_hero_1', 'news_hero_2', 'news_feature_1', 'news_feature_2', 'news_feature_3']);
    reply.header('Cache-Control', 'public, max-age=60');
    return {
      heroes: rows.filter((r) => r.slot.startsWith('news_hero_')),
      features: rows.filter((r) => r.slot.startsWith('news_feature_')),
    };
  });
};

export default routes;
