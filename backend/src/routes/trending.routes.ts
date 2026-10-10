import type { FastifyPluginAsync } from 'fastify';
import { optionalUser } from '../auth/middleware.js';
import { getDb } from '../db.js';
import { authorActiveSql, publishedSql, trendingTags } from './posts.routes.js';
import { activeCards } from './heroCards.routes.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SPARK_DAYS = 7;

/**
 * Each tag's live posts per day over the last 7 days, oldest first — the
 * sparkline on a "Rising in India" row. Same liveness filter as the ranking.
 */
export async function tagSparks(tags: string[], now = Date.now()): Promise<Map<string, number[]>> {
  const start = now - SPARK_DAYS * DAY_MS;
  const rows = (await getDb()
    .prepare(
      `SELECT h.tag, ((p.created_at - ?) / ?)::int AS bucket, COUNT(DISTINCT h.post_id) AS n
         FROM post_hashtags h
         JOIN posts p ON p.id = h.post_id
        WHERE h.tag = ANY (?::text[]) AND p.deleted_at IS NULL AND p.club_id IS NULL
          AND ${publishedSql('p')} AND ${authorActiveSql('p')} AND p.created_at >= ?
        GROUP BY h.tag, bucket`,
    )
    .all(start, DAY_MS, tags, start)) as { tag: string; bucket: number; n: number }[];
  const sparks = new Map(tags.map((t) => [t, new Array<number>(SPARK_DAYS).fill(0)]));
  for (const r of rows) {
    const s = sparks.get(r.tag);
    if (s && r.bucket >= 0 && r.bucket < SPARK_DAYS) s[r.bucket] = Number(r.n);
  }
  return sparks;
}

/**
 * How each tag is usually written — "#PaperLeak2026" rather than the
 * lowercase "#paperleak2026" `post_hashtags` keeps (the FrostGlass mock's
 * rows): the commonest spelling in its posts over the sparkline's 7 days, a
 * capitalised one winning a tie. A tag with no match keeps its stored form.
 * Display only: every lookup (search, `/posts/by-hashtag`) lowercases.
 */
export async function tagDisplayForms(tags: string[], now = Date.now()): Promise<Map<string, string>> {
  // Tags are [a-z0-9_] (extractHashtags), so they are safe inside the pattern.
  const safe = tags.filter((t) => /^[a-z0-9_]+$/.test(t));
  if (!safe.length) return new Map();
  const rows = (await getDb()
    .prepare(
      `SELECT h.tag, m[1] AS form, COUNT(*) AS n
         FROM post_hashtags h
         JOIN posts p ON p.id = h.post_id
         CROSS JOIN LATERAL regexp_matches(p.content, '#(' || h.tag || ')(?![A-Za-z0-9_])', 'gi') AS m
        WHERE h.tag = ANY (?::text[]) AND p.deleted_at IS NULL AND p.created_at >= ?
        GROUP BY h.tag, m[1]
        ORDER BY h.tag, n DESC, (m[1] <> lower(m[1])) DESC, m[1]`,
    )
    .all(safe, now - SPARK_DAYS * DAY_MS)) as { tag: string; form: string; n: number }[];
  const forms = new Map<string, string>();
  for (const r of rows) if (!forms.has(r.tag)) forms.set(r.tag, r.form);
  return forms;
}

/**
 * `GET /trending/topics` — ranked hashtags over recent live posts.
 *
 * A tag's count is the number of DISTINCT published, non-deleted, non-club,
 * non-scheduled posts (same `publishedSql()` liveness filter as the feed) that
 * used it inside the window. Primary window is 72 hours; if that yields fewer
 * than 20 tags — likely on a young platform with little recent posting — we
 * widen to 7 days so the list isn't empty/thin. The social feed's phase 2
 * draws from the top 4 of this same list (`trendingTags` in posts.routes.ts).
 *
 * `GET /trending` — Search's Trending tab (admin handoff §9/§10, 2026-10-09):
 * `{ hero, list }`. `hero` is the admin-curated `trending_hero` card or null
 * (heroCards.routes.ts); `list` is the SAME ranking as `/trending/topics` with
 * each tag's category from `topic_categories` (lib/topicCategories.ts),
 * 'General' until categorised, and `spark` — posts per day for the last 7
 * days, oldest first ({@link tagSparks}; additive, 2026-10-10). `hashtag` is
 * the tag as people write it ({@link tagDisplayForms}, 2026-10-11). snake_case
 * like the rest of the handoff's contract. `/trending/topics` stays as it was
 * for shipped builds.
 */
const routes: FastifyPluginAsync = async (app) => {
  app.get('/topics', { preHandler: optionalUser }, async () => ({ topics: await trendingTags() }));

  app.get('/', async (_req, reply) => {
    const [hero] = await activeCards(['trending_hero']);
    const topics = await trendingTags();
    const sparks = await tagSparks(topics.map((t) => t.tag));
    const forms = await tagDisplayForms(topics.map((t) => t.tag));
    const categories = new Map(
      (
        (await getDb()
          .prepare('SELECT hashtag, category FROM topic_categories WHERE hashtag = ANY (?::text[])')
          .all(topics.map((t) => t.tag))) as { hashtag: string; category: string }[]
      ).map((r) => [r.hashtag, r.category]),
    );
    reply.header('Cache-Control', 'public, max-age=60');
    return {
      hero: hero ?? null,
      list: topics.map((t, i) => ({
        rank: i + 1,
        hashtag: `#${forms.get(t.tag) ?? t.tag}`,
        post_count: t.count,
        category: categories.get(t.tag) ?? 'General',
        spark: sparks.get(t.tag),
      })),
    };
  });
};

export default routes;
