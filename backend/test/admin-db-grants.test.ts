import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every table the admin API queries must be granted to `lokips_admin_api`.
 *
 * The admin API runs as a restricted role (spec section 11) that deliberately
 * cannot read `analytics_events`, `messages`, `posts` or a Lokips user's email.
 * The failure mode this guards is narrow and nasty: someone adds a query
 * against a new table, it works perfectly in development — where the API still
 * connects with `DATABASE_URL` and has every privilege — and then throws
 * `permission denied for table …` the first time it runs in production,
 * on whichever dashboard happens to load first.
 *
 * Nothing else catches that. The SQL column test proves the columns exist; it
 * says nothing about whether this role may read them.
 *
 * It also fails in the other direction, on a grant for a table nothing queries,
 * because a privilege nobody needs is one nobody will notice is wrong.
 */

const SRC = join(__dirname, '..', 'src', 'admin');
const GRANTS = join(__dirname, '..', 'scripts', 'admin-db-role.sql');

/** Every .ts file under src/admin. */
function sources(dir = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sources(full));
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

/**
 * The SQL strings in a file — template literals and quoted strings containing
 * a statement keyword.
 *
 * Scanning whole files does not work, and the way it failed is instructive:
 * the first version of this matched English prose in comments, so "FROM the",
 * "JOIN a" and "section" all arrived as tables needing grants. SQL only.
 */
function sqlStrings(file: string): string[] {
  /**
   * Comments go first, and that is not tidiness.
   *
   * `'([^'\n]*)'` treats an apostrophe in prose as an opening quote, so
   * "A campaign's copy comes from the campaign row" became a string, and
   * "from the" became a table called `the`. Two of these survived into the
   * second version of this test.
   */
  const source = file
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  const out: string[] = [];
  const looksLikeSql = (t: string) => /\b(SELECT|INSERT|UPDATE|DELETE)\b/i.test(t);
  for (const m of source.matchAll(/`([^`]*)`/g)) {
    if (looksLikeSql(m[1]!)) out.push(m[1]!.replace(/\$\{[^}]*\}/g, ' '));
  }
  for (const m of source.matchAll(/'([^'\n]*)'/g)) if (looksLikeSql(m[1]!)) out.push(m[1]!);
  for (const m of source.matchAll(/"([^"\n]*)"/g)) if (looksLikeSql(m[1]!)) out.push(m[1]!);
  return out;
}

/**
 * Table names a file's SQL reads or writes.
 *
 * CTE names are stripped: `WITH sess AS (...) ... JOIN sess s` would otherwise
 * look like a table called `sess` that needs a grant.
 */
function tablesIn(source: string): Set<string> {
  const found = new Set<string>();

  for (const raw of sqlStrings(source)) {
    // SQL `--` comments as well as JS ones. These statements are commented,
    // and "-- numbers from copy that ..." reads as a table named `copy`.
    const sql = raw.replace(/--.*$/gm, ' ');
    const ctes = new Set<string>();
    for (const m of sql.matchAll(/(?:\bWITH\b|,)\s*([a-z_][a-z0-9_]*)\s+AS\s*\(/gi)) {
      ctes.add(m[1]!.toLowerCase());
    }
    for (const m of sql.matchAll(
      /\b(?:FROM|JOIN|INTO|UPDATE|DELETE\s+FROM)\s+([a-z_][a-z0-9_]*)/gi,
    )) {
      const name = m[1]!.toLowerCase();
      if (ctes.has(name)) continue;
      // Not tables: SQL keywords that can follow these words, and the catalog.
      if (['select', 'values', 'set', 'only', 'lateral', 'generate_series'].includes(name)) continue;
      if (name.startsWith('information_schema') || name.startsWith('pg_')) continue;
      found.add(name);
    }
  }
  return found;
}

/** Tables named in a GRANT ... ON <list> TO lokips_admin_api statement. */
function grantedTables(sql: string): Set<string> {
  const granted = new Set<string>();
  // GRANT <privs> ON [<cols>] <table list> TO lokips_admin_api;
  for (const m of sql.matchAll(
    /GRANT\s+[^;]*?\bON\s+((?:(?!\bTO\b)[\s\S])*?)\s+TO\s+lokips_admin_api/gi,
  )) {
    for (const raw of m[1]!.split(',')) {
      // Strip a column list: `SELECT (id, opened_at) ON notifications` leaves
      // the table after the closing paren.
      const name = raw.replace(/\([^)]*\)/g, '').replace(/\bSEQUENCE\b/gi, '').trim().toLowerCase();
      if (/^[a-z_][a-z0-9_]*$/.test(name)) granted.add(name);
    }
  }
  return granted;
}

/**
 * Queried by code that lives under `src/admin/` but only ever RUNS in the main
 * backend (section 8.3), so the admin role must NOT be granted them.
 *
 * `automations.ts` ATTRIBUTES is the case: its `read()` functions are called
 * by the automation worker, never by an admin route. Leaving them ungranted is
 * deliberate — if someone wires `conditionsPass()` into an endpoint it should
 * fail loudly rather than quietly widen what the portal can see.
 */
const MAIN_BACKEND_ONLY = new Set(['posts', 'drops']);

const SQL = readFileSync(GRANTS, 'utf8');
const GRANTED = grantedTables(SQL);

describe('the admin database role', () => {
  it('parses the grant script', () => {
    // If this regex ever stops matching, every assertion below passes
    // vacuously — which is how a privilege test becomes decoration.
    expect(GRANTED.size, 'no grants parsed — the parser or the script changed').toBeGreaterThan(15);
    expect(GRANTED.has('admin_users')).toBe(true);
    expect(GRANTED.has('admin_daily_metrics')).toBe(true);
  });

  it('grants every table the admin API queries', () => {
    const missing = new Map<string, string[]>();
    for (const file of sources()) {
      const name = file.slice(file.indexOf('admin')).replace(/\\/g, '/');
      for (const table of tablesIn(readFileSync(file, 'utf8'))) {
        if (GRANTED.has(table) || MAIN_BACKEND_ONLY.has(table)) continue;
        missing.set(table, [...(missing.get(table) ?? []), name]);
      }
    }
    expect(
      [...missing.entries()].map(([t, files]) => `${t} (queried in ${files.join(', ')})`),
      'these tables are queried by the admin API but not granted to lokips_admin_api — ' +
        'they will throw "permission denied" in production and nowhere else',
    ).toEqual([]);
  });

  it('grants nothing the admin API never queries', () => {
    const queried = new Set<string>();
    for (const file of sources()) for (const t of tablesIn(readFileSync(file, 'utf8'))) queried.add(t);
    // Views the dashboards may grow into, granted together as a set.
    const ALLOWED_SPARE = new Set([
      'rpt_daily_active', 'rpt_retention', 'rpt_drops_daily',
      'rpt_notification_suppressions', 'rpt_web_network', 'rpt_devhelp',
    ]);
    const unused = [...GRANTED].filter((t) => !queried.has(t) && !ALLOWED_SPARE.has(t));
    expect(unused, 'granted but never queried — drop it rather than leaving the privilege').toEqual([]);
  });

  it('refuses the things section 11 forbids', () => {
    // The whole point of the role. Asserted against the script text, since
    // there is no database here to ask.
    for (const forbidden of [
      'analytics_events', 'messages', 'conversations', 'replies',
      'banking_details', 'sessions', 'payment_events',
    ]) {
      expect(GRANTED.has(forbidden), `${forbidden} must not be granted`).toBe(false);
    }
  });

  it('reads users and notifications by column, never whole-table', () => {
    /**
     * A bare `GRANT SELECT ON users` would hand the portal every Lokips
     * account's email and phone number, which section 11 forbids in as many
     * words. The column list is the control, so this checks the column form is
     * what the script uses.
     */
    expect(SQL).toMatch(
      /GRANT\s+SELECT\s*\(\s*id\s*,\s*is_bot\s*,\s*is_internal\s*,\s*status\s*,\s*deleted_at\s*\)\s+ON\s+users/i,
    );
    expect(SQL).toMatch(/GRANT\s+SELECT\s*\(\s*id\s*,\s*opened_at\s*\)\s+ON\s+notifications/i);
    expect(SQL).toMatch(/GRANT\s+SELECT\s*\(\s*user_id\s*\)\s+ON\s+devices/i);
    // And never the whole table for any of the three.
    expect(SQL).not.toMatch(/GRANT\s+SELECT\s+ON\s+users\b/i);
    expect(SQL).not.toMatch(/GRANT\s+SELECT\s+ON\s+notifications\b/i);
  });

  it('verifies itself when run', () => {
    // The script ends with DO blocks that RAISE if a restriction did not take.
    // Without them a typo in a GRANT is silent until someone reads a dashboard
    // they should not have been able to read.
    expect(SQL).toContain('has_table_privilege');
    expect(SQL).toContain('has_column_privilege');
    expect(SQL).toMatch(/RAISE EXCEPTION .*analytics_events/);
    expect(SQL).toMatch(/RAISE EXCEPTION .*users\.email/);
  });
});
