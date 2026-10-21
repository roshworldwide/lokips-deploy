#!/usr/bin/env node
/**
 * Prove the SEO API's SQL is valid against a real database — WITHOUT reading,
 * writing or changing anything.
 *
 * Why this exists: `routes/seo.routes.ts` was written with no reachable
 * Postgres, so every statement in it is typechecked but unexecuted. Verifying
 * by hand against `schema.pg.sql` already found six real bugs (tools.user_id,
 * tools.price, tools.deleted_at, follows.following_id, a posts/users duplicate
 * -column collision, and replies being a separate table). Hand-checking does
 * not scale and cannot catch a type or planner error.
 *
 * ## It is safe to run against production
 *
 * Every statement goes through `PREPARE`, which makes Postgres **parse and
 * plan** it — resolving every table, column and type, and checking the
 * parameter count — and then stops. Nothing is executed. No row is read, no
 * row is written, no schema is touched. The whole run happens inside a
 * transaction that is rolled back regardless of outcome.
 *
 * It is NOT the test suite. `npm test` calls `resetSchema` in `beforeAll` and
 * would DROP YOUR TABLES. Never point that at production.
 *
 * ## Usage
 *
 *   # on the server, where DATABASE_URL is already in the environment
 *   cd backend && node scripts/verify-seo-sql.mjs
 *
 *   # or against a scratch database
 *   DATABASE_URL=postgres://... node scripts/verify-seo-sql.mjs
 *
 * It prints one line per statement and exits non-zero if any failed. It never
 * prints the connection string or any row data.
 */

import pg from 'pg';

const URL = process.env.DATABASE_URL;
if (!URL) {
  console.error('DATABASE_URL is not set. Run this where the backend env is loaded.');
  process.exit(2);
}

/**
 * Every statement `seo.routes.ts` issues, with its placeholders as $n.
 *
 * Kept as literals rather than imported, because importing the route module
 * would boot Fastify and its env validation. The cost is that this list has to
 * be updated alongside the routes — `npm run verify:seo` is cheap, so the
 * check is worth the duplication. If a statement here drifts from the real one,
 * this reports a false pass, so keep them in step.
 */
const PUBLIC_POST_SQL = `p.deleted_at IS NULL AND p.club_id IS NULL
  AND (p.scheduled_at IS NULL OR p.scheduled_at <= (EXTRACT(EPOCH FROM now()) * 1000)::bigint)
  AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.id = p.user_id AND u2.status IN ('deactivated','pending_deletion'))
  AND COALESCE(p.media_json, '') NOT LIKE '%zgiqrsxalklnhgcydcup.supabase.co%'`;
const PUBLIC_TOP = `${PUBLIC_POST_SQL} AND (p.thread_id IS NULL OR p.is_thread_head = 1)`;

const USER_COLS = `u.id, u.username, u.name, u.bio, u.status, u.deleted_at,
  u.is_private, u.is_bot, u.search_visible,
  u.avatar_url, u.website, u.is_verified, u.created_at, u.updated_at`;
const USER_PREFIXED = `u.id AS au_id, u.username AS au_username, u.name AS au_name,
  u.bio AS au_bio, u.status AS au_status, u.deleted_at AS au_deleted_at,
  u.is_private AS au_is_private, u.is_bot AS au_is_bot,
  u.search_visible AS au_search_visible, u.avatar_url AS au_avatar_url,
  u.website AS au_website, u.is_verified AS au_is_verified,
  u.created_at AS au_created_at, u.updated_at AS au_updated_at`;
const POST_COLS = `p.id, p.user_id, p.content, p.media_json, p.media_meta_json, p.media_type,
  p.created_at, p.deleted_at, p.scheduled_at, p.parent_id, p.club_id,
  p.likes_count, p.replies_count, p.reposts_count`;
const IST = (col, fmt) => `to_char(to_timestamp(${col} / 1000) AT TIME ZONE 'Asia/Kolkata', '${fmt}')`;
const SITEMAP_USER = `u.is_bot = 0 AND u.is_private = 0
  AND u.search_visible = 1 AND u.status = 'active' AND u.deleted_at IS NULL`;

const STATEMENTS = [
  ['migration 055: search_visible exists', `SELECT search_visible, search_visible_changed_at FROM users LIMIT 1`],
  ['migration 055: handle_history exists', `SELECT old_handle_lower, user_id, changed_at FROM handle_history LIMIT 1`],
  ['migration 055: is_bot exists', `SELECT is_bot FROM users LIMIT 1`],

  ['/home hashtags', `SELECT lower(tag) AS tag, COUNT(*) AS n
      FROM posts p JOIN users u ON u.id = p.user_id,
           LATERAL jsonb_array_elements_text(p.hashtags_json::jsonb) AS tag
     WHERE ${PUBLIC_TOP} AND p.created_at >= $1
       AND u.is_bot = 0 AND u.is_private = 0 AND u.search_visible = 1
     GROUP BY lower(tag) ORDER BY n DESC LIMIT 10`],
  ['/home categories', `SELECT DISTINCT category AS name FROM tools
     WHERE is_published = 1 AND category IS NOT NULL AND category <> ''
     ORDER BY category LIMIT 40`],

  ['/profile: by citext handle', `SELECT ${USER_COLS} FROM users u WHERE u.username = $1`],
  ['/profile: handle_history 301', `SELECT u.username FROM handle_history h JOIN users u ON u.id = h.user_id
     WHERE h.old_handle_lower = $1`],
  ['/profile: postsCount', `SELECT COUNT(*) AS n FROM posts p WHERE p.user_id = $1 AND ${PUBLIC_TOP}`],
  ['/profile: followers (followed_id)', `SELECT COUNT(*) AS n FROM follows WHERE followed_id = $1`],
  ['/profile: following (follower_id)', `SELECT COUNT(*) AS n FROM follows WHERE follower_id = $1`],
  ['/profile: own posts', `SELECT ${POST_COLS} FROM posts p WHERE p.user_id = $1 AND ${PUBLIC_TOP}
     ORDER BY p.created_at DESC LIMIT 20`],

  ['/post: the post', `SELECT ${POST_COLS} FROM posts p WHERE p.id = $1`],
  ['/post: author', `SELECT ${USER_COLS} FROM users u WHERE u.id = $1`],
  ['/post: replies (replies table)', `SELECT r.id, r.content, r.created_at, r.user_id, ${USER_PREFIXED}
     FROM replies r JOIN users u ON u.id = r.user_id
    WHERE r.post_id = $1 AND r.is_hidden = 0
    ORDER BY r.created_at ASC LIMIT 20`],
  ['/post: thread parent', `SELECT ${POST_COLS}, ${USER_PREFIXED} FROM posts p
     JOIN users u ON u.id = p.user_id WHERE p.id = $1`],
  ['/post: moreFromAuthor', `SELECT p.id, p.content FROM posts p
     WHERE p.user_id = $1 AND p.id <> $2 AND ${PUBLIC_TOP}
     ORDER BY p.created_at DESC LIMIT 5`],

  ['/tool: by id or slug', `SELECT t.id, t.slug, t.name, t.tagline, t.description, t.image_url,
            t.category, t.price_inr, t.is_published, t.owner_id, u.username, u.name AS publisher_name
       FROM tools t
       LEFT JOIN users u ON u.id = t.owner_id
         AND u.status = 'active' AND u.deleted_at IS NULL AND u.is_private = 0
      WHERE t.id = $1 OR t.slug = $2`],

  ['/opinions: topic', `SELECT t.id, t.slug, t.description, t.created_at FROM ltopics t
     WHERE t.id = $1 OR lower(t.slug) = lower($2)`],
  ['/opinions: opinions + votes', `SELECT o.body, o.created_at,
       (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = 1) AS up,
       (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = -1) AS down
     FROM opinions o WHERE o.topic_id = $1
     ORDER BY (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = 1)
              - (SELECT COUNT(*) FROM opinion_votes v WHERE v.opinion_id = o.id AND v.dir = -1) DESC,
              o.created_at DESC LIMIT 30`],

  ['sitemap index: profile months', `SELECT ${IST('u.created_at', 'YYYY-MM')} AS m, MAX(u.created_at) AS last
     FROM users u WHERE ${SITEMAP_USER}
       AND (COALESCE(btrim(u.bio), '') <> ''
            OR EXISTS (SELECT 1 FROM posts p WHERE p.user_id = u.id AND ${PUBLIC_TOP}))
     GROUP BY m ORDER BY m`],
  ['sitemap index: post days', `SELECT ${IST('p.created_at', 'YYYY-MM-DD')} AS d, MAX(p.created_at) AS last
     FROM posts p JOIN users u ON u.id = p.user_id
    WHERE ${PUBLIC_TOP} AND ${SITEMAP_USER}
    GROUP BY d ORDER BY d DESC LIMIT 400`],
  ['sitemap: profiles bucket', `SELECT ${USER_COLS},
       (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND ${PUBLIC_TOP}) AS n
     FROM users u WHERE ${IST('u.created_at', 'YYYY-MM')} = $1 AND ${SITEMAP_USER}
     ORDER BY u.id LIMIT $2`],
  ['sitemap: posts bucket', `SELECT ${POST_COLS}, ${USER_PREFIXED}
     FROM posts p JOIN users u ON u.id = p.user_id
    WHERE ${IST('p.created_at', 'YYYY-MM-DD')} = $1 AND ${PUBLIC_TOP} AND ${SITEMAP_USER}
    ORDER BY p.id LIMIT $2`],
  ['/hashtag/:tag', `SELECT ${POST_COLS}, ${USER_PREFIXED}
       FROM posts p JOIN users u ON u.id = p.user_id
      WHERE ${PUBLIC_TOP} AND ${SITEMAP_USER}
        AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(p.hashtags_json::jsonb) AS t
                     WHERE lower(t) = $1)
      ORDER BY p.created_at DESC LIMIT 30`],
  ['sitemap: hashtags', `SELECT lower(t) AS tag, COUNT(*) AS n, MAX(p.created_at) AS last
       FROM posts p JOIN users u ON u.id = p.user_id,
            LATERAL jsonb_array_elements_text(p.hashtags_json::jsonb) AS t
      WHERE ${PUBLIC_TOP} AND ${SITEMAP_USER} AND p.created_at >= $1
      GROUP BY lower(t) HAVING COUNT(*) >= 3 ORDER BY n DESC, tag ASC LIMIT $2`],
  ['sitemap: tools', `SELECT id, COALESCE(updated_at, created_at) AS last FROM tools
     WHERE is_published = 1 ORDER BY id LIMIT $1`],
  ['sitemap: opinions', `SELECT t.slug, MAX(o.created_at) AS last FROM ltopics t
     JOIN opinions o ON o.topic_id = t.id
    GROUP BY t.id, t.slug HAVING COUNT(o.id) >= 3 ORDER BY t.slug LIMIT $1`],

  ['settings: search_visible write shape', `UPDATE users SET search_visible = $1,
     search_visible_changed_at = $2, updated_at = $3 WHERE id = $4`],
];

/**
 * Columns the SEO API must never be able to return, checked by name against
 * what each statement actually selects. A belt to the code review's braces.
 */
const FORBIDDEN = ['email', 'phone', 'password_hash', 'is_internal', 'birthday', 'dob'];

const client = new pg.Client({
  connectionString: URL,
  // Match the app: SSL for anything that is not localhost.
  ssl: /localhost|127\.0\.0\.1/.test(URL) ? false : { rejectUnauthorized: false },
  statement_timeout: 15_000,
});

let failed = 0;
let passed = 0;

try {
  await client.connect();
  // Read-only, and rolled back no matter what. PREPARE is transaction-scoped,
  // so the names vanish with the rollback too.
  await client.query('BEGIN READ ONLY');

  for (const [label, sql] of STATEMENTS) {
    const name = `seo_check_${passed + failed}`;
    try {
      // Parses, resolves every table/column/type and checks the parameter
      // count. Executes nothing.
      await client.query(`PREPARE ${name} AS ${sql}`);
      const leaks = FORBIDDEN.filter((c) => new RegExp(`\\b${c}\\b`).test(sql));
      if (leaks.length) {
        console.log(`FORBIDDEN  ${label} — selects ${leaks.join(', ')}`);
        failed++;
      } else {
        console.log(`ok         ${label}`);
        passed++;
      }
    } catch (err) {
      // Only the Postgres message — never the statement's bound values.
      console.log(`FAIL       ${label}`);
      console.log(`           ${String(err.message).split('\n')[0]}`);
      if (err.hint) console.log(`           hint: ${err.hint}`);
      failed++;
      // A failed PREPARE aborts the transaction; restart so the rest still run.
      await client.query('ROLLBACK');
      await client.query('BEGIN READ ONLY');
    }
  }

  await client.query('ROLLBACK');
} catch (err) {
  console.error(`could not verify: ${String(err.message).split('\n')[0]}`);
  process.exit(2);
} finally {
  await client.end().catch(() => {});
}

console.log(`\n${passed} ok, ${failed} failed, of ${STATEMENTS.length} statements.`);
console.log('Nothing was read, written or changed.');
process.exit(failed ? 1 : 0);
