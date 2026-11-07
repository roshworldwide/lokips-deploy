import type { FastifyPluginAsync } from 'fastify';
import { trackServer } from '../lib/analytics/track.js';
import { z } from 'zod';
import { getDb } from '../db.js';
import { currentUserId, optionalUser, requireUser, tryCurrentUserId } from '../auth/middleware.js';
import { BadRequest, Forbidden, NotFound } from '../lib/errors.js';
import { parseBody, parseParams, parseQuery, IdParam } from '../lib/validate.js';
import { makeId, decodeCursor, encodeCursor } from '../lib/paginate.js';
import { expandTokens, QUALIFIER_STOPWORDS } from '../lib/searchExpand.js';
import { generateSearchAnswer } from '../lib/searchAnswer.js';
import { planSearchInsight, tiersFor, type AiInsightMeta } from '../lib/searchInsight.js';
import { pushTo } from '../lib/pushNotify.js';
import { hiddenUserIds } from '../lib/blocks.js';
import { personBadges, stubBadges } from '../lib/serializers.js';
import { inactiveOwnerIds } from '../lib/accountStatus.js';
import { noteDiwaliLike } from '../lib/refer.js';
import { isPrivateRef, privateRefId, readPrivateObject, signPrivateUrl } from '../lib/storage.js';

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `t-${Date.now().toString(36)}`;

const CreateToolBody = z
  .object({
    name: z.string().trim().min(1).max(120),
    tagline: z.string().max(200).default(''),
    description: z.string().max(8000).default(''),
    category: z.string().max(60).optional(),
    image: z.string().url().nullable().optional(),
    websiteUrl: z.string().url().nullable().optional(),
    priceInr: z.number().int().min(0).max(10_000_000).default(0),
    isPublished: z.boolean().default(false),
    tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  })
  .strict();

const UpdateToolBody = CreateToolBody.partial();

const ListQuery = z
  .object({
    // 100-WORD queries (client 2026-08-01): the old 80-char cap rejected any
    // real sentence typed into the Web Network AI search. Chars are bounded
    // loosely here; the handler caps at 100 words.
    q: z.string().max(1200).optional(),
    category: z.string().max(60).optional(),
    ownerId: z.string().max(128).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    // Opaque keyset cursor (`<createdAt>_<id>`, base64url) for the next page.
    cursor: z.string().max(200).optional(),
  })
  .strict();

const CommentBody = z.object({ content: z.string().trim().min(1).max(2000) }).strict();
const ReportBody = z.object({ reason: z.string().min(1).max(500) }).strict();
const CollabBody = z.object({ message: z.string().max(2000).optional() }).strict();
/** Owner-initiated invite: address the invitee by id or by handle. */
const InviteBody = z
  .object({
    userId: z.string().min(1).max(128).optional(),
    username: z.string().min(1).max(60).optional(),
    message: z.string().max(2000).optional(),
  })
  .strict()
  .refine((b) => !!(b.userId || b.username), 'userId or username is required');
const CollabActionParam = z.object({ id: z.string().min(1).max(128), requestId: z.string().min(1).max(128) }).strict();
const VersionBody = z
  .object({
    version: z.string().trim().min(1).max(40),
    notes: z.string().max(2000).optional(),
    // Three accepted forms: an absolute URL (public Supabase storage), the
    // local-disk form "/uploads/…" (z.string().url() alone rejected the latter,
    // so dev/self-hosted setups could never attach a file to a version), or the
    // `private:<id>` reference POST /uploads returns for a private upload —
    // which is the form project libraries should now use (checklist 4.4).
    fileUrl: z
      .string()
      .max(2048)
      .refine(
        (v) => /^https?:\/\//.test(v) || v.startsWith('/') || /^private:[A-Za-z0-9._-]+$/.test(v),
        'must be a URL, a site-relative path, or a private upload reference',
      )
      .optional(),
  })
  .strict();
const VersionActionParam = z.object({ id: z.string().min(1).max(128), versionId: z.string().min(1).max(128) }).strict();

export type ToolRow = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string | null;
  image_url: string | null;
  website_url: string | null;
  price_inr: number;
  is_published: number;
  /** migration 024 — maintained by the tool_views trigger. */
  views_count?: number;
  /** tool-database overhaul (2026-09). Already applied to production; nullable on older rows. */
  tier?: 'consumer' | 'professional' | 'enterprise' | null;
  pricing_model?: 'free' | 'freemium' | 'paid' | 'enterprise-quote' | null;
  sub_category?: string | null;
  status?: 'live' | 'unverified' | 'deprecated' | null;
  source?: string | null;
  publisher_name?: string | null;
  publisher_handle?: string | null;
  created_at: number;
  updated_at: number;
};

/**
 * Visibility scope shared by every public read of `tools`: published, and
 * not one of the tools the 2026-09 audit deprecated — those stay in the
 * table for the owner and for review, but never surface. `status` is
 * nullable on rows older than the overhaul, so NULL counts as live.
 */
export const PUBLIC_TOOL_SCOPE = "is_published = 1 AND status IS DISTINCT FROM 'deprecated'";

/**
 * Collapse text that was accidentally submitted twice.
 *
 * Some tool descriptions arrived with the whole body — or a paragraph inside it
 * — repeated verbatim (client report 2026-07-29, "text is duplicated"). Fixing
 * it here rather than in a one-off data migration means every platform reads
 * clean copy immediately, and any future double-paste is absorbed too.
 * Idempotent and whitespace-safe; leaves legitimately repeated short lines
 * (< 40 chars) alone so real content is never eaten.
 */
export function dedupeText(input: string | null | undefined): string {
  const text = (input ?? '').trim();
  if (text.length < 80) return text;

  // 1) The entire body pasted twice, with any whitespace between the halves.
  const half = Math.floor(text.length / 2);
  const first = text.slice(0, half).trim();
  const rest = text.slice(half).trim();
  if (first.length >= 40 && first === rest) return first;

  // 2) Repeated paragraphs (keep first occurrence, preserve order).
  const paras = text.split(/\n\s*\n/);
  if (paras.length > 1) {
    const seen = new Set<string>();
    const kept = paras.filter((p) => {
      const key = p.trim().replace(/\s+/g, ' ');
      if (key.length < 40) return true; // short lines may legitimately repeat
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (kept.length !== paras.length) return kept.join('\n\n').trim();
  }
  return text;
}

export async function decorateTool(row: ToolRow, viewerId: string | null) {
  const db = getDb();
  const owner = (await db.prepare('SELECT id, name, username, avatar_url, is_verified, subscription_tier FROM users WHERE id = ?').get(row.owner_id)) as
    | { id: string; name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string | null }
    | undefined;
  const ownerBadges = personBadges(owner ?? {});
  const tags = ((await db.prepare('SELECT tag FROM tool_tags WHERE tool_id = ?').all(row.id)) as { tag: string }[]).map((r) => r.tag);
  const likes = ((await db.prepare('SELECT COUNT(*) AS c FROM tool_likes WHERE tool_id = ?').get(row.id)) as { c: number }).c;
  const saves = ((await db.prepare('SELECT COUNT(*) AS c FROM tool_saves WHERE tool_id = ?').get(row.id)) as { c: number }).c;
  const comments = ((await db.prepare('SELECT COUNT(*) AS c FROM tool_comments WHERE tool_id = ?').get(row.id)) as { c: number }).c;
  // Accepted collaborators — the tool page shows the list and the count.
  const collaborators = (
    (await db
      .prepare("SELECT COUNT(*) AS c FROM tool_collaboration_requests WHERE tool_id = ? AND status = 'accepted'")
      .get(row.id)) as { c: number }
  ).c;
  let isLiked = false;
  let isSaved = false;
  // 'none' | 'pending' | 'accepted' | 'rejected' — lets the tool page show
  // "Request Sent" instead of offering the button again after a reload.
  let myCollaborationStatus = 'none';
  if (viewerId) {
    isLiked = !!(await db.prepare('SELECT 1 FROM tool_likes WHERE tool_id = ? AND user_id = ?').get(row.id, viewerId));
    isSaved = !!(await db.prepare('SELECT 1 FROM tool_saves WHERE tool_id = ? AND user_id = ?').get(row.id, viewerId));
    const collab = (await db
      .prepare(
        `SELECT status FROM tool_collaboration_requests
         WHERE tool_id = ? AND requester_id = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get(row.id, viewerId)) as { status: string } | undefined;
    if (collab?.status) myCollaborationStatus = collab.status;
  }
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: dedupeText(row.description),
    category: row.category,
    subCategory: row.sub_category ?? null,
    // Tool-database overhaul. Null on user-published tools that predate it
    // and on anything the audit did not tag.
    tier: row.tier ?? null,
    pricingModel: row.pricing_model ?? null,
    status: row.status ?? 'live',
    imageUrl: row.image_url,
    websiteUrl: row.website_url,
    priceInr: row.price_inr,
    isPublished: !!row.is_published,
    tags,
    sellerId: row.owner_id,
    // The seed rows carry their publisher on the row itself (the "Unknown
    // Publisher @unknown" fix); a user-published tool's publisher is its owner.
    publisherName: owner?.name ?? row.publisher_name ?? null,
    publisherHandle: owner?.username ?? row.publisher_handle ?? null,
    publisherAvatar: owner?.avatar_url ?? null,
    // Badges after the publisher's name (handoff 27 Oct 2026, item 6). A seed
    // row's publisher has no account behind it, so it carries none.
    publisherIsVerified: ownerBadges.isVerified,
    publisherPlan: ownerBadges.plan,
    likesCount: likes,
    savesCount: saves,
    commentsCount: comments,
    collaboratorsCount: collaborators,
    // Maintained by the tool_views trigger (migration 024); tools created
    // before it exist with 0 rather than null.
    viewsCount: (row as { views_count?: number }).views_count ?? 0,
    isLiked,
    isSaved,
    myCollaborationStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ─── Relevance-ranked tool search ────────────────────────────────────────────

/** pg_trgm availability, probed once (the extension is optional on some hosts). */
let trgmAvailable: boolean | null = null;
async function hasTrgm(): Promise<boolean> {
  if (trgmAvailable === null) {
    const row = await getDb().prepare("SELECT 1 AS ok FROM pg_extension WHERE extname = 'pg_trgm'").get();
    trgmAvailable = !!row;
  }
  return trgmAvailable;
}

/** Lowercased alphanumeric tokens, capped so a pathological query stays cheap. */
function tokenize(q: string): string[] {
  return (q.toLowerCase().match(/[a-z0-9]+/g) ?? []).slice(0, 8);
}

/**
 * Spell-correct query tokens against the catalogue's OWN vocabulary (distinct
 * tags + category words), via trigram word-similarity. "imge" → "image",
 * "trascription" → "transcription". Only called on the recall path (thin
 * primary results) so the hot path stays a single query. Requires pg_trgm.
 * The vocabulary is ~7k terms at current catalogue size — a scored scan is
 * well under a millisecond of real work.
 */
async function correctTokens(tokens: string[]): Promise<{ tok: string; term: string }[]> {
  let candidates = tokens.filter((t) => t.length >= 4);
  if (candidates.length === 0) return [];
  // Only treat a token as a typo when it matches NOTHING in the corpus. A word
  // with real hits ("write", "video") is a real word — "correcting" it to a
  // similar vocab term ("writing") rewrites valid queries and reads as a bug.
  const unknown = (await getDb()
    .prepare(
      `SELECT tok FROM unnest(?::text[]) AS tok
       WHERE NOT EXISTS (
         SELECT 1 FROM tools
         WHERE ${PUBLIC_TOOL_SCOPE} AND search_tsv @@ plainto_tsquery('english', tok)
       )`,
    )
    .all(candidates)) as { tok: string }[];
  candidates = unknown.map((r) => r.tok);
  if (candidates.length === 0) return [];
  // Vocabulary is SINGLE words (multi-word tags are split), compared with the
  // SYMMETRIC similarity() plus a ±2 length guard. word_similarity() was a trap
  // here: it matched "grammer" to "programmer" at 0.75 (substring extent), so a
  // grammar query got corrected into developer tools. A real typo almost never
  // changes word length by more than 2.
  const rows = (await getDb()
    .prepare(
      `WITH vocab AS (
         SELECT DISTINCT lower(w) AS term FROM tool_tags, unnest(string_to_array(tag, ' ')) AS w
         WHERE w <> '' AND length(w) >= 3
         UNION
         SELECT DISTINCT lower(w) FROM tools, unnest(string_to_array(coalesce(category, ''), ' ')) AS w
         WHERE w <> '' AND length(w) >= 3
       )
       SELECT DISTINCT ON (tok) tok, v.term
       FROM unnest(?::text[]) AS tok
       JOIN vocab v
         -- 0.35: stress-testing found 0.3 let "hindi" → "hinge" through (0.333);
         -- real typos measure higher ("imge"→"image" 0.375, "grammer" 0.45).
         ON similarity(tok, v.term) > 0.35
        AND v.term <> tok
        AND abs(length(v.term) - length(tok)) <= 2
        -- A prefix extension in either direction ("write" → "writer",
        -- "essays" → "essay") is not a typo fix: the recall pass already
        -- prefix-matches tok:*, English stemming folds plurals, and showing
        -- "corrected from write" for a valid word reads as a mistake.
        AND v.term NOT LIKE tok || '%'
        AND tok NOT LIKE v.term || '%'
       ORDER BY tok, similarity(tok, v.term) DESC`,
    )
    .all(candidates)) as { tok: string; term: string }[];
  return rows;
}

/**
 * Score-ranked search over the tools catalogue.
 *
 * Score components (weights tuned on the live 800-tool dataset):
 *   - weighted full-text rank: name(A) > tagline/category(B) > description(C)
 *   - exact / prefix name match: "zapier" must put Zapier first, always
 *   - trigram similarity on the name: typo tolerance ("gramarly" → Grammarly)
 *   - tag matches: each query token matching a tool tag counts (capped)
 *   - category substring match
 *   - popularity (likes) as a small log-scaled tiebreak
 *
 * Recall strategy: the primary pass uses websearch_to_tsquery (AND semantics —
 * precise for multi-word queries). If that returns nothing, a fallback pass
 * OR-s prefix-matched tokens (`tok1:* | tok2:*`) so partially-matching queries
 * still surface the closest tools instead of an empty screen.
 */
async function searchTools(
  raw: string,
  opts: { category?: string; ownerId?: string; viewerIsOwner: boolean; limit: number },
): Promise<{ rows: ToolRow[]; corrections: { tok: string; term: string }[] }> {
  const db = getDb();
  const trgm = await hasTrgm();
  const tokens = tokenize(raw);
  if (tokens.length === 0) return { rows: [], corrections: [] };
  const lower = raw.toLowerCase().trim();
  const likeSafe = `%${raw.replace(/[%_]/g, '')}%`;
  // Intent expansion: everyday words → catalogue vocabulary ("pictures" →
  // "image", "cv" → "resume"), qualifiers ("best free ai tool") stripped.
  // Feeds tag matching + the recall pass; the raw query still drives precision.
  const expanded = (() => {
    const e = expandTokens(tokens);
    return e.length > 0 ? e : tokens;
  })();

  const run = async (tsquery: string, tsqueryArg: string): Promise<ToolRow[]> => {
    // `?` placeholders bind positionally in TEXT order (toPg rewrites them to
    // $1..$n as encountered), so every push() below MUST happen in the same
    // order its placeholder appears in the assembled SQL: score → tsquery →
    // scope → match → limit.
    const params: unknown[] = [];
    const push = (v: unknown) => {
      params.push(v);
      return '?';
    };

    // 1. SELECT score expression (first in text order)
    const scoreParts = [
      `4.0 * ts_rank_cd(t.search_tsv, q.tsq)`,
      `CASE WHEN lower(t.name) = ${push(lower)} THEN 5.0 ELSE 0 END`,
      `CASE WHEN lower(t.name) LIKE ${push(lower.replace(/[%_]/g, ''))} || '%' THEN 1.5 ELSE 0 END`,
      `0.6 * LEAST((SELECT COUNT(*) FROM tool_tags tt WHERE tt.tool_id = t.id AND lower(tt.tag) = ANY(${push(expanded)}::text[])), 3)`,
      `CASE WHEN t.category ILIKE ${push(likeSafe)} THEN 0.8 ELSE 0 END`,
      `0.05 * ln(1 + (SELECT COUNT(*) FROM tool_likes tl WHERE tl.tool_id = t.id))`,
    ];
    // word_similarity matches the query against the best word-bounded substring
    // of the name, so "notoin" scores against "Notion" inside "Notion AI" rather
    // than being diluted by the whole string.
    // CATEGORY-INTENT: query concepts hitting the tool's own category words is
    // the strongest topical signal we have ("song" → music → Music Generation).
    scoreParts.push(
      `0.9 * LEAST((SELECT COUNT(*) FROM unnest(string_to_array(lower(coalesce(t.category, '')), ' ')) cw WHERE cw = ANY(${push(expanded)}::text[])), 2)`,
    );
    // CONCEPT COVERAGE: tools matching MORE distinct query concepts outrank
    // tools matching one concept heavily ("ai video editor" prefers a video
    // editor over a tool that merely says "editor" five times).
    scoreParts.push(
      `0.35 * LEAST((SELECT COUNT(*) FROM unnest(${push(expanded)}::text[]) AS tk WHERE t.search_tsv @@ to_tsquery('english', tk || ':*')), 5)`,
    );
    // PHRASE MATCH: the words in order ("cover letter", "image generation")
    // beat the same words scattered across a description.
    if (tokens.length >= 2) {
      scoreParts.push(`CASE WHEN t.search_tsv @@ phraseto_tsquery('english', ${push(raw)}) THEN 1.5 ELSE 0 END`);
      scoreParts.push(`CASE WHEN t.tagline ILIKE ${push(likeSafe)} THEN 0.7 ELSE 0 END`);
    }
    if (trgm) scoreParts.push(`2.0 * GREATEST(similarity(t.name, ${push(raw)}), word_similarity(${push(raw)}, t.name))`);

    // 2. FROM: the tsquery
    const tsq = `${tsquery}('english', ${push(tsqueryArg)})`;

    // 3. WHERE: visibility scope
    let scope = PUBLIC_TOOL_SCOPE;
    if (opts.ownerId) {
      scope = opts.viewerIsOwner ? `owner_id = ${push(opts.ownerId)}` : `owner_id = ${push(opts.ownerId)} AND ${PUBLIC_TOOL_SCOPE}`;
    }
    if (opts.category) scope += ` AND category = ${push(opts.category)}`;

    // 4. WHERE: match conditions
    const matchParts = [
      `t.search_tsv @@ q.tsq`,
      `t.name ILIKE ${push(likeSafe)}`,
      `EXISTS (SELECT 1 FROM tool_tags tt WHERE tt.tool_id = t.id AND lower(tt.tag) = ANY(${push(expanded)}::text[]))`,
      `t.category ILIKE ${push(likeSafe)}`,
    ];
    if (trgm) matchParts.push(`(similarity(t.name, ${push(raw)}) > 0.25 OR word_similarity(${push(raw)}, t.name) > 0.4)`);

    const sql = `
      SELECT t.*, (${scoreParts.join(' + ')}) AS search_score
      FROM tools t, (SELECT ${tsq} AS tsq) q
      WHERE ${scope} AND (${matchParts.join(' OR ')})
      ORDER BY search_score DESC, t.created_at DESC
      LIMIT ${push(opts.limit)}`;
    return (await db.prepare(sql).all(...params)) as ToolRow[];
  };

  // Precise pass: websearch AND semantics over CONTENT tokens — filler words
  // ("new", "my") must not veto the AND match ("learn a new language" would
  // otherwise exclude every tool that never says "new"). Name lookups are
  // unaffected: exact/prefix/ILIKE/trigram channels all still see the raw query.
  const contentText = tokens.filter((t) => !QUALIFIER_STOPWORDS.has(t)).join(' ') || raw;
  const primary = await run('websearch_to_tsquery', contentText);
  // Recall fallback fires not only on ZERO results but whenever the precise
  // pass is thin — a single weak AND-match must not block obviously-related
  // tools. The fallback searches the EXPANDED vocabulary (synonyms/intent) plus
  // any spell-corrected tokens, OR-ed with prefix matching.
  if (primary.length >= 5 || (tokens.length < 2 && expanded.length < 2 && primary.length > 0)) {
    return { rows: primary, corrections: [] };
  }
  const recallTokens = new Set(expanded);
  const corrections = trgm ? await correctTokens(expanded) : [];
  for (const c of corrections) recallTokens.add(c.term);
  const fallback = await run('to_tsquery', [...recallTokens].map((t) => `${t}:*`).join(' | '));
  const seen = new Set(primary.map((r) => r.id));
  const rows = [...primary, ...fallback.filter((r) => !seen.has(r.id))].slice(0, opts.limit);
  // Only report corrections that changed a token THE USER TYPED (not one our
  // own synonym expansion introduced) — that's what "showing results for" means.
  const typed = new Set(tokens);
  return { rows, corrections: corrections.filter((c) => typed.has(c.tok)) };
}

const routes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const body = parseBody(req, CreateToolBody);
    const db = getDb();
    let slug = slugify(body.name);
    if (await db.prepare('SELECT 1 FROM tools WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString(36)}`;
    const id = makeId('tol');
    const now = Date.now();
    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO tools (id, owner_id, name, slug, tagline, description, category, image_url, website_url, price_inr, is_published, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        userId,
        body.name,
        slug,
        body.tagline,
        body.description,
        body.category ?? null,
        body.image ?? null,
        body.websiteUrl ?? null,
        body.priceInr,
        body.isPublished ? 1 : 0,
        now,
        now,
      );
      const ins = db.prepare('INSERT INTO tool_tags (tool_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
      for (const t of body.tags) await ins.run(id, t);
    })();
    const row = (await db.prepare('SELECT * FROM tools WHERE id = ?').get(id)) as ToolRow;
    reply.code(201);
    return { tool: await decorateTool(row, userId) };
  });

  app.get('/', { preHandler: optionalUser }, async (req) => {
    const q = parseQuery(req, ListQuery);
    const viewer = tryCurrentUserId(req);
    const hidden = await hiddenUserIds(viewer);
    // Tools owned by a deactivated / pending-deletion account leave the
    // directory, category listings and search. Folded into the same `hidden`
    // set the block filter already applies, so every branch of this handler
    // enforces it without further edits.
    for (const id of await inactiveOwnerIds()) hidden.add(id);

    // ── Relevance-ranked search path ─────────────────────────────────────────
    if (q.q?.trim()) {
      // Cap at 100 words (the input-side contract); truncating beats a 400.
      const raw = q.q.trim().split(/\s+/).slice(0, 100).join(' ');
      const { rows, corrections } = await searchTools(raw, {
        category: q.category,
        ownerId: q.ownerId,
        viewerIsOwner: q.ownerId != null && q.ownerId === viewer,
        limit: q.limit,
      });
      const visible = hidden.size ? rows.filter((r) => !hidden.has(r.owner_id)) : rows;
      // "Showing results for ..." — the query with the user's typos replaced by
      // the vocabulary words the engine actually searched. Null when nothing
      // was corrected.
      let correctedQuery: string | null = null;
      if (corrections.length > 0) {
        correctedQuery = raw.toLowerCase();
        for (const c of corrections) correctedQuery = correctedQuery.replace(new RegExp(`\\b${c.tok}\\b`, 'g'), c.term);
        if (correctedQuery === raw.toLowerCase()) correctedQuery = null;
      }
      const decorated = await Promise.all(visible.map((r) => decorateTool(r, viewer)));

      // ── Category-aware AI planning ─────────────────────────────────────────
      // The query is first CLASSIFIED (searchInsight.ts): a tool-type query
      // maps to one category; a goal/project query ("create cartoon animation
      // videos like MJO") maps to a WORKFLOW of several. When a plan lands,
      // real tools are fetched per category so the page shows the combination
      // the goal needs, grouped, with an AI Insight + Guidance block on top.
      const plan = await planSearchInsight(raw);
      let aiInsight: AiInsightMeta | null = null;
      let finalTools = decorated;
      if (plan) {
        const sections: AiInsightMeta['sections'] = [];
        const grouped: typeof decorated = [];
        const recommended: string[] = [];
        const seen = new Set<string>();
        // Only `live` rows, and only tiers the asking audience may see — a
        // consumer query never surfaces enterprise-only software. Untagged
        // (NULL) tiers are user-published tools and stay visible to everyone.
        const tiers = tiersFor(plan.audience);
        for (const category of plan.categories) {
          // Top tools of this category, community favourites first.
          const rows = (await getDb()
            .prepare(
              `SELECT t.* FROM tools t
               WHERE t.is_published = 1 AND t.category = ?
                 AND (t.status = 'live' OR t.status IS NULL)
                 AND (t.tier IS NULL OR t.tier = ANY(?::text[]))
               ORDER BY (SELECT COUNT(*) FROM tool_likes tl WHERE tl.tool_id = t.id) DESC, t.created_at DESC
               LIMIT 6`,
            )
            .all(category, tiers)) as ToolRow[];
          const catTools = await Promise.all(
            rows.filter((r) => !hidden.has(r.owner_id) && !seen.has(r.id)).map((r) => decorateTool(r, viewer)),
          );
          if (catTools.length === 0) continue;
          for (const t of catTools) seen.add(t.id);
          grouped.push(...catTools);
          sections.push({ category, toolIds: catTools.map((t) => t.id) });
          for (const t of catTools.slice(0, 2)) {
            if (recommended.length < 6) recommended.push(t.name);
          }
        }
        if (sections.length > 0) {
          // Category groups lead; the relevance results that aren't already
          // shown follow, so nothing the old search surfaced is lost.
          finalTools = [...grouped, ...decorated.filter((t) => !seen.has(t.id))];
          aiInsight = {
            insight: plan.insight,
            guidance: plan.guidance,
            recommendedTools: recommended,
            sections,
          };
        }
      }

      // Legacy prose `answer` — older app builds (≤ v1.0.18) and the deployed
      // web bundle render this field. Derive it from the plan when we have
      // one (no second model call); otherwise fall back to the prose engine.
      const answer = aiInsight
        ? {
            title: 'AI Insight',
            content: [
              aiInsight.insight,
              ...aiInsight.guidance.map((g, i) => `${i + 1}. ${g.title}${g.body ? ` — ${g.body}` : ''}`),
            ].join('\n\n'),
          }
        : await generateSearchAnswer(
            raw,
            decorated.map((t) => ({
              name: t.name,
              tagline: t.tagline,
              category: t.category ?? null,
              likesCount: t.likesCount,
              priceInr: t.priceInr,
            })),
            correctedQuery,
          );
      /**
       * Web Network search (section 7.6). Emitted here rather than from the
       * clients because this is the only place that knows the search really
       * ran — a keystroke in the box is not a search.
       *
       * `queryId` goes back in the response so a client can echo it on
       * `wn_tool_clicked`: `lib/adminMetrics.ts` computes the search-to-click
       * rate by joining the two on `query_id`, not by "a click happened the
       * same day". Until a client sends that event the click-rate card stays
       * "Not live yet" while the searches card works.
       *
       * `has_media: 'none'` — this endpoint takes a text query and nothing
       * else. The other values exist for the media search the apps have.
       */
      const queryId = makeId('wnq');
      trackServer(
        'wn_search_submitted',
        viewer,
        {
          query_id: queryId,
          query_len: raw.length,
          has_media: 'none',
          ...(finalTools[0]?.category ? { top_category: finalTools[0].category } : {}),
        },
        req,
      );

      // Search returns the top-relevance page; no cursor (relevance order has no
      // stable keyset, and nobody pages past the top 100 of a search).
      return {
        tools: finalTools,
        nextCursor: null,
        // `queryId` is additive — two shipped mobile builds ignore an unknown
        // field, which is what the one-contract-four-clients rule requires.
        searchMeta: { correctedQuery, answer, aiInsight, queryId },
      };
    }

    // ── Browse path: keyset pagination, newest first ─────────────────────────
    const params: unknown[] = [];
    let where = PUBLIC_TOOL_SCOPE;
    if (q.ownerId) {
      // The owner sees all their tools (live + offline); others see only published.
      where = q.ownerId === viewer ? 'owner_id = ?' : `owner_id = ? AND ${PUBLIC_TOOL_SCOPE}`;
      params.push(q.ownerId);
    }
    if (q.category) {
      where += ' AND category = ?';
      params.push(q.category);
    }
    // Keyset pagination (mirrors /posts): page through the full catalogue instead
    // of only ever returning the first `limit` rows. With 800+ tools this is what
    // lets clients load more than one page.
    const cur = decodeCursor(q.cursor);
    if (cur) {
      where += ' AND (created_at < ? OR (created_at = ? AND id < ?))';
      params.push(cur.createdAt, cur.createdAt, cur.id);
    }
    const rows = (await getDb()
      .prepare(`SELECT * FROM tools WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...params, q.limit)) as ToolRow[];
    // nextCursor comes from the raw page (before block-filtering) so paging stays
    // consistent; null once a short page signals the end.
    const next = rows.length === q.limit ? encodeCursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id) : null;
    const visible = hidden.size ? rows.filter((r) => !hidden.has(r.owner_id)) : rows;
    return { tools: await Promise.all(visible.map((r) => decorateTool(r, viewer))), nextCursor: next };
  });

  // GET /saved — viewer's saved tools. MUST be declared before /:id below,
  // otherwise Fastify routes /saved → handler with id="saved".
  app.get('/saved', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const rows = (await getDb()
      .prepare(
        `SELECT t.* FROM tools t
         JOIN tool_saves ts ON ts.tool_id = t.id
         WHERE ts.user_id = ?
         ORDER BY ts.saved_at DESC
         LIMIT 200`,
      )
      .all(userId)) as ToolRow[];
    return { tools: await Promise.all(rows.map((r) => decorateTool(r, userId))) };
  });

  // GET /collaborations/me — everything the Manage Projects page needs:
  //   incoming           pending collaboration requests for tools I OWN
  //   collaborating      tools where I'm an ACCEPTED collaborator
  //   collaboratorsByTool accepted collaborators on each tool I own (with requestId)
  // Declared before /:id so it isn't captured as id="collaborations".
  app.get('/collaborations/me', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const db = getDb();

    const incomingRows = (await db
      .prepare(
        `SELECT cr.id AS "requestId", cr.tool_id AS "toolId", cr.message, cr.created_at AS "createdAt",
                t.name AS "toolName",
                u.id AS "requesterId", u.name AS "requesterName", u.username AS "requesterHandle", u.avatar_url AS "requesterAvatar",
                u.is_verified, u.subscription_tier
           FROM tool_collaboration_requests cr
           JOIN tools t ON t.id = cr.tool_id
           JOIN users u ON u.id = cr.requester_id
          WHERE t.owner_id = ? AND cr.status = 'pending' AND cr.invited_by IS NULL
          ORDER BY cr.created_at DESC`,
      )
      .all(userId)) as {
      requestId: string; toolId: string; message: string | null; createdAt: number; toolName: string;
      requesterId: string; requesterName: string; requesterHandle: string; requesterAvatar: string | null;
      is_verified: number; subscription_tier: string | null;
    }[];

    // Invitations waiting on ME to answer — the other direction, which had no
    // storage and therefore no list until migration 029.
    const invitationRows = (await db
      .prepare(
        `SELECT cr.id AS "requestId", cr.tool_id AS "toolId", cr.message, cr.created_at AS "createdAt",
                t.name AS "toolName",
                u.id AS "ownerId", u.name AS "ownerName", u.username AS "ownerHandle", u.avatar_url AS "ownerAvatar",
                u.is_verified, u.subscription_tier
           FROM tool_collaboration_requests cr
           JOIN tools t ON t.id = cr.tool_id
           JOIN users u ON u.id = cr.invited_by
          WHERE cr.requester_id = ? AND cr.status = 'pending' AND cr.invited_by IS NOT NULL
          ORDER BY cr.created_at DESC`,
      )
      .all(userId)) as {
      requestId: string; toolId: string; message: string | null; createdAt: number; toolName: string;
      ownerId: string; ownerName: string; ownerHandle: string; ownerAvatar: string | null;
      is_verified: number; subscription_tier: string | null;
    }[];

    const collaboratingRows = (await db
      .prepare(
        `SELECT t.* FROM tools t
           JOIN tool_collaboration_requests cr ON cr.tool_id = t.id
          WHERE cr.requester_id = ? AND cr.status = 'accepted'
          ORDER BY t.created_at DESC`,
      )
      .all(userId)) as ToolRow[];

    const acceptedRows = (await db
      .prepare(
        `SELECT cr.id AS "requestId", cr.tool_id AS "toolId",
                u.id AS "userId", u.name AS "userName", u.username AS "userHandle", u.avatar_url AS "userAvatar",
                u.is_verified, u.subscription_tier
           FROM tool_collaboration_requests cr
           JOIN tools t ON t.id = cr.tool_id
           JOIN users u ON u.id = cr.requester_id
          WHERE t.owner_id = ? AND cr.status = 'accepted'
          ORDER BY cr.responded_at DESC`,
      )
      .all(userId)) as {
      requestId: string; toolId: string; userId: string; userName: string; userHandle: string; userAvatar: string | null;
      is_verified: number; subscription_tier: string | null;
    }[];

    const collaboratorsByTool: Record<string, unknown[]> = {};
    for (const a of acceptedRows) {
      const badges = personBadges(a);
      (collaboratorsByTool[a.toolId] ??= []).push({
        requestId: a.requestId,
        userId: a.userId,
        userName: a.userName,
        userHandle: a.userHandle,
        userAvatar: a.userAvatar,
        userIsVerified: badges.isVerified,
        userPlan: badges.plan,
      });
    }

    return {
      incoming: incomingRows.map((r) => ({
        requestId: r.requestId,
        toolId: r.toolId,
        toolName: r.toolName,
        message: r.message,
        createdAt: r.createdAt,
        requester: { id: r.requesterId, name: r.requesterName, username: r.requesterHandle, avatar: r.requesterAvatar, ...personBadges(r) },
      })),
      /** Invites the OWNER sent to me, waiting on my accept/decline. */
      invitations: invitationRows.map((r) => ({
        requestId: r.requestId,
        toolId: r.toolId,
        toolName: r.toolName,
        message: r.message,
        createdAt: r.createdAt,
        owner: { id: r.ownerId, name: r.ownerName, username: r.ownerHandle, avatar: r.ownerAvatar, ...personBadges(r) },
      })),
      collaborating: await Promise.all(collaboratingRows.map((t) => decorateTool(t, userId))),
      collaboratorsByTool,
    };
  });

  app.get('/:id', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const row = (await getDb().prepare('SELECT * FROM tools WHERE id = ? OR slug = ?').get(id, id)) as ToolRow | undefined;
    if (!row) throw NotFound('tool not found');
    return { tool: await decorateTool(row, tryCurrentUserId(req)) };
  });

  app.patch('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, UpdateToolBody);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!row) throw NotFound('tool not found');
    if (row.owner_id !== userId) throw Forbidden('not your tool');

    const M: Record<string, string> = {
      name: 'name',
      tagline: 'tagline',
      description: 'description',
      category: 'category',
      image: 'image_url',
      websiteUrl: 'website_url',
      priceInr: 'price_inr',
      isPublished: 'is_published',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [k, v] of Object.entries(body)) {
      if (k === 'tags') continue;
      const col = M[k];
      if (!col) continue;
      sets.push(`${col} = ?`);
      vals.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
    }
    await db.transaction(async () => {
      if (sets.length) {
        sets.push('updated_at = ?');
        vals.push(Date.now());
        await db.prepare(`UPDATE tools SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
      }
      if (body.tags) {
        await db.prepare('DELETE FROM tool_tags WHERE tool_id = ?').run(id);
        const ins = db.prepare('INSERT INTO tool_tags (tool_id, tag) VALUES (?, ?) ON CONFLICT DO NOTHING');
        for (const t of body.tags) await ins.run(id, t);
      }
    })();
    const updated = (await db.prepare('SELECT * FROM tools WHERE id = ?').get(id)) as ToolRow;
    return { tool: await decorateTool(updated, userId) };
  });

  app.delete('/:id', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const row = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!row) throw NotFound('tool not found');
    if (row.owner_id !== userId) throw Forbidden('not your tool');
    await db.prepare('DELETE FROM tools WHERE id = ?').run(id);
    return { ok: true };
  });

  /**
   * Record a tool view. Deduped to one row per viewer per hour (mirrors
   * profile_views) so refreshing a page doesn't inflate the number; anonymous
   * viewers are counted once per hour per tool as well. Views were previously
   * never recorded anywhere, so every surface read zero.
   */
  app.post('/:id/view', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const viewer = tryCurrentUserId(req);
    const db = getDb();
    const tool = (await db.prepare('SELECT id, owner_id, views_count FROM tools WHERE id = ?').get(id)) as
      | { id: string; owner_id: string; views_count: number }
      | undefined;
    if (!tool) throw NotFound('tool not found');
    // The owner browsing their own tool is not an audience metric.
    if (viewer && viewer === tool.owner_id) return { ok: true, viewsCount: tool.views_count ?? 0 };
    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    if (viewer) {
      await db
        .prepare(
          `INSERT INTO tool_views (tool_id, viewer_id, ts)
             SELECT ?, ?, ?
             WHERE NOT EXISTS (
               SELECT 1 FROM tool_views WHERE tool_id = ? AND viewer_id = ? AND ts > ?
             )`,
        )
        .run(id, viewer, now, id, viewer, oneHourAgo);
    } else {
      await db.prepare('INSERT INTO tool_views (tool_id, viewer_id, ts) VALUES (?, NULL, ?)').run(id, now);
    }
    const fresh = (await db.prepare('SELECT views_count FROM tools WHERE id = ?').get(id)) as { views_count: number };
    return { ok: true, viewsCount: fresh?.views_count ?? 0 };
  });

  /**
   * Accepted collaborators on a tool — public, so the tool page's
   * Collaborators tab matches what Manage Projects shows the owner. Previously
   * there was no endpoint at all, which is why the tab always read zero.
   */
  app.get('/:id/collaborators', { preHandler: optionalUser }, async (req) => {
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    const rows = (await db
      .prepare(
        `SELECT u.id, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier, r.responded_at, r.created_at
           FROM tool_collaboration_requests r
           JOIN users u ON u.id = r.requester_id
          WHERE r.tool_id = ? AND r.status = 'accepted'
          ORDER BY COALESCE(r.responded_at, r.created_at) DESC`,
      )
      .all(id)) as {
      id: string;
      name: string;
      username: string;
      avatar_url: string | null;
      is_verified: number;
      subscription_tier: string | null;
      responded_at: number | null;
      created_at: number;
    }[];
    return {
      collaborators: rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username,
        avatar: r.avatar_url,
        ...personBadges(r),
        acceptedAt: r.responded_at ?? r.created_at,
      })),
    };
  });

  app.post('/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT id, name, owner_id FROM tools WHERE id = ?').get(id)) as
      | { id: string; name: string; owner_id: string }
      | undefined;
    if (!tool) throw NotFound('tool not found');
    const res = await db
      .prepare('INSERT INTO tool_likes (tool_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
      .run(id, userId, Date.now());
    if (res.changes > 0 && tool.owner_id !== userId) {
      void noteDiwaliLike(tool.owner_id);
      const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
        | { name: string; username: string; avatar_url: string | null }
        | undefined;
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
         VALUES (?, ?, ?, 'tool_like', ?, ?, ?)`,
      ).run(
        makeId('ntf'),
        tool.owner_id,
        userId,
        id,
        JSON.stringify({ userName: me?.name, userHandle: me?.username, userAvatar: me?.avatar_url, toolName: tool.name }),
        Date.now(),
      );
      void pushTo(tool.owner_id, { title: me?.name ?? 'Someone', body: `liked your tool "${tool.name}"`, type: 'tool_like', actorId: userId });
    }
    return { isLiked: true };
  });
  app.delete('/:id/like', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM tool_likes WHERE tool_id = ? AND user_id = ?').run(id, userId);
    return { isLiked: false };
  });
  app.post('/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    await db.prepare('INSERT INTO tool_saves (tool_id, user_id, saved_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(id, userId, Date.now());
    return { isSaved: true };
  });
  app.delete('/:id/save', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    await getDb().prepare('DELETE FROM tool_saves WHERE tool_id = ? AND user_id = ?').run(id, userId);
    return { isSaved: false };
  });

  app.post('/:id/report', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, ReportBody);
    await getDb()
      .prepare('INSERT INTO tool_reports (tool_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(id, userId, body.reason, Date.now());
    return { ok: true };
  });

  app.get('/:id/comments', async (req) => {
    const { id } = parseParams(req, IdParam);
    const rows = (await getDb()
      .prepare(
        `SELECT c.id, c.content, c.created_at, u.id AS uid, u.name, u.username, u.avatar_url, u.is_verified, u.subscription_tier
         FROM tool_comments c JOIN users u ON u.id = c.user_id WHERE c.tool_id = ?
         ORDER BY c.created_at ASC LIMIT 200`,
      )
      .all(id)) as { id: string; content: string; created_at: number; uid: string; name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string | null }[];
    return {
      comments: rows.map((r) => ({
        id: r.id,
        content: r.content,
        createdAt: r.created_at,
        author: { id: r.uid, name: r.name, username: r.username, avatar: r.avatar_url, ...stubBadges(r) },
      })),
    };
  });

  app.post('/:id/comments', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, CommentBody);
    const db = getDb();
    if (!(await db.prepare('SELECT 1 FROM tools WHERE id = ?').get(id))) throw NotFound('tool not found');
    const cid = makeId('tcm');
    await db.prepare('INSERT INTO tool_comments (id, tool_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(
      cid,
      id,
      userId,
      body.content,
      Date.now(),
    );
    reply.code(201);
    return { id: cid };
  });

  /**
   * The owner invites someone to collaborate — the mirror of
   * `POST /:id/collaborate`, and the other half of a UI that already exists on
   * both clients (web `CollaborationRequestModal` has an `invite` mode whose
   * own comment reads "'invite' mode has no backend endpoint yet"; Android's
   * `CollaborationScreen` renders an owner-only "Invite Collaborator" button).
   * Pressing either did nothing at all.
   *
   * The row lands in the same table with `invited_by` set, which flips who is
   * allowed to answer it: the INVITEE accepts or rejects an invite, whereas
   * the OWNER accepts or rejects a request (see the accept/reject handlers).
   */
  app.post('/:id/collaborate/invite', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, InviteBody);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id)) as
      | { owner_id: string; name: string }
      | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id !== userId) throw Forbidden('only the tool owner can invite collaborators');

    const invitee = (await db
      .prepare(
        `SELECT id, name, username FROM users
          WHERE deleted_at IS NULL AND (id = ? OR username = ?) LIMIT 1`,
      )
      .get(body.userId ?? '', (body.username ?? '').replace(/^@/, ''))) as
      | { id: string; name: string; username: string }
      | undefined;
    if (!invitee) throw NotFound('user not found');
    if (invitee.id === userId) throw BadRequest('you already own this tool');

    // Already accepted, or already invited/requested — say so instead of
    // stacking duplicate rows and re-notifying on every press.
    const existing = (await db
      .prepare(
        `SELECT id, status FROM tool_collaboration_requests
          WHERE tool_id = ? AND requester_id = ? AND status IN ('pending', 'accepted') LIMIT 1`,
      )
      .get(id, invitee.id)) as { id: string; status: string } | undefined;
    if (existing) {
      reply.code(200);
      return { requestId: existing.id, status: existing.status, alreadyInvited: true };
    }

    const reqId = makeId('col');
    const now = Date.now();
    await db.prepare(
      `INSERT INTO tool_collaboration_requests (id, tool_id, requester_id, invited_by, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(reqId, id, invitee.id, userId, body.message ?? null, now);

    const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
      | { name: string; username: string; avatar_url: string | null }
      | undefined;
    await db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
       VALUES (?, ?, ?, 'collaboration_invite', ?, ?, ?)`,
    ).run(
      makeId('ntf'),
      invitee.id,
      userId,
      id,
      JSON.stringify({
        userName: me?.name,
        userHandle: me?.username,
        userAvatar: me?.avatar_url,
        toolName: tool.name,
        message: body.message ?? '',
        requestId: reqId,
      }),
      now,
    );
    void pushTo(invitee.id, {
      title: me?.name ?? 'A tool owner',
      body: `invited you to collaborate on ${tool.name}`,
      type: 'collaboration_invite',
      actorId: userId,
    });

    reply.code(201);
    return { requestId: reqId, status: 'pending', invitedUserId: invitee.id };
  });

  app.post('/:id/collaborate', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, CollabBody);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id)) as { owner_id: string; name: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    if (tool.owner_id === userId) throw Forbidden('cannot collaborate on own tool');
    // Idempotent: a pending request already exists, so don't insert a duplicate
    // or re-notify the owner. The client renders this as "Request Sent".
    const pending = (await db
      .prepare(
        `SELECT id FROM tool_collaboration_requests
         WHERE tool_id = ? AND requester_id = ? AND status = 'pending' LIMIT 1`,
      )
      .get(id, userId)) as { id: string } | undefined;
    if (pending) {
      reply.code(200);
      return { requestId: pending.id, alreadyRequested: true };
    }
    const reqId = makeId('col');
    await db.prepare(
      `INSERT INTO tool_collaboration_requests (id, tool_id, requester_id, message, created_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(reqId, id, userId, body.message ?? null, Date.now());
    const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
      | { name: string; username: string; avatar_url: string | null }
      | undefined;
    await db.prepare(
      `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
       VALUES (?, ?, ?, 'collaboration_request', ?, ?, ?)`,
    ).run(
      makeId('ntf'),
      tool.owner_id,
      userId,
      id,
      JSON.stringify({
        userName: me?.name,
        userHandle: me?.username,
        userAvatar: me?.avatar_url,
        toolName: tool.name,
        message: body.message ?? '',
        requestId: reqId,
      }),
      Date.now(),
    );
    trackServer('wn_collaboration_requested', userId, { tool_id: id, target_user_id: tool.owner_id }, req);
    void pushTo(tool.owner_id, {
      title: me?.name ?? 'Someone',
      body: `wants to collaborate on ${tool.name}`,
      type: 'collaboration_request',
      actorId: userId,
    });
    reply.code(201);
    return { requestId: reqId };
  });

  app.post('/:id/collaborate/:requestId/accept', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id, requestId } = parseParams(req, CollabActionParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id)) as
      | { owner_id: string; name: string }
      | undefined;
    if (!tool) throw NotFound('tool not found');
    const request = (await db
      .prepare('SELECT requester_id, invited_by FROM tool_collaboration_requests WHERE id = ? AND tool_id = ?')
      .get(requestId, id)) as { requester_id: string; invited_by: string | null } | undefined;
    if (!request) throw NotFound('request not found');
    // An INVITE is answered by the person invited; a REQUEST by the owner.
    const answerer = request.invited_by ? request.requester_id : tool.owner_id;
    if (answerer !== userId) {
      throw Forbidden(
        request.invited_by ? 'only the invited user can accept' : 'only the tool owner can accept',
      );
    }
    const r = await db
      .prepare("UPDATE tool_collaboration_requests SET status = 'accepted', responded_at = ? WHERE id = ? AND tool_id = ?")
      .run(Date.now(), requestId, id);
    if (r.changes === 0) throw NotFound('request not found');
    // Tell the requester (client 2026-08-18, issue 7: the owner accepted and
    // the requester "was not notified"). Mirrors the collaboration_request
    // notification the owner got when the request arrived.
    if (!request.invited_by && request.requester_id !== userId) {
      const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
        | { name: string; username: string; avatar_url: string | null }
        | undefined;
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
         VALUES (?, ?, ?, 'collaboration_accepted', ?, ?, ?)`,
      ).run(
        makeId('ntf'),
        request.requester_id,
        userId,
        id,
        JSON.stringify({
          userName: me?.name,
          userHandle: me?.username,
          userAvatar: me?.avatar_url,
          toolName: tool.name,
          message: `accepted your collaboration request on ${tool.name}`,
        }),
        Date.now(),
      );
      void pushTo(request.requester_id, {
        title: me?.name ?? 'Tool owner',
        body: `accepted your collaboration request on ${tool.name}`,
        type: 'collaboration_accepted',
        actorId: userId,
      });
    }
    return { ok: true };
  });

  app.post('/:id/collaborate/:requestId/reject', { preHandler: requireUser }, async (req) => {
    const userId = currentUserId(req);
    const { id, requestId } = parseParams(req, CollabActionParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    const pending = (await db
      .prepare('SELECT requester_id, invited_by FROM tool_collaboration_requests WHERE id = ? AND tool_id = ?')
      .get(requestId, id)) as { requester_id: string; invited_by: string | null } | undefined;
    if (!pending) throw NotFound('request not found');
    const rejecter = pending.invited_by ? pending.requester_id : tool.owner_id;
    if (rejecter !== userId) {
      throw Forbidden(pending.invited_by ? 'only the invited user can decline' : 'only the tool owner can reject');
    }
    const r = await db
      .prepare("UPDATE tool_collaboration_requests SET status = 'rejected', responded_at = ? WHERE id = ? AND tool_id = ?")
      .run(Date.now(), requestId, id);
    if (r.changes === 0) throw NotFound('request not found');
    return { ok: true };
  });

  // ── Tool version submissions ─────────────────────────────────────────────────

  /** Has the owner accepted this user's collaboration on the tool? */
  async function isAcceptedCollaborator(toolId: string, userId: string): Promise<boolean> {
    const row = await getDb()
      .prepare(
        "SELECT 1 AS ok FROM tool_collaboration_requests WHERE tool_id = ? AND requester_id = ? AND status = 'accepted'",
      )
      .get(toolId, userId);
    return !!row;
  }

  async function decorateVersion(v: {
    id: string; tool_id: string; uploader_id: string; version: string; notes: string | null;
    file_url: string | null; status: string; created_at: number; responded_at: number | null;
  }) {
    const u = (await getDb().prepare('SELECT name, username, avatar_url, is_verified, subscription_tier FROM users WHERE id = ?').get(v.uploader_id)) as
      | { name: string; username: string; avatar_url: string | null; is_verified: number; subscription_tier: string | null } | undefined;
    const uploaderBadges = personBadges(u ?? {});
    // A private object's storage reference is never serialised. Clients get the
    // gated endpoint instead, which re-checks permission and then issues a
    // short-lived signed URL (checklist 4.4). Files uploaded before private
    // storage existed still carry their original public URL.
    const fileUrl = isPrivateRef(v.file_url)
      ? `/api/v1/tools/${v.tool_id}/versions/${v.id}/file`
      : v.file_url;
    return {
      id: v.id, toolId: v.tool_id, uploaderId: v.uploader_id, version: v.version, notes: v.notes,
      fileUrl, isPrivateFile: isPrivateRef(v.file_url),
      status: v.status, createdAt: v.created_at, respondedAt: v.responded_at,
      uploaderName: u?.name ?? null, uploaderHandle: u?.username ?? null, uploaderAvatar: u?.avatar_url ?? null,
      uploaderIsVerified: uploaderBadges.isVerified, uploaderPlan: uploaderBadges.plan,
    };
  }

  /**
   * Library/version list for a tool — COLLABORATOR-ONLY (client 2026-08-04).
   *
   * Owner: every submission. Accepted collaborator: approved versions plus
   * their own. Any other signed-in uploader: only their own submissions (a
   * pending requester keeps sight of their upload's status). Everyone else —
   * anonymous included — gets `locked: true` and no files; the client shows
   * the "request collaboration to access" prompt instead.
   */
  app.get('/:id/versions', { preHandler: optionalUser }, async (req) => {
    const userId = tryCurrentUserId(req);
    const { id } = parseParams(req, IdParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
    if (!tool) throw NotFound('tool not found');
    type VersionRow = Parameters<typeof decorateVersion>[0];
    if (!userId) return { versions: [], locked: true };
    if (tool.owner_id === userId) {
      const rows = (await db
        .prepare('SELECT * FROM tool_versions WHERE tool_id = ? ORDER BY created_at DESC')
        .all(id)) as VersionRow[];
      return { versions: await Promise.all(rows.map(decorateVersion)) };
    }
    const accepted = await db
      .prepare("SELECT 1 AS ok FROM tool_collaboration_requests WHERE tool_id = ? AND requester_id = ? AND status = 'accepted'")
      .get(id, userId);
    const rows = (accepted
      ? await db
          .prepare(
            `SELECT * FROM tool_versions
              WHERE tool_id = ? AND (status = 'approved' OR uploader_id = ?)
              ORDER BY created_at DESC`,
          )
          .all(id, userId)
      : await db
          .prepare('SELECT * FROM tool_versions WHERE tool_id = ? AND uploader_id = ? ORDER BY created_at DESC')
          .all(id, userId)) as VersionRow[];
    const decorated = await Promise.all(rows.map(decorateVersion));
    return accepted || decorated.length > 0 ? { versions: decorated } : { versions: [], locked: true };
  });

  app.post('/:id/versions', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id } = parseParams(req, IdParam);
    const body = parseBody(req, VersionBody);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id, name FROM tools WHERE id = ?').get(id)) as
      | { owner_id: string; name: string }
      | undefined;
    if (!tool) throw NotFound('tool not found');
    // Checklist 5.3 (Collaboration Permissions). The version LIST has always
    // been collaborator-gated, but the upload was open to any signed-in
    // account: anyone could push a file into anyone else's project library and
    // raise a "review this submission" notification on the owner. Submitting a
    // version is editing the collaboration, so it needs the same standing as
    // reading it — owner, or a request the owner already accepted.
    if (tool.owner_id !== userId && !(await isAcceptedCollaborator(id, userId))) {
      throw Forbidden('only the owner or an accepted collaborator can submit a version');
    }
    const vid = makeId('tv');
    // The OWNER's own upload is live immediately — self-approval is a dead
    // end (nothing ever prompted it, so owner files sat 'pending' forever and
    // never appeared in the public Libraries tab). Collaborator submissions
    // still await the owner's review.
    const status = tool.owner_id === userId ? 'approved' : 'pending';
    await db.prepare(
      `INSERT INTO tool_versions (id, tool_id, uploader_id, version, notes, file_url, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(vid, id, userId, body.version, body.notes ?? null, body.fileUrl ?? null, status, Date.now());
    if (tool.owner_id !== userId) {
      const me = (await db.prepare('SELECT name, username, avatar_url FROM users WHERE id = ?').get(userId)) as
        | { name: string; username: string; avatar_url: string | null } | undefined;
      await db.prepare(
        `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
         VALUES (?, ?, ?, 'tool_version', ?, ?, ?)`,
      ).run(makeId('ntf'), tool.owner_id, userId, id, JSON.stringify({ userName: me?.name, userHandle: me?.username, userAvatar: me?.avatar_url, toolName: tool.name, version: body.version, versionId: vid }), Date.now());
      void pushTo(tool.owner_id, { title: me?.name ?? 'A collaborator', body: `submitted v${body.version} for ${tool.name}`, type: 'tool_version', actorId: userId });
    }
    const row = (await db.prepare('SELECT * FROM tool_versions WHERE id = ?').get(vid)) as Parameters<typeof decorateVersion>[0];
    reply.code(201);
    return { version: await decorateVersion(row) };
  });

  const respondToVersion = (status: 'approved' | 'rejected') =>
    async (req: import('fastify').FastifyRequest) => {
      const userId = currentUserId(req);
      const { id, versionId } = parseParams(req, VersionActionParam);
      const db = getDb();
      const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as { owner_id: string } | undefined;
      if (!tool) throw NotFound('tool not found');
      if (tool.owner_id !== userId) throw Forbidden('only the tool owner can respond');
      const v = (await db.prepare('SELECT * FROM tool_versions WHERE id = ? AND tool_id = ?').get(versionId, id)) as
        | Parameters<typeof decorateVersion>[0] | undefined;
      if (!v) throw NotFound('version not found');
      await db.transaction(async () => {
        await db.prepare('UPDATE tool_versions SET status = ?, responded_at = ? WHERE id = ?').run(status, Date.now(), versionId);
        if (status === 'approved') await db.prepare('UPDATE tools SET updated_at = ? WHERE id = ?').run(Date.now(), id);
        await db.prepare(
          `INSERT INTO notifications (id, user_id, actor_id, type, tool_id, payload_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(makeId('ntf'), v.uploader_id, userId, status === 'approved' ? 'tool_version_approved' : 'tool_version_rejected', id, JSON.stringify({ version: v.version, versionId }), Date.now());
      })();
      const updated = (await db.prepare('SELECT * FROM tool_versions WHERE id = ?').get(versionId)) as Parameters<typeof decorateVersion>[0];
      return { version: await decorateVersion(updated) };
    };

  app.post('/:id/versions/:versionId/approve', { preHandler: requireUser }, respondToVersion('approved'));
  app.post('/:id/versions/:versionId/reject', { preHandler: requireUser }, respondToVersion('rejected'));

  /**
   * Download a project-library file (checklist 4.4, Private File Access).
   *
   * The version LIST was already permission-gated, but the file it named sat on
   * a public URL — so losing collaborator access, or never having had it, cost
   * an attacker nothing once the link had leaked once. Private uploads now live
   * in a bucket with public reads off, and this is the only way back out:
   * authenticate, re-check the same permission the list applies, then redirect
   * to a 5-minute signed URL (or stream the bytes, on a local-disk deploy).
   *
   * Permission mirrors the list exactly — owner, accepted collaborator, or the
   * uploader of that specific submission.
   */
  app.get('/:id/versions/:versionId/file', { preHandler: requireUser }, async (req, reply) => {
    const userId = currentUserId(req);
    const { id, versionId } = parseParams(req, VersionActionParam);
    const db = getDb();
    const tool = (await db.prepare('SELECT owner_id FROM tools WHERE id = ?').get(id)) as
      | { owner_id: string }
      | undefined;
    if (!tool) throw NotFound('tool not found');
    const v = (await db
      .prepare('SELECT id, uploader_id, file_url, status FROM tool_versions WHERE id = ? AND tool_id = ?')
      .get(versionId, id)) as
      | { id: string; uploader_id: string; file_url: string | null; status: string }
      | undefined;
    if (!v) throw NotFound('version not found');

    const isOwner = tool.owner_id === userId;
    const isUploader = v.uploader_id === userId;
    const collaborator = isOwner || isUploader ? false : await isAcceptedCollaborator(id, userId);
    // A collaborator sees approved submissions; their own are covered by
    // `isUploader`. Anyone else gets the same 404 the list gives them, so this
    // endpoint can't be used to probe which versions exist.
    const allowed = isOwner || isUploader || (collaborator && v.status === 'approved');
    if (!allowed) throw NotFound('version not found');

    if (!v.file_url) throw NotFound('this version has no file');
    // Legacy rows from before private storage: the object is public anyway, so
    // sending the client to it is no worse than the URL it already had.
    if (!isPrivateRef(v.file_url)) return reply.redirect(302, v.file_url);

    const objectId = privateRefId(v.file_url);
    const signed = await signPrivateUrl(objectId, 300);
    if (signed) return reply.redirect(302, signed);

    const bytes = await readPrivateObject(objectId);
    if (!bytes) throw NotFound('file no longer available');
    return reply
      .header('Content-Type', 'application/octet-stream')
      .header('Content-Disposition', `attachment; filename="${objectId}"`)
      .header('Cache-Control', 'private, no-store')
      .send(bytes);
  });
};

export default routes;
