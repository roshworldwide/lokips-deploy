import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guards on the migration list that a database would catch, and that we have
 * no database here to catch.
 *
 * Both bugs below are real and both were introduced by renumbering, which is
 * how migration numbers get picked in this repo: a number is chosen on a
 * branch, a different branch takes it first, and whoever merges second moves
 * one file. The move is a one-line edit that typechecks, passes every existing
 * test, and is only wrong at `runMigrations()` time against a live database.
 *
 *  1. **Two migrations with the same version.** `schema_version` has one row
 *     per version, so whichever of the two runs first marks that version done
 *     and the other is skipped **forever** — on every environment, silently.
 *     Hit once already: 055 was `seo_search_visibility` on main and
 *     `analytics_events_v3` on `feat/event-tracking-v3`.
 *  2. **A migration ordered before the thing it depends on.** The `rpt_*`
 *     views select `is_internal`, `is_bot`, `occurred_at` and `event_name`,
 *     which exist only on the v3 `analytics_events` created by 060. The views
 *     sat at 056, so they ran against the flat v1 table from 035, where
 *     `CREATE OR REPLACE VIEW` fails with `column e.is_internal does not
 *     exist`. A throwing migration aborts the whole run, so the backend does
 *     not boot — found by reading, after the merge, never by a test.
 *
 * These are source-level assertions because that is what can run here. They
 * are not a substitute for applying the migrations to a real Postgres; see
 * `scripts/verify-seo-sql.mjs` for the same compromise made for the SEO SQL.
 */

const DIR = join(__dirname, '..', 'src', 'migrations');

interface Mig {
  file: string;
  version: number;
  name: string;
  sql: string;
}

/** Every migration file, as the runner sees it: version, name and its SQL. */
function migrations(): Mig[] {
  const out: Mig[] = [];
  for (const file of readdirSync(DIR).sort()) {
    if (!/^\d{3}_.*\.ts$/.test(file)) continue;
    const src = readFileSync(join(DIR, file), 'utf8');
    // `version:` and `name:` as the migration object declares them — not the
    // filename, which is exactly the pair that drifts when a file is renamed.
    const v = src.match(/^\s*version:\s*(\d+)\s*,/m);
    const n = src.match(/^\s*name:\s*'([^']+)'\s*,/m);
    expect(v, `${file}: no \`version:\` found`).not.toBeNull();
    expect(n, `${file}: no \`name:\` found`).not.toBeNull();
    out.push({ file, version: Number(v![1]), name: n![1], sql: src });
  }
  expect(out.length, 'no migrations parsed — did the directory layout change?').toBeGreaterThan(20);
  return out;
}

const ALL = migrations();

/** The order `runMigrations()` applies them in (`index.ts` sorts by version). */
const ORDERED = [...ALL].sort((a, b) => a.version - b.version);

describe('migration versions', () => {
  it('are unique', () => {
    const byVersion = new Map<number, string[]>();
    for (const m of ALL) {
      byVersion.set(m.version, [...(byVersion.get(m.version) ?? []), m.file]);
    }
    const dupes = [...byVersion.entries()].filter(([, files]) => files.length > 1);
    expect(
      dupes.map(([v, files]) => `version ${v}: ${files.join(' and ')}`),
      'two migrations share a version — the second will be skipped forever on every environment',
    ).toEqual([]);
  });

  it('match their filename', () => {
    // A renumbered file whose `version:` was not updated is the same hazard as
    // a duplicate, just harder to see in a diff.
    for (const m of ALL) {
      const fromName = Number(m.file.slice(0, 3));
      expect(m.version, `${m.file} declares version ${m.version}`).toBe(fromName);
    }
  });

  it('are all registered in index.ts', () => {
    // A migration nobody imports never runs, and the gap is invisible until a
    // query hits the missing table.
    const index = readFileSync(join(DIR, 'index.ts'), 'utf8');
    for (const m of ALL) {
      const id = `m${String(m.version).padStart(3, '0')}`;
      expect(index, `${m.file} is not imported in index.ts`).toContain(`from './${m.file.replace(/\.ts$/, '.js')}'`);
      // Present in the ALL array, not merely imported.
      expect(
        new RegExp(`^\\s*${id},`, 'm').test(index),
        `${id} is imported but missing from the ALL array in index.ts`,
      ).toBe(true);
    }
  });
});

describe('migration dependencies', () => {
  /** The migration that creates the v3 `analytics_events`, by name not number. */
  const v3Table = ORDERED.find((m) => m.name === 'analytics_events_v3');

  it('has the v3 analytics_events migration', () => {
    expect(v3Table, 'analytics_events_v3 is gone — has tracking v3 been reverted?').toBeDefined();
  });

  it('creates the v3 analytics_events before anything selects its columns', () => {
    /**
     * The columns that only exist after the v3 table is built. `event_name` is
     * the clearest marker: the v1 table's column is `event`, so any SQL
     * mentioning `event_name` cannot run until 060 has.
     */
    const V3_ONLY = ['event_name', 'occurred_at', 'is_internal', 'is_bot'];
    const cut = v3Table!.version;

    for (const m of ORDERED) {
      if (m.version >= cut) continue;
      // Only SQL that actually reads analytics_events matters; `is_bot` on
      // `users` (migration 055) is a different column of the same name.
      if (!/\banalytics_events\b/.test(m.sql)) continue;
      const used = V3_ONLY.filter((c) => new RegExp(`\\b${c}\\b`).test(m.sql));
      expect(
        used,
        `${m.file} (version ${m.version}) reads analytics_events and uses ${used.join(', ')}, ` +
          `which only exist after ${v3Table!.file} (version ${cut}). ` +
          `It will fail at CREATE time and abort the migration run.`,
      ).toEqual([]);
    }
  });

  it('creates the rpt_* views after the table they select from', () => {
    const views = ORDERED.find((m) => m.name === 'analytics_reporting_views');
    expect(views, 'analytics_reporting_views is gone').toBeDefined();
    expect(
      views!.version,
      `${views!.file} must sort AFTER ${v3Table!.file} — the views select v3-only columns`,
    ).toBeGreaterThan(v3Table!.version);
  });
});
