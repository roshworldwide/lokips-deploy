/**
 * One-off: bring the old Supabase project's files (and, once reviewed, rows)
 * over to production — files to S3, rows to RDS.
 *
 * Runs INSIDE the production backend container on EC2, which already has
 * `pg`, the AWS SDK, DATABASE_URL (RDS) and the S3_* settings. Each file goes
 * Supabase → container memory → S3: nothing is written to disk and nothing
 * passes through anyone's PC. Plain JS (.mjs) because the image has no
 * TypeScript runner, and scripts/ isn't in the image — `docker cp` it in.
 *
 *   1. Files. Finds every Supabase Storage URL stored anywhere in RDS (every
 *      text/json column of every public table), lists what the source
 *      project's storage still holds, and reports found vs missing.
 *   2. Rows (only with SOURCE_DATABASE_URL). Compares every table's primary
 *      keys between the source database and RDS and reports rows that exist
 *      only in Supabase. Report only: merging rows is decided after seeing it
 *      (the same user or post can differ between the two).
 *   3. --commit. Copies each found file to S3 as `media/<name>` — the folder
 *      and URL shape lib/storage.ts's putObject writes, so the media proxy
 *      serves it — skipping any already there, then rewrites the stored URLs
 *      that point at it. Missing files are left alone, so posts.routes.ts's
 *      MEDIA_LIVE_SQL keeps those posts hidden; copied ones come back.
 *
 * Safety: report-only unless --commit; re-running is safe (an object already
 * in S3 isn't uploaded again, and a rewritten URL no longer matches). Plain pg
 * Pools, never src/db.ts, so no migration can ever run against either DB.
 *
 * On the EC2 host, in ~/lokips after `git pull`:
 *   C=$(docker compose -f deploy/ec2/docker-compose.prod.yml ps -q backend)
 *   docker cp backend/scripts/migrate-supabase.mjs "$C":/app/migrate-supabase.mjs
 *   read -rsp 'service role key: ' SOURCE_SUPABASE_SERVICE_ROLE_KEY; echo; export SOURCE_SUPABASE_SERVICE_ROLE_KEY
 *   read -rsp 'source db url: ' SOURCE_DATABASE_URL; echo; export SOURCE_DATABASE_URL
 *   docker exec -e SOURCE_SUPABASE_URL=https://<ref>.supabase.co \
 *     -e SOURCE_SUPABASE_SERVICE_ROLE_KEY -e SOURCE_DATABASE_URL \
 *     "$C" node /app/migrate-supabase.mjs              # report
 *   (same command) node /app/migrate-supabase.mjs --commit
 *
 * (`read -s` keeps the secrets out of shell history; `-e NAME` with no value
 * hands the container the host shell's value.)
 */
import pg from 'pg';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const COMMIT = process.argv.includes('--commit');
const env = process.env;
const SRC = env.SOURCE_SUPABASE_URL?.replace(/\/+$/, '');
const SRC_KEY = env.SOURCE_SUPABASE_SERVICE_ROLE_KEY;
const REGION = env.S3_REGION || 'ap-south-1';

for (const name of ['DATABASE_URL', 'S3_BUCKET', 'SOURCE_SUPABASE_URL', 'SOURCE_SUPABASE_SERVICE_ROLE_KEY']) {
  if (!env[name]) {
    console.error(`${name} is required (see the header of this file).`);
    process.exit(1);
  }
}

/** SSL like src/db.ts (on unless local). `sslmode` is dropped from the URL: pg would read it as verify-full and reject Supabase's chain. */
function pool(url) {
  const u = new URL(url);
  u.searchParams.delete('sslmode');
  const local = ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  return new pg.Pool({ connectionString: u.toString(), ssl: local ? undefined : { rejectUnauthorized: false }, max: 4 });
}

const q = (ident) => `"${ident.replace(/"/g, '""')}"`;
const auth = { apikey: SRC_KEY, Authorization: `Bearer ${SRC_KEY}` };
/** A public Storage URL: bucket, then the object path (as stored, URL-encoded). Stops at JSON / markdown / query delimiters. */
const STORAGE_URL = /https?:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/([^/"'\s?#\\]+)\/([^"'\s?#\\)]+)/g;

const s3 = new S3Client({
  region: REGION,
  credentials:
    env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
      ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
      : undefined, // the instance role, as in lib/storage.ts
});
/** Same as lib/storage.ts's s3PublicUrl — the shape server.ts's onSend hook rewrites to /api/v1/media/. */
const s3Url = (key) =>
  `${env.S3_PUBLIC_BASE_URL?.replace(/\/+$/, '') || `https://${env.S3_BUCKET}.s3.${REGION}.amazonaws.com`}/${key}`;
/** `media/<name>` in the charset lib/storage.ts's isPublicMediaKey serves (one level, no leading dot). */
const s3Key = (path) => `media/${decodeURIComponent(path).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\./, '_')}`;

/** Every object path in a source bucket, recursing into folders (the list API returns a folder with `id: null`). */
async function listBucket(bucket, folder = '') {
  const out = new Set();
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${SRC}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: folder, limit: 1000, offset }),
    });
    if (!res.ok) throw new Error(`listing ${bucket}/${folder} → ${res.status} ${(await res.text()).slice(0, 200)}`);
    const page = await res.json();
    for (const o of page) {
      const path = folder ? `${folder}/${o.name}` : o.name;
      if (o.id === null) for (const p of await listBucket(bucket, path)) out.add(p);
      else out.add(path);
    }
    if (page.length < 1000) return out;
  }
}

async function copy(ref) {
  const there = await s3.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: ref.key })).then(
    () => true,
    () => false, // 404, or 403 without s3:ListBucket — either way, upload
  );
  if (there) return 'skipped';
  const res = await fetch(`${SRC}/storage/v1/object/${encodeURIComponent(ref.bucket)}/${ref.path}`, { headers: auth });
  if (!res.ok) throw new Error(`download → ${res.status}`);
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: ref.key,
      Body: Buffer.from(await res.arrayBuffer()),
      ContentType: res.headers.get('content-type') || 'application/octet-stream',
    }),
  );
  return 'copied';
}

async function main() {
  const rds = pool(env.DATABASE_URL);
  try {
    // ── 1. Files ────────────────────────────────────────────────────────────
    const columns = (
      await rds.query(`
        SELECT c.table_name AS t, c.column_name AS c, c.udt_name AS type
          FROM information_schema.columns c
          JOIN information_schema.tables t
            ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
         WHERE c.table_schema = 'public' AND c.udt_name IN ('text', 'varchar', 'citext', 'json', 'jsonb')`)
    ).rows;
    /** url → { bucket, path, key, url } */
    const refs = new Map();
    /** columns holding at least one Storage URL, with the URLs they hold */
    const holders = [];
    for (const col of columns) {
      const { rows } = await rds.query(
        `SELECT DISTINCT ${q(col.c)}::text AS v FROM ${q(col.t)} WHERE strpos(${q(col.c)}::text, '.supabase.co/storage/v1/object/public/') > 0`,
      );
      const urls = new Set();
      for (const { v } of rows) {
        for (const [url, bucket, path] of v.matchAll(STORAGE_URL)) {
          urls.add(url);
          refs.set(url, { url, bucket, path, key: s3Key(path) });
        }
      }
      if (urls.size) holders.push({ ...col, urls, rows: rows.length });
    }
    console.log(`Files: ${refs.size} distinct Supabase Storage URLs in RDS`);
    for (const h of holders) console.log(`  ${h.t}.${h.c}: ${h.urls.size} URLs in ${h.rows} distinct values`);

    const buckets = [...new Set([...refs.values()].map((r) => r.bucket))];
    const stored = new Map();
    for (const b of buckets) {
      try {
        stored.set(b, await listBucket(b));
      } catch (err) {
        console.error(`\nCan't read bucket "${b}" from ${SRC}: ${err.cause?.code ?? err.message}`);
        console.error('Check SOURCE_SUPABASE_URL / SOURCE_SUPABASE_SERVICE_ROLE_KEY (a deleted project fails with ENOTFOUND).');
        process.exitCode = 1;
        return;
      }
    }
    const inSource = (r) => stored.get(r.bucket)?.has(decodeURIComponent(r.path)) ?? false;
    const found = [...refs.values()].filter(inSource);
    const missing = [...refs.values()].filter((r) => !inSource(r));
    console.log(`  in the source project: ${found.length}; missing there: ${missing.length}`);
    for (const r of missing.slice(0, 10)) console.log(`    missing: ${r.bucket}/${decodeURIComponent(r.path)}`);
    if (missing.length > 10) console.log(`    … and ${missing.length - 10} more`);

    // ── 2. Rows (report only) ───────────────────────────────────────────────
    if (env.SOURCE_DATABASE_URL) {
      const src = pool(env.SOURCE_DATABASE_URL);
      try {
        const tables = (
          await rds.query(`
            SELECT c.relname AS t, array_agg(a.attname::text ORDER BY array_position(i.indkey::int2[], a.attnum)) AS cols
              FROM pg_index i
              JOIN pg_class c ON c.oid = i.indrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
              JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY (i.indkey)
             WHERE i.indisprimary AND n.nspname = 'public'
             GROUP BY c.relname ORDER BY c.relname`)
        ).rows;
        console.log('\nRows only in Supabase (by primary key):');
        let any = false;
        for (const { t, cols } of tables) {
          const sel = `SELECT ROW(${cols.map(q).join(', ')})::text AS k FROM ${q(t)}`;
          let srcKeys;
          try {
            srcKeys = (await src.query(sel)).rows;
          } catch (err) {
            console.log(`  ${t}: not comparable (${err.message})`);
            continue;
          }
          const have = new Set((await rds.query(sel)).rows.map((r) => r.k));
          const only = srcKeys.filter((r) => !have.has(r.k)).length;
          if (only) {
            any = true;
            console.log(`  ${t}: ${only} of ${srcKeys.length}`);
          }
        }
        if (!any) console.log('  none — RDS already has every row the source has.');
      } finally {
        await src.end();
      }
    } else {
      console.log('\nRows: skipped (set SOURCE_DATABASE_URL to compare the databases).');
    }

    if (!COMMIT) {
      console.log('\nReport only. Re-run with --commit to copy the found files to S3 and rewrite their URLs.');
      return;
    }

    // ── 3. Copy, then rewrite ───────────────────────────────────────────────
    const queue = [...found];
    const copied = new Set();
    const tally = { copied: 0, skipped: 0, failed: 0 };
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let ref; (ref = queue.shift()); ) {
          try {
            tally[await copy(ref)]++;
            copied.add(ref.url);
          } catch (err) {
            tally.failed++;
            console.error(`  failed ${ref.bucket}/${ref.path}: ${err.message}`);
          }
          const n = tally.copied + tally.skipped + tally.failed;
          if (n % 25 === 0) console.log(`  ${n}/${found.length}…`);
        }
      }),
    );
    console.log(`\nS3: ${tally.copied} copied, ${tally.skipped} already there, ${tally.failed} failed`);

    let changed = 0;
    for (const h of holders) {
      for (const url of h.urls) {
        if (!copied.has(url)) continue;
        const r = await rds.query(
          `UPDATE ${q(h.t)} SET ${q(h.c)} = replace(${q(h.c)}::text, $1, $2)::${q(h.type)} WHERE strpos(${q(h.c)}::text, $1) > 0`,
          [url, s3Url(refs.get(url).key)],
        );
        changed += r.rowCount ?? 0;
      }
    }
    console.log(`RDS: ${changed} row updates pointing at S3 now. Files that failed keep their old URL — re-run to retry them.`);
  } finally {
    await rds.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
