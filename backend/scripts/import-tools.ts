/**
 * Bulk tool importer for the Lokips Web Network.
 * ----------------------------------------------
 * Reads a JSONL file (one tool per line, produced by `parse-tools.ts`) and
 * upserts each row into the `tools` table. Web and Android both read the same
 * `GET /tools` endpoint, so a successful import lands on both clients with no
 * rebuild and no store release.
 *
 * Safety model:
 *   - DRY RUN IS THE DEFAULT. Nothing is written without an explicit `--commit`.
 *   - `slug` is the idempotency key. Re-running with the same input updates the
 *     same rows instead of creating duplicates, so a partial/failed run is
 *     always safe to repeat.
 *   - Connects with a plain `pg` Pool rather than `src/db.ts` on purpose: that
 *     module's `initDb()` applies schema + migrations, which must never be
 *     triggered incidentally by an import against production.
 *
 * Usage:
 *   cd backend
 *   DATABASE_URL=... npx tsx scripts/import-tools.ts tools.jsonl                  # dry run
 *   DATABASE_URL=... npx tsx scripts/import-tools.ts tools.jsonl --commit         # write
 *
 * Flags:
 *   --commit              Actually write. Without it, the script only reports.
 *   --curator <username>  Owner account for imported tools (default: lokips).
 *   --draft               Import with is_published = 0 (default is published).
 *   --rejects <path>      Where to write rows that failed validation
 *                         (default: <input>.rejects.jsonl).
 */
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Pool } from 'pg';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { TOOL_CATEGORIES_FLAT } from '../../web/src/lib/toolCategories.js';

// ─── CLI args ────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(['--curator', '--rejects']);

const flags = new Map<string, string | true>();
const positional: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (!a.startsWith('--')) {
    positional.push(a);
  } else if (VALUE_FLAGS.has(a)) {
    flags.set(a.slice(2), argv[++i] ?? '');
  } else {
    flags.set(a.slice(2), true);
  }
}

const flag = (name: string): string | undefined => {
  const v = flags.get(name);
  return typeof v === 'string' ? v : undefined;
};
const has = (name: string) => flags.has(name);

const inputPath = positional[0];
const COMMIT = has('commit');
const PUBLISH = !has('draft');
const CURATOR = flag('curator') ?? 'lokips';
const REJECTS_PATH = flag('rejects') ?? `${inputPath}.rejects.jsonl`;

if (!inputPath) {
  console.error('usage: tsx scripts/import-tools.ts <tools.jsonl> [--commit] [--curator <username>] [--draft]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

// ─── Row contract ────────────────────────────────────────────────────────────
// Mirrors CreateToolBody in src/routes/tools.routes.ts so imported rows are
// indistinguishable from ones created through the API.

const ToolRow = z
  .object({
    name: z.string().trim().min(1).max(120),
    tagline: z.string().trim().max(200).default(''),
    description: z.string().trim().max(8000).default(''),
    category: z.string().trim().max(60).optional(),
    imageUrl: z.string().url().nullish(),
    websiteUrl: z.string().url().nullish(),
    priceInr: z.number().int().min(0).max(10_000_000).default(0),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  })
  .strict();

type ToolRow = z.infer<typeof ToolRow>;

// Same slug rule as the API, so a tool imported here and one published through
// the app can never collide on different-but-equivalent slugs.
const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

const makeId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`;

const KNOWN_CATEGORIES = new Set<string>(TOOL_CATEGORIES_FLAT);

// ─── Read + validate ─────────────────────────────────────────────────────────

interface Reject {
  line: number;
  error: string;
  raw: string;
}

async function readRows(path: string): Promise<{ rows: ToolRow[]; rejects: Reject[] }> {
  const rows: ToolRow[] = [];
  const rejects: Reject[] = [];
  const seenSlugs = new Map<string, number>();
  let lineNo = 0;

  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) {
    lineNo++;
    const text = line.trim();
    if (!text) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      rejects.push({ line: lineNo, error: 'invalid JSON', raw: text.slice(0, 200) });
      continue;
    }

    const result = ToolRow.safeParse(parsed);
    if (!result.success) {
      const msg = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
      rejects.push({ line: lineNo, error: msg, raw: text.slice(0, 200) });
      continue;
    }

    const row = result.data;
    const slug = slugify(row.name);
    if (!slug) {
      rejects.push({ line: lineNo, error: 'name produces an empty slug', raw: text.slice(0, 200) });
      continue;
    }

    // Duplicate names inside one file would silently overwrite each other via
    // the upsert, so surface them instead of losing a row without a trace.
    const prev = seenSlugs.get(slug);
    if (prev !== undefined) {
      rejects.push({ line: lineNo, error: `duplicate slug "${slug}" (first seen on line ${prev})`, raw: text.slice(0, 200) });
      continue;
    }
    seenSlugs.set(slug, lineNo);
    rows.push(row);
  }

  return { rows, rejects };
}

// ─── Curator account ─────────────────────────────────────────────────────────

async function resolveCurator(pool: Pool, username: string): Promise<string> {
  const found = await pool.query('SELECT id FROM users WHERE username = $1', [username]);
  if (found.rows[0]) return found.rows[0].id as string;

  if (!COMMIT) return '(would create curator)';

  const now = Date.now();
  const id = makeId('usr');
  // No one signs in as the curator; the hash exists only to satisfy NOT NULL.
  const hash = await bcrypt.hash(makeId('pw'), 10);
  await pool.query(
    `INSERT INTO users (id, name, username, email, password_hash, bio, type,
                        is_verified, verified_at, is_onboarded, email_verified,
                        joined_date, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'company', 1, $7, 1, 1, $8, $7, $7)`,
    [
      id,
      'Lokips',
      username,
      `${username}@lokips.com`,
      hash,
      'Curated tools on the Lokips Web Network.',
      now,
      new Date(now).toISOString().slice(0, 10),
    ],
  );
  console.log(`  created curator account @${username} (${id})`);
  return id;
}

// ─── Upsert ──────────────────────────────────────────────────────────────────

async function main() {
  const { rows, rejects } = await readRows(inputPath!);

  const unknownCats = new Map<string, number>();
  for (const r of rows) {
    if (r.category && !KNOWN_CATEGORIES.has(r.category)) {
      unknownCats.set(r.category, (unknownCats.get(r.category) ?? 0) + 1);
    }
  }

  console.log(`\nInput:      ${inputPath}`);
  console.log(`Mode:       ${COMMIT ? 'COMMIT (writes to the database)' : 'DRY RUN (no writes)'}`);
  console.log(`Publish:    ${PUBLISH ? 'live (is_published = 1)' : 'draft (is_published = 0)'}`);
  console.log(`Curator:    @${CURATOR}`);
  console.log(`Valid rows: ${rows.length}`);
  console.log(`Rejected:   ${rejects.length}`);

  if (unknownCats.size) {
    console.log(`\nCategories not in the Lokips taxonomy (${unknownCats.size} distinct).`);
    console.log('These import as-is but will NOT match the category filter chips:');
    for (const [cat, n] of [...unknownCats].sort((a, b) => b[1] - a[1]).slice(0, 20)) {
      console.log(`  ${String(n).padStart(4)}  ${cat}`);
    }
    if (unknownCats.size > 20) console.log(`  ... and ${unknownCats.size - 20} more`);
  }

  if (rejects.length) {
    writeFileSync(REJECTS_PATH, rejects.map((r) => JSON.stringify(r)).join('\n') + '\n');
    console.log(`\nRejected rows written to ${REJECTS_PATH}. First few:`);
    for (const r of rejects.slice(0, 5)) console.log(`  line ${r.line}: ${r.error}`);
  }

  if (!rows.length) {
    console.log('\nNothing to import.');
    return;
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL!) ? undefined : { rejectUnauthorized: false },
    max: 4,
  });

  try {
    const ownerId = await resolveCurator(pool, CURATOR);

    // How many of these slugs already exist — i.e. updates vs inserts.
    const slugs = rows.map((r) => slugify(r.name));
    const existing = await pool.query('SELECT slug FROM tools WHERE slug = ANY($1::citext[])', [slugs]);
    const existingSlugs = new Set(existing.rows.map((r) => String(r.slug).toLowerCase()));
    const willInsert = slugs.filter((s) => !existingSlugs.has(s)).length;
    const willUpdate = slugs.length - willInsert;

    console.log(`\nWould insert: ${willInsert}`);
    console.log(`Would update: ${willUpdate}  (slug already present)`);

    if (!COMMIT) {
      console.log('\nSample of the first 3 rows as they would be stored:');
      for (const r of rows.slice(0, 3)) {
        console.log(
          `  ${slugify(r.name).padEnd(32)} ${r.category ?? '(no category)'} | ${r.tagline.slice(0, 60)}`,
        );
      }
      console.log('\nDry run only. Re-run with --commit to write.');
      return;
    }

    let inserted = 0;
    let updated = 0;
    const now = Date.now();

    // One transaction per chunk: a mid-import failure leaves whole chunks
    // applied or not, and the slug upsert makes a retry a no-op for those.
    const CHUNK = 100;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const r of chunk) {
          const slug = slugify(r.name);
          const res = await client.query(
            `INSERT INTO tools (id, owner_id, name, slug, tagline, description, category,
                                image_url, website_url, price_inr, is_published, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
             ON CONFLICT (slug) DO UPDATE SET
               name        = EXCLUDED.name,
               tagline     = EXCLUDED.tagline,
               description = EXCLUDED.description,
               category    = EXCLUDED.category,
               image_url   = EXCLUDED.image_url,
               website_url = EXCLUDED.website_url,
               price_inr   = EXCLUDED.price_inr,
               is_published= EXCLUDED.is_published,
               updated_at  = EXCLUDED.updated_at
             RETURNING (xmax = 0) AS was_insert, id`,
            [
              makeId('tol'),
              ownerId,
              r.name,
              slug,
              r.tagline,
              r.description,
              r.category ?? null,
              r.imageUrl ?? null,
              r.websiteUrl ?? null,
              r.priceInr,
              PUBLISH ? 1 : 0,
              now,
            ],
          );
          const { was_insert: wasInsert, id: toolId } = res.rows[0];
          if (wasInsert) inserted++;
          else updated++;

          if (r.tags.length) {
            await client.query('DELETE FROM tool_tags WHERE tool_id = $1', [toolId]);
            for (const tag of r.tags) {
              await client.query('INSERT INTO tool_tags (tool_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING', [toolId, tag]);
            }
          }
        }
        await client.query('COMMIT');
        console.log(`  committed ${Math.min(i + CHUNK, rows.length)}/${rows.length}`);
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    }

    console.log(`\nDone. Inserted ${inserted}, updated ${updated}.`);
    console.log(PUBLISH ? 'Tools are live on web + Android now.' : 'Tools imported as drafts.');
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error('\nImport failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
