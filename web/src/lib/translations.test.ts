import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SUPPORTED_LANGUAGES, translations, type SupportedLanguage } from './translations';
import { translate } from '@/contexts/LanguageContext';

/**
 * The guardrail for multilingual support.
 *
 * English is the source language and the fallback, so a key missing from one of
 * the other six is invisible in testing — the interface quietly shows English
 * on that one label and nobody notices until a user does. These assertions make
 * that a failing test instead.
 *
 * The spec's hard rule is the last one: "Never show a blank label, a raw key,
 * or a placeholder."
 */

const CODES = SUPPORTED_LANGUAGES.map((l) => l.code);
const OTHERS = CODES.filter((c) => c !== 'en') as SupportedLanguage[];
const enKeys = Object.keys(translations.en).sort();

describe('translation catalogue', () => {
  it('ships the seven languages the spec names', () => {
    expect(CODES).toEqual(['en', 'hi', 'mr', 'bn', 'ta', 'te', 'kn']);
  });

  it('has a dictionary for every advertised language', () => {
    for (const code of CODES) {
      expect(Object.keys(translations[code]).length).toBeGreaterThan(0);
    }
  });

  it.each(OTHERS)('%s covers every English key', (lang) => {
    const missing = enKeys.filter((k) => !(k in translations[lang]));
    expect(missing).toEqual([]);
  });

  // A key only in a translated dictionary can never be reached through English,
  // so English alone silently falls through to whatever inline default the
  // caller passed — the one language that skips the catalogue entirely.
  it.each(OTHERS)('%s has no key English is missing', (lang) => {
    const orphans = Object.keys(translations[lang]).filter((k) => !(k in translations.en));
    expect(orphans).toEqual([]);
  });

  it.each(CODES)('%s has no blank values', (lang) => {
    const blank = Object.entries(translations[lang])
      .filter(([, v]) => typeof v !== 'string' || v.trim() === '')
      .map(([k]) => k);
    expect(blank).toEqual([]);
  });

  // `{name}` in English but `{nombre}` in a translation renders the raw brace
  // to the user. Placeholders are code, not prose.
  it.each(OTHERS)('%s keeps the same interpolation placeholders', (lang) => {
    const ph = (s: string) => (s.match(/\{[a-zA-Z0-9_]+\}/g) ?? []).sort().join(',');
    const drifted = enKeys
      .filter((k) => ph(translations.en[k]) !== ph(translations[lang][k] ?? ''))
      .map((k) => `${k}: en(${ph(translations.en[k])}) vs ${lang}(${ph(translations[lang][k] ?? '')})`);
    expect(drifted).toEqual([]);
  });

  // Product names stay untranslated per the spec. Checked on the keys whose
  // English value IS the bare product name — a name inside a sentence is the
  // translator's business, a standalone label is not.
  it.each(OTHERS)('%s leaves bare product names alone', (lang) => {
    const PRODUCTS = ['Lokips', 'Web Network', 'Developer Help', 'Clips', 'Portfolio', 'Bureaucrat'];
    const wrong = enKeys
      .filter((k) => PRODUCTS.includes(translations.en[k].trim()))
      .filter((k) => translations[lang][k]?.trim() !== translations.en[k].trim())
      .map((k) => `${k}: expected "${translations.en[k]}", got "${translations[lang][k]}"`);
    expect(wrong).toEqual([]);
  });
});

describe('translate() fallback', () => {
  it('uses the chosen language when present', () => {
    expect(translate('hi', 'nav.home')).toBe(translations.hi['nav.home']);
  });

  it('falls back to English for a key a language is missing', () => {
    // Simulated rather than relying on a real gap, since the tests above
    // assert there are none.
    expect(translate('hi', '__definitely.missing__', 'Fallback text')).toBe('Fallback text');
  });

  it('never renders a raw key', () => {
    const out = translate('kn', 'nav.help_centre_missing_entirely');
    expect(out).not.toContain('.');
    expect(out).not.toBe('nav.help_centre_missing_entirely');
    expect(out.trim()).not.toBe('');
  });

  it('interpolates values into the chosen language', () => {
    expect(translate('en', '__x__', 'Hello {name}', { name: 'Asha' })).toBe('Hello Asha');
  });
});

/**
 * The gap the parity tests above cannot see.
 *
 * Those compare the seven dictionaries against each other, so a key missing
 * from ALL seven is missing consistently and every one of them passes. The
 * call site still renders — `t()` falls back to the inline English — so the
 * label looks right in development and is English in all seven languages
 * forever. 21 keys had drifted into exactly that state before this test
 * existed.
 */
describe('every key a call site asks for', () => {
  /**
   * `__dirname` is undefined in this ESM test and `import.meta.url` is not a
   * file: URL under vitest's transform, so the directory is found by looking
   * for a file known to live in it. `process.cwd()` alone was wrong too — it
   * resolved to another workspace's `src`, which has no `t()` calls, so the
   * scan ran against the wrong tree and found nothing.
   */
  const SRC = [join(process.cwd(), 'src'), join(process.cwd(), 'web', 'src')].find((p) =>
    existsSync(join(p, 'lib', 'translations.ts')),
  );

  /**
   * A fresh regex per call, driven by `exec`.
   *
   * `String.prototype.matchAll` returned nothing here while `.includes()` on
   * the same text was true and the pattern printed correctly — vitest's jsdom
   * environment and this module do not share a realm, and the lookup failed
   * silently. Silently is the problem: the assertion below passed for having
   * found no keys at all.
   */
  function keysIn(text: string): string[] {
    // The trailing [,)] skips a key built by concatenation --
    // t('auth.reason_' + slug, reason) -- which has no single literal
    // to check. Those families are covered by their call site's fallback.
    const rx = /\bt\(\s*'([a-z0-9_]+(?:\.[a-z0-9_]+)+)'\s*[,)]/g;
    const out: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = rx.exec(text)) !== null) out.push(m[1]!);
    return out;
  }

  function sources(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) out.push(...sources(full));
      else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
    }
    return out;
  }

  it('exists in the catalogue', () => {
    const missing = new Map<string, string[]>();
    for (const file of sources(SRC!)) {
      for (const key of keysIn(readFileSync(file, 'utf8'))) {
        if (key in translations.en) continue;
        const rel = file.slice(file.indexOf('src')).split('\\').join('/');
        missing.set(key, [...(missing.get(key) ?? []), rel]);
      }
    }
    expect(
      [...missing.entries()].map(([k, files]) => `${k} (used in ${[...new Set(files)].join(', ')})`),
      'these keys are asked for by t() but are in no dictionary - they render ' +
        'their inline English in all seven languages, and nothing else notices',
    ).toEqual([]);
  });

  it('finds the call sites at all', () => {
    // Without this the assertion above passes for having scanned nothing,
    // which is how a guard becomes decoration. It has already caught two
    // ways of scanning the wrong thing.
    expect(SRC, 'could not locate web/src from ' + process.cwd()).toBeTruthy();
    const files = sources(SRC!);
    expect(files.length, 'scanned no files under ' + SRC).toBeGreaterThan(100);
    const used = new Set(files.flatMap((f) => keysIn(readFileSync(f, 'utf8'))));
    expect(used.size, 'no t() call sites matched - the scanner or the idiom changed').toBeGreaterThan(300);
  });
});
