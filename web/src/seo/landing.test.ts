import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildWebLanding,
  pageTypeOf,
  referrerType,
  __resetWebLanding,
} from './landing';

/**
 * The privacy assertion here is the point of the file: a referrer may carry
 * someone's search terms, so only a coarse category may ever leave this
 * module.
 */

beforeEach(() => {
  __resetWebLanding();
});

describe('pageTypeOf', () => {
  it.each([
    ['/', 'home'],
    ['/social', 'home'],
    ['/profile/bapu', 'profile'],
    ['/post/abc123', 'post'],
    ['/videos', 'clip'],
    ['/hashtag/cricket', 'hashtag'],
    ['/trending', 'trending'],
    ['/opinions', 'opinions'],
    ['/opinions/cricket', 'opinions'],
    ['/tool/abc', 'tool'],
    ['/ai-network', 'category'],
    ['/messages', 'other'],
    ['/nonsense-xyz', 'other'],
  ])('classifies %s as %s', (path, expected) => {
    expect(pageTypeOf(path)).toBe(expected);
  });

  it('uses the same route list the renderer does', () => {
    // So page_type cannot claim 'profile' for a path the renderer 404s.
    expect(pageTypeOf('/profile/ab')).toBe('other'); // too short to be a handle
  });
});

describe('referrerType', () => {
  it('treats a missing referrer as direct', () => {
    expect(referrerType(null)).toBe('direct');
    expect(referrerType('')).toBe('direct');
  });

  it('classifies the search engines', () => {
    expect(referrerType('https://www.google.com/search?q=secret+thing')).toBe('google');
    expect(referrerType('https://www.google.co.in/search?q=x')).toBe('google');
    expect(referrerType('https://www.bing.com/search?q=x')).toBe('bing');
    expect(referrerType('https://duckduckgo.com/?q=x')).toBe('other_search');
  });

  it('classifies the social sources', () => {
    expect(referrerType('https://wa.me/')).toBe('other');
    expect(referrerType('https://www.whatsapp.com/')).toBe('whatsapp');
    expect(referrerType('https://t.co/abc')).toBe('x');
    expect(referrerType('https://x.com/i/status/1')).toBe('x');
    expect(referrerType('https://www.instagram.com/p/x/')).toBe('instagram');
    expect(referrerType('https://www.linkedin.com/feed/')).toBe('other_social');
  });

  it('never returns anything outside the fixed set', () => {
    const allowed = new Set([
      'google',
      'bing',
      'other_search',
      'whatsapp',
      'x',
      'instagram',
      'other_social',
      'direct',
      'other',
    ]);
    for (const r of [
      'https://evil.example/?q=a',
      'not a url',
      'javascript:alert(1)',
      'https://google.com.evil.example/search?q=x',
      '//protocol-relative',
    ]) {
      expect(allowed.has(referrerType(r)), r).toBe(true);
    }
  });

  it('does not mistake a look-alike host for Google', () => {
    // google.com.evil.example must not be classified as google.
    expect(referrerType('https://google.com.evil.example/search?q=x')).not.toBe('google');
  });

  it('handles a malformed referrer without throwing', () => {
    expect(() => referrerType('::::')).not.toThrow();
  });
});

describe('buildWebLanding', () => {
  it('carries only the three coarse fields', () => {
    const e = buildWebLanding(false);
    expect(e && Object.keys(e).sort()).toEqual(['is_logged_in', 'page_type', 'referrer_type']);
  });

  it('never leaks the referrer URL or a query string', () => {
    // The whole reason this module exists: a Google referrer can contain the
    // user's search terms, which must not be stored against their session.
    Object.defineProperty(document, 'referrer', {
      value: 'https://www.google.com/search?q=something+private',
      configurable: true,
    });
    __resetWebLanding();
    const e = buildWebLanding(true);
    const json = JSON.stringify(e);
    expect(json).not.toContain('something');
    expect(json).not.toContain('?');
    expect(json).not.toContain('google.com');
    expect(e?.referrer_type).toBe('google');
  });

  it('fires once per session', () => {
    expect(buildWebLanding(false)).not.toBeNull();
    // A reload or an in-app navigation must not re-fire it.
    expect(buildWebLanding(false)).toBeNull();
  });
});
