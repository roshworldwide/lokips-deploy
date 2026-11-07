import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { EVENTS, RETIRED_EVENTS, isEventName } from '../src/lib/analytics/catalogue.js';

/**
 * Every event name the iOS and Android apps send must exist in the catalogue,
 * as a `client` event.
 *
 * The sink answers `unknown_event` and drops anything else. That rejection is
 * a number in a counter, not an error anyone sees: the app keeps sending, the
 * server keeps discarding, and the first symptom is a dashboard reading zero
 * weeks later. This repository has now lost analytics twice to a silent
 * mismatch between what a client sends and what the server will store —
 * `POST /analytics/events` writing columns that migration 060 had removed, and
 * before that the Drops events nothing emitted.
 *
 * The apps cannot be redeployed as quickly as this backend can, so the
 * contract has to be checked here, where a rename is cheap to catch.
 *
 * It reads the app sources directly rather than a generated manifest: a
 * manifest is another thing to forget to regenerate, and the point is to catch
 * the case where somebody forgot.
 */

const REPO = join(__dirname, '..', '..');
const IOS = join(REPO, 'ios');
const ANDROID = join(REPO, 'android', 'app', 'src', 'main');

function sources(dir: string, ext: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sources(full, ext));
    else if (entry.endsWith(ext)) out.push(full);
  }
  return out;
}

/** `track("name"` / `track(.someCase` style call sites, by literal name. */
function trackedNames(files: string[], patterns: RegExp[]): Set<string> {
  const found = new Set<string>();
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const rx of patterns) {
      for (const m of text.matchAll(rx)) found.add(m[1]!);
    }
  }
  return found;
}

describe('the events the apps send', () => {
  const androidFiles = sources(ANDROID, '.kt');
  const iosFiles = sources(IOS, '.swift').filter((f) => !f.includes('Tests'));

  it('found the app sources at all', () => {
    // Without this the assertions below pass for having scanned nothing, which
    // is the failure mode every scanning test in this repo has had at least
    // once.
    expect(androidFiles.length, 'no Android sources found').toBeGreaterThan(50);
    expect(iosFiles.length, 'no iOS sources found').toBeGreaterThan(50);
  });

  it('Android sends only catalogued client events', () => {
    const names = trackedNames(androidFiles, [
      /\bAnalytics\.track\(\s*"([a-z][a-z0-9_]*)"/g,
      /\btrack\(\s*"([a-z][a-z0-9_]*)"\s*,/g,
    ]);
    expect(names.size, 'no Analytics.track call sites matched').toBeGreaterThan(10);

    const problems: string[] = [];
    for (const name of [...names].sort()) {
      if (!isEventName(name)) {
        problems.push(`${name} — not in the catalogue, the sink answers unknown_event`);
        continue;
      }
      if (EVENTS[name].source === 'server') {
        problems.push(`${name} — a server event; the sink answers server_only and the app's copy is dropped`);
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('iOS sends only catalogued client events', () => {
    // The iOS names live in one enum, as `case foo = "foo_bar"`.
    const enumFile = join(IOS, 'LokipsiOS', 'Core', 'Analytics', 'AnalyticsEvent.swift');
    expect(existsSync(enumFile), `${enumFile} is gone — update this test`).toBe(true);
    const names = new Set(
      [...readFileSync(enumFile, 'utf8').matchAll(/=\s*"([a-z][a-z0-9_]*)"/g)].map((m) => m[1]!),
    );
    expect(names.size, 'no event names parsed from AnalyticsEvent.swift').toBeGreaterThan(10);

    const problems: string[] = [];
    for (const name of [...names].sort()) {
      // A retired event may still have an enum case: the feature is gone and
      // no call site fires it, so nothing reaches the sink. Reviving one means
      // taking it out of RETIRED_EVENTS first, which is a deliberate act.
      if (RETIRED_EVENTS.has(name)) continue;
      if (!isEventName(name)) {
        problems.push(`${name} — not in the catalogue, the sink answers unknown_event`);
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('both apps send session_started, or active users read zero for them', () => {
    /**
     * Daily, weekly and monthly active users are defined in
     * `lib/adminMetrics.ts` as distinct users with a `session_started` event.
     * A client that never sends one is invisible to all three, however much it
     * is used — which is exactly what the admin portal showed for ios and
     * android while web worked.
     */
    const android = trackedNames(androidFiles, [/\bAnalytics\.track\(\s*"([a-z][a-z0-9_]*)"/g]);
    expect(
      android.has('session_started'),
      'Android sends no session_started: DAU/WAU/MAU will read zero for android',
    ).toBe(true);

    const iosText = iosFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(
      /sessionStarted|"session_started"/.test(iosText),
      'iOS sends no session_started: DAU/WAU/MAU will read zero for ios',
    ).toBe(true);
  });
});
