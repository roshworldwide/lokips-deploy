import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyPageMeta,
  clearNotFound,
  markNotFound,
  titleOf,
  __resetPageMeta,
} from './usePageMeta';
import { readPreload, readPreloadFor, __resetPreload } from './preload';

/**
 * The head is the one thing the renderer and the app both write, so the rules
 * about who writes what are worth pinning down. The regression these guard
 * against: the old SEO component invented a canonical from the current URL,
 * which is the same bug as the hard-coded homepage canonical.
 */

const head = () => document.head.innerHTML;

beforeEach(() => {
  document.head.innerHTML = '';
  document.title = '';
  __resetPageMeta();
  __resetPreload();
});

afterEach(() => {
  document.head.innerHTML = '';
});

describe('applyPageMeta', () => {
  it('sets the title and the matching og/twitter tags', () => {
    applyPageMeta({ title: 'Bapu Singh (@bapu) · Lokips', description: 'Building Lokips.' });
    expect(document.title).toBe('Bapu Singh (@bapu) · Lokips');
    expect(head()).toContain('property="og:title"');
    expect(head()).toContain('name="twitter:title"');
    expect(head()).toContain('name="description"');
  });

  it('does NOT create a canonical when none is given', () => {
    // The whole point. A self-canonical on an app-only route or a 404 is the
    // original bug in a new place.
    applyPageMeta({ title: 'x', description: 'y' });
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('meta[property="og:url"]')).toBeNull();
  });

  it('moves canonical and og:url together', () => {
    applyPageMeta({ title: 'x', description: 'y', canonical: 'https://lokips.com/post/1' });
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://lokips.com/post/1',
    );
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      'https://lokips.com/post/1',
    );
  });

  it('updates an existing tag rather than adding a second one', () => {
    applyPageMeta({ title: 'a', description: 'first' });
    applyPageMeta({ title: 'b', description: 'second' });
    expect(document.querySelectorAll('meta[name="description"]').length).toBe(1);
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'second',
    );
  });

  it('skips fields that are absent', () => {
    applyPageMeta({ title: 'only a title' });
    expect(document.querySelector('meta[name="description"]')).toBeNull();
  });

  it('never writes a robots tag', () => {
    applyPageMeta({ title: 'x', description: 'y', canonical: 'https://lokips.com/' });
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
  });
});

describe('markNotFound', () => {
  it('adds noindex and drops a stale canonical', () => {
    applyPageMeta({ title: 'x', description: 'y', canonical: 'https://lokips.com/post/1' });
    markNotFound();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    // A canonical left pointing at the page that failed to load would ask
    // Google to index an error view.
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('meta[property="og:url"]')).toBeNull();
  });

  it('is reversible', () => {
    markNotFound();
    clearNotFound();
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
  });

  it('leaves a robots tag it did not write', () => {
    applyPageMeta({ title: 'x' });
    const el = document.createElement('meta');
    el.setAttribute('name', 'robots');
    el.setAttribute('content', 'noindex, follow');
    document.head.appendChild(el);
    clearNotFound();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, follow',
    );
  });
});

describe('titleOf', () => {
  it('joins parts with the Lokips suffix', () => {
    expect(titleOf(['Bapu Singh', '(@bapu)'])).toBe('Bapu Singh (@bapu) · Lokips');
  });

  it('falls back to the bare site name', () => {
    expect(titleOf([null, undefined, '  '])).toBe('Lokips');
  });
});

describe('readPreload', () => {
  const put = (json: string) => {
    const el = document.createElement('script');
    el.id = 'lokips-preload';
    el.type = 'application/json';
    el.textContent = json;
    document.body.appendChild(el);
  };

  it('reads the renderer payload and removes the element', () => {
    put(JSON.stringify({ robots: 'index, follow', canonicalPath: '/post/1', data: { id: '1' } }));
    const p = readPreload<{ id: string }>();
    expect(p?.canonicalPath).toBe('/post/1');
    expect(p?.data.id).toBe('1');
    // One-shot handoff: leaving it in the DOM invites stale reads.
    expect(document.getElementById('lokips-preload')).toBeNull();
  });

  it('caches, so a second reader still gets the data', () => {
    put(JSON.stringify({ robots: 'index', canonicalPath: '/', data: 1 }));
    expect(readPreload()).not.toBeNull();
    // Without the cache this would be null and the app would refetch — the
    // exact thing the preload exists to avoid.
    expect(readPreload()).not.toBeNull();
  });

  it('returns null when there is no element', () => {
    expect(readPreload()).toBeNull();
  });

  it('returns null for malformed JSON instead of throwing', () => {
    put('{not json');
    expect(readPreload()).toBeNull();
  });

  it('returns null for a payload of the wrong shape', () => {
    put(JSON.stringify({ nope: true }));
    expect(readPreload()).toBeNull();
  });

  it('only hands the payload to the matching path', () => {
    put(JSON.stringify({ robots: 'index', canonicalPath: '/post/1', data: 1 }));
    expect(readPreloadFor('/post/2')).toBeNull();
    __resetPreload();
    put(JSON.stringify({ robots: 'index', canonicalPath: '/post/1', data: 1 }));
    expect(readPreloadFor('/post/1')).not.toBeNull();
  });

  it('matches a Devanagari path regardless of Unicode form', () => {
    const nfc = '/hashtag/भारत'.normalize('NFC');
    put(JSON.stringify({ robots: 'index', canonicalPath: nfc, data: 1 }));
    expect(readPreloadFor('/hashtag/भारत'.normalize('NFD'))).not.toBeNull();
  });
});
