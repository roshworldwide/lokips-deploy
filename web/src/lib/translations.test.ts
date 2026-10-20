import { describe, expect, it } from 'vitest';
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
