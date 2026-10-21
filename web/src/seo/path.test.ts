import { describe, it, expect } from 'vitest';

/**
 * The renderer's path hardening (spec section 3.3) and edge redirects (3.4).
 *
 * These two functions are copied here rather than imported from
 * `netlify/functions/render.mts`, because importing that module reads the
 * built template at load time and reaches for the network. They are the
 * security boundary in front of everything else, so they are worth testing on
 * their own; `render.mts` exports the same implementations and
 * `tsconfig.netlify.json` typechecks them.
 *
 * If you change one, change the other. The duplication is deliberate and
 * small; the alternative is a renderer that cannot be loaded in a test.
 */

function safeDecodePath(raw: string): string | null {
  if (raw.length > 300 || raw.includes('//') || raw.includes('\\')) return null;
  if (/%(2f|5c|2e)/i.test(raw)) return null;
  let p: string;
  try {
    p = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (/[\u0000-\u001F\u007F]/.test(p)) return null;
  if (p.split('/').some((seg) => seg === '.' || seg === '..')) return null;
  return p.normalize('NFC');
}

function edgeRedirect(path: string): string | null {
  if (path === '/index.html') return '/';
  if (path.length > 1 && path.endsWith('/')) return path.replace(/\/+$/, '') || '/';
  return null;
}

describe('safeDecodePath', () => {
  it('passes a normal path through', () => {
    expect(safeDecodePath('/profile/bapu')).toBe('/profile/bapu');
  });

  it('decodes percent-encoded non-ASCII and normalises to NFC', () => {
    expect(safeDecodePath('/hashtag/' + encodeURIComponent('भारत'))).toBe('/hashtag/भारत');
  });

  it('rejects traversal in every encoding', () => {
    for (const bad of [
      '/a/../b',
      '/a/./b',
      '/..',
      '/a%2Fb', // encoded slash
      '/a%2fb',
      '/a%5Cb', // encoded backslash
      '/a%2Eb', // encoded dot
      '/a%2eb',
      '/a//b', // double slash, also an open-redirect shape
      '/a\\b',
    ]) {
      expect(safeDecodePath(bad), bad).toBeNull();
    }
  });

  it('rejects invalid percent-encoding instead of throwing', () => {
    expect(safeDecodePath('/%')).toBeNull();
    expect(safeDecodePath('/%zz')).toBeNull();
    expect(safeDecodePath('/%E0%A4')).toBeNull();
  });

  it('rejects control characters, including after decoding', () => {
    expect(safeDecodePath('/a%00b')).toBeNull();
    expect(safeDecodePath('/a%0Ab')).toBeNull();
    expect(safeDecodePath('/a%7Fb')).toBeNull();
  });

  it('rejects an over-long path', () => {
    expect(safeDecodePath('/' + 'a'.repeat(300))).toBeNull();
    expect(safeDecodePath('/' + 'a'.repeat(100))).not.toBeNull();
  });
});

describe('edgeRedirect', () => {
  it('sends /index.html to /', () => {
    expect(edgeRedirect('/index.html')).toBe('/');
  });

  it('strips a trailing slash', () => {
    expect(edgeRedirect('/profile/bapu/')).toBe('/profile/bapu');
  });

  it('leaves the root alone', () => {
    // `/` must not redirect to `` or the site would loop.
    expect(edgeRedirect('/')).toBeNull();
  });

  it('leaves an already-canonical path alone', () => {
    expect(edgeRedirect('/profile/bapu')).toBeNull();
  });
});
