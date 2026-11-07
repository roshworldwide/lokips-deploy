import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every column the SEO API names must actually exist.
 *
 * This test exists because the SEO SQL could not be executed while it was
 * written — no Postgres is reachable on this machine, and `embedded-postgres`
 * cannot start on Windows at any version (its `postgres -V` prints `\r\n`, and
 * `initdb` compares that byte-for-byte against `\n`). Hand-checking the
 * statements against the schema found SIX real bugs: `tools.user_id` (really
 * `owner_id`), `tools.price` (`price_inr`), a `tools.deleted_at` that does not
 * exist, `follows.following_id` (`followed_id`), a `posts`/`users` duplicate
 * -column collision, and replies being read from `posts.parent_id` instead of
 * the `replies` table.
 *
 * Six bugs of one kind is a pattern, and a pattern deserves a test rather than
 * more careful reading. This reconstructs the schema from
 * `schema.pg.sql` + every migration + `bots/schema.ts`, resolves each SQL
 * statement's table aliases, and asserts every `alias.column` reference
 * resolves.
 *
 * It is NOT a substitute for running the SQL — it cannot catch a type error, a
 * bad plan, a wrong parameter count or a semantic mistake. `npm run
 * verify:seo` against a real database is still the thing that closes this.
 * What this catches is the one class of error that has actually happened, and
 * it keeps catching it.
 */

const SRC = join(__dirname, '..', 'src');

/** table -> set of column names. */
function buildSchema(): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  const add = (table: string, col: string) => {
    const t = table.toLowerCase();
    if (!tables.has(t)) tables.set(t, new Set());
    tables.get(t)!.add(col.toLowerCase());
  };

  const sources: string[] = [readFileSync(join(SRC, 'schema.pg.sql'), 'utf8')];
  const migDir = join(SRC, 'migrations');
  // Numeric order, not readdir order: a later migration must be able to undo
  // an earlier one, which only works if they are applied in sequence.
  for (const f of readdirSync(migDir)
    .filter((f) => f.endsWith('.ts'))
    .sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0))) {
    sources.push(readFileSync(join(migDir, f), 'utf8'));
  }
  // users.is_bot is created here, outside the migration list.
  sources.push(readFileSync(join(SRC, 'bots', 'schema.ts'), 'utf8'));

  /**
   * A table that is renamed aside and rebuilt must NOT keep its old columns.
   *
   * `analytics_events` is the case that matters: migration 035 created it with
   * `event` / `properties_json` / `created_at`, and 060 renamed it to
   * `analytics_events_v1` before creating a new one with `event_name` /
   * `occurred_at` / `props`. Union the two and every stale column still
   * resolves — which is precisely how a 500 on every iOS analytics call got
   * past this test.
   */
  const applyRenamesAndDrops = (text: string) => {
    for (const m of text.matchAll(
      /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?([a-z_][a-z0-9_]*)\s+RENAME\s+TO\s+([a-z_][a-z0-9_]*)/gi,
    )) {
      const from = m[1]!.toLowerCase();
      const to = m[2]!.toLowerCase();
      const cols = tables.get(from);
      if (!cols) continue;
      tables.set(to, cols);
      tables.delete(from);
    }
    for (const m of text.matchAll(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([a-z_][a-z0-9_]*)/gi)) {
      tables.delete(m[1]!.toLowerCase());
    }
  };

  for (const text of sources) {
    // Before this file's CREATE TABLEs: within migration 060 the rename
    // happens first, and a create that follows must start from nothing.
    applyRenamesAndDrops(text);

    /**
     * CREATE TABLE [IF NOT EXISTS] name ( body ) [trailing clauses] ;
     *
     * The trailing-clause part is load-bearing. `analytics_events` is declared
     * `) PARTITION BY RANGE (occurred_at);` in migration 060, and a pattern
     * that ended at `)\s*;` skipped that table entirely — so the parser kept
     * only the v1 columns from migration 035 and called every v3 column
     * (`event_name`, `occurred_at`, `props`) nonexistent. A schema parser that
     * quietly drops a table is how this whole file goes vacuous.
     */
    const createRe =
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*?)\n\s*\)[^;]*;/gi;
    for (const m of text.matchAll(createRe)) {
      const table = m[1]!;
      for (const rawLine of m[2]!.split('\n')) {
        const line = rawLine.replace(/--.*$/, '').trim();
        if (!line) continue;
        // Skip table-level constraints, which start with a keyword.
        if (/^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT|EXCLUDE)\b/i.test(line)) continue;
        const col = line.match(/^"?([A-Za-z_][A-Za-z0-9_]*)"?\s+/);
        if (col) add(table, col[1]!);
      }
    }
    // ALTER TABLE name ADD COLUMN [IF NOT EXISTS] col
    const alterRe =
      /ALTER\s+TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
    for (const m of text.matchAll(alterRe)) add(m[1]!, m[2]!);
  }
  return tables;
}

const SCHEMA = buildSchema();

/**
 * Every SQL template literal in a file, with template `${...}` holes blanked.
 *
 * The holes are interpolated SQL fragments (shared predicates, column lists).
 * They are checked separately via their own definitions, so blanking them here
 * avoids trying to parse a JS expression as SQL.
 */
function sqlStrings(source: string): string[] {
  const out: string[] = [];
  const looksLikeSql = (s: string) => /\b(SELECT|INSERT|UPDATE|DELETE)\b/i.test(s);

  // Template literals, with `${...}` holes blanked — those are interpolated
  // SQL fragments, checked via their own definitions.
  for (const m of source.matchAll(/`([^`]*)`/g)) {
    if (looksLikeSql(m[1]!)) out.push(m[1]!.replace(/\$\{[^}]*\}/g, ' '));
  }

  /**
   * Single- and double-quoted strings TOO.
   *
   * Leaving these out made this entire file vacuous for every
   * `.prepare('SELECT ...')` not written as a template literal — and several
   * statements in `seo.routes.ts` are plain-quoted. The gap was found by
   * mutation-testing it: reintroducing the real `follows.following_id` bug
   * still passed. A static check that silently inspects nothing is worse than
   * no check, so if you extend this file, mutate it and watch it fail first.
   */
  for (const m of source.matchAll(/'([^'\n]*)'/g)) {
    if (looksLikeSql(m[1]!)) out.push(m[1]!);
  }
  for (const m of source.matchAll(/"([^"\n]*)"/g)) {
    if (looksLikeSql(m[1]!)) out.push(m[1]!);
  }
  return out;
}

/** alias -> table, from FROM/JOIN clauses. */
function aliasMap(sql: string): Map<string, string> {
  const map = new Map<string, string>();
  const re =
    /\b(?:FROM|JOIN)\s+([A-Za-z_][A-Za-z0-9_]*)\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]{0,3})\b/gi;
  for (const m of sql.matchAll(re)) {
    const table = m[1]!.toLowerCase();
    const alias = m[2]!.toLowerCase();
    // Only real tables; LATERAL function aliases are not tables.
    if (SCHEMA.has(table) && !/^(on|as|where|set|and|or|using|left|inner|cross)$/i.test(alias)) {
      map.set(alias, table);
    }
  }
  // `FROM users` with no alias: the table name is its own qualifier.
  for (const m of sql.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\n|,|$|\))/gi)) {
    const t = m[1]!.toLowerCase();
    if (SCHEMA.has(t)) map.set(t, t);
  }
  return map;
}

/** Every `alias.column` reference in a statement. */
function references(sql: string): { alias: string; column: string }[] {
  const out: { alias: string; column: string }[] = [];
  for (const m of sql.matchAll(/\b([A-Za-z_][A-Za-z0-9_]{0,3})\.([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
    out.push({ alias: m[1]!.toLowerCase(), column: m[2]!.toLowerCase() });
  }
  return out;
}

/**
 * Every file whose SQL this checks.
 *
 * The admin API joined the list after the same class of bug reappeared the
 * moment it was written: `drop_events.ends_at` (the column is `expires_at`),
 * plus `deleted_at` and `is_hidden` that the table does not have at all, and a
 * `payouts.order_id` join on a table with no such column and no 'pending'
 * status. Four more of exactly the thing this test is for.
 */
const FILES = [
  join(SRC, 'routes', 'seo.routes.ts'),
  join(SRC, 'migrations', '055_seo_search_visibility.ts'),
  join(SRC, 'admin', 'routes', 'metrics.routes.ts'),
  join(SRC, 'admin', 'routes', 'team.routes.ts'),
  join(SRC, 'admin', 'routes', 'auth.routes.ts'),
  join(SRC, 'admin', 'routes', 'invites.routes.ts'),
  join(SRC, 'admin', 'session.ts'),
  join(SRC, 'admin', 'lockout.ts'),
  join(SRC, 'admin', 'activity.ts'),
  join(SRC, 'admin', 'metricsRead.ts'),
  join(SRC, 'admin', 'passkeys.ts'),
  join(SRC, 'lib', 'adminMetrics.ts'),
  join(SRC, 'lib', 'notifications', 'seed.ts'),
  join(SRC, 'admin', 'routes', 'notifications.routes.ts'),
  join(SRC, 'admin', 'routes', 'automations.routes.ts'),
  join(SRC, 'admin', 'segments.ts'),
  join(SRC, 'admin', 'automations.ts'),
  join(SRC, 'admin', 'testPush.ts'),
  join(SRC, 'lib', 'automationEngine.ts'),
  join(SRC, 'lib', 'adminSummaries.ts'),
  // Added 2026-11-04 after both shipped broken SQL against the post-055
  // `analytics_events`. Neither was on this list, which is the only reason
  // the test did not catch them.
  join(SRC, 'routes', 'analytics.routes.ts'),
  join(SRC, 'lib', 'campaigns.ts'),
];

describe('the reconstructed schema', () => {
  it('found the core tables', () => {
    for (const t of ['users', 'posts', 'replies', 'tools', 'follows', 'ltopics', 'opinions']) {
      expect(SCHEMA.has(t), `table ${t} not found — the schema parser is broken`).toBe(true);
    }
  });

  it('found the columns the SEO work depends on', () => {
    // Spot-checks that would have caught the six bugs, so a parser regression
    // cannot make this whole file silently vacuous.
    expect(SCHEMA.get('tools')!.has('owner_id')).toBe(true);
    expect(SCHEMA.get('tools')!.has('price_inr')).toBe(true);
    expect(SCHEMA.get('tools')!.has('deleted_at')).toBe(false); // the bug
    expect(SCHEMA.get('follows')!.has('followed_id')).toBe(true);
    expect(SCHEMA.get('follows')!.has('following_id')).toBe(false); // the bug
    expect(SCHEMA.get('replies')!.has('post_id')).toBe(true);
    expect(SCHEMA.get('replies')!.has('is_hidden')).toBe(true);
    expect(SCHEMA.get('users')!.has('search_visible')).toBe(true); // migration 055
    expect(SCHEMA.get('users')!.has('is_bot')).toBe(true); // bots/schema.ts
    expect(SCHEMA.get('posts')!.has('club_id')).toBe(true);
  });

  it('found the columns the admin work depends on', () => {
    // The four bugs writing the admin API produced, pinned so a parser
    // regression cannot quietly stop checking for them.
    expect(SCHEMA.get('drop_events')!.has('expires_at')).toBe(true);
    expect(SCHEMA.get('drop_events')!.has('ends_at')).toBe(false); // the bug
    expect(SCHEMA.get('drop_events')!.has('deleted_at')).toBe(false); // the bug
    expect(SCHEMA.get('drop_events')!.has('is_hidden')).toBe(false); // the bug
    expect(SCHEMA.get('payouts')!.has('order_id')).toBe(false); // the bug
    // And the tables the admin adds, so the parser is reading 062/063 at all.
    expect(SCHEMA.has('admin_users')).toBe(true);
    expect(SCHEMA.has('admin_sessions')).toBe(true);
    expect(SCHEMA.has('admin_daily_metrics')).toBe(true);
    expect(SCHEMA.has('notification_templates')).toBe(true);
    expect(SCHEMA.has('campaigns')).toBe(true);
    expect(SCHEMA.has('automation_runs')).toBe(true);
    expect(SCHEMA.get('service_bookings')!.has('amount_inr')).toBe(true);
  });
});


/**
 * Columns named in an `INSERT INTO <table> (a, b, c)`.
 *
 * These carry no alias, so `references()` never saw them and this whole test
 * was blind to the shape that actually shipped:
 *
 *   INSERT INTO analytics_events (event, user_id, properties_json, created_at)
 *
 * after migration 055 rebuilt that table as `event_name` / `occurred_at` /
 * `props`. Every call 500ed, every event the iOS app sent was dropped, and
 * nothing failed until someone read the admin portal and found ios and
 * android reading zero.
 */
function insertTargets(sql: string): { table: string; column: string }[] {
  const out: { table: string; column: string }[] = [];
  for (const m of sql.matchAll(/INSERT\s+INTO\s+([a-z_][a-z0-9_]*)\s*\(([^)]*)\)/gi)) {
    const table = m[1]!.toLowerCase();
    if (!SCHEMA.has(table)) continue;
    for (const raw of m[2]!.split(',')) {
      const col = raw.trim().toLowerCase();
      if (/^[a-z_][a-z0-9_]*$/.test(col)) out.push({ table, column: col });
    }
  }
  return out;
}

describe('every column the SQL names exists', () => {
  for (const file of FILES) {
    const name = file.split(/[\\/]/).pop()!;
    it(`${name}`, () => {
      const source = readFileSync(file, 'utf8');
      const problems: string[] = [];

      for (const sql of sqlStrings(source)) {
        for (const { table, column } of insertTargets(sql)) {
          const cols = SCHEMA.get(table)!;
          if (!cols.has(column)) {
            problems.push(
              `INSERT INTO ${table} names a column "${column}" that does not exist. ` +
                `Columns on ${table}: ${[...cols].sort().join(', ')}`,
            );
          }
        }

        const aliases = aliasMap(sql);
        if (aliases.size === 0) continue; // nothing resolvable; not a failure
        for (const { alias, column } of references(sql)) {
          const table = aliases.get(alias);
          // An unresolved alias is a CTE, a subquery or an output alias — not
          // something this test can judge, so it is skipped rather than failed.
          if (!table) continue;
          const cols = SCHEMA.get(table);
          if (!cols) continue;
          if (!cols.has(column)) {
            problems.push(
              `${table}.${column} (written as "${alias}.${column}") does not exist. ` +
                `Columns on ${table}: ${[...cols].sort().join(', ')}`,
            );
          }
        }
      }

      expect([...new Set(problems)], problems.join('\n\n')).toEqual([]);
    });
  }
});
