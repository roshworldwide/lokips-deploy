import { describe, it, expect } from 'vitest';
import {
  canonicalHandleCase,
  escapeHtml,
  graphemes,
  linkify,
  safeHttpUrl,
  safeJson,
  stripControl,
  truncate,
} from './escape';

describe('escapeHtml', () => {
  it('escapes the five characters that can break HTML', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });

  it('neutralises a script-tag injection in a bio', () => {
    expect(escapeHtml('</script><script>alert(1)</script>')).not.toContain('<script');
  });

  it('does not double-escape the ampersands it introduces', () => {
    expect(escapeHtml('a & b')).toBe('a &amp; b');
  });

  it('leaves non-ASCII alone', () => {
    expect(escapeHtml('नमस्ते 👨‍👩‍👧')).toBe('नमस्ते 👨‍👩‍👧');
  });
});

describe('safeJson', () => {
  it('escapes a closing script tag so it cannot end the element', () => {
    const out = safeJson({ bio: '</script><img onerror=alert(1)>' });
    expect(out).not.toContain('</script>');
    expect(out).not.toContain('<');
    expect(out).toContain('\\u003c');
  });

  it('escapes U+2028 and U+2029, which are newlines in JS source', () => {
    const out = safeJson({ t: 'a\u2028b\u2029c' });
    expect(out).toContain('\\u2028');
    expect(out).toContain('\\u2029');
    // The raw characters must not survive, or the <script> is a syntax error.
    expect(out).not.toMatch(/[\u2028\u2029]/);
  });

  it('still parses back to the original data', () => {
    const data = { a: '</script>', b: 'x\u2028y', c: ['&', '<', '>'] };
    expect(JSON.parse(safeJson(data))).toEqual(data);
  });
});

describe('stripControl', () => {
  it('removes control characters but keeps tab, newline and return', () => {
    expect(stripControl('a\u0000b\u0007c\td\ne\rf')).toBe('abc\td\ne\rf');
  });
});

describe('safeHttpUrl', () => {
  it('accepts http and https', () => {
    expect(safeHttpUrl('https://lokips.com/x')).toBe('https://lokips.com/x');
    expect(safeHttpUrl('http://lokips.com/x')).toBe('http://lokips.com/x');
  });

  it('rejects every scheme that can run code', () => {
    for (const bad of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox',
      'file:///etc/passwd',
      'not a url',
      '',
    ]) {
      expect(safeHttpUrl(bad), bad).toBeNull();
    }
  });
});

describe('graphemes', () => {
  it('keeps a surrogate pair together', () => {
    expect(graphemes('a😀b')).toEqual(['a', '😀', 'b']);
  });

  it('keeps a ZWJ emoji sequence as one unit', () => {
    // Only true with Intl.Segmenter; Array.from would give 5 code points.
    expect(graphemes('👨‍👩‍👧').length).toBe(1);
  });
});

describe('truncate', () => {
  it('leaves short text untouched', () => {
    expect(truncate('hello', 20)).toBe('hello');
  });

  it('collapses runs of whitespace', () => {
    expect(truncate('a   b\n\nc', 20)).toBe('a b c');
  });

  it('never exceeds the limit, counting graphemes', () => {
    const out = truncate('😀'.repeat(50), 10);
    expect(graphemes(out).length).toBeLessThanOrEqual(10);
  });

  it('cuts on a word boundary when one is near the end', () => {
    expect(truncate('the quick brown fox jumps', 20)).toBe('the quick brown…');
  });

  it('hard-cuts when there is no nearby space', () => {
    const out = truncate('x'.repeat(40), 10);
    expect(out).toBe('x'.repeat(9) + '…');
  });

  it('does not split an emoji across the cut', () => {
    const out = truncate('👨‍👩‍👧'.repeat(10), 5);
    // A split would leave a lone surrogate, which breaks the meta tag.
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe('canonicalHandleCase', () => {
  it('lowercases, because handles are stored lowercase', () => {
    expect(canonicalHandleCase('Bapu')).toBe('bapu');
  });
});

describe('linkify', () => {
  it('escapes plain text with no tokens', () => {
    expect(linkify('a < b & c')).toBe('a &lt; b &amp; c');
  });

  it('links a URL with nofollow ugc noopener', () => {
    const out = linkify('see https://example.com/a');
    expect(out).toContain('href="https://example.com/a"');
    expect(out).toContain('rel="nofollow ugc noopener"');
    expect(out).toContain('target="_blank"');
  });

  it('leaves trailing punctuation outside the link', () => {
    const out = linkify('go to https://example.com/a.');
    expect(out).toContain('>https://example.com/a</a>.');
  });

  it('keeps a URL fragment in the link instead of reading it as a hashtag', () => {
    const out = linkify('https://x.com/p#section');
    expect(out).toContain('href="https://x.com/p#section"');
    expect(out).not.toContain('/hashtag/');
  });

  it('links a mention to the lowercased handle', () => {
    expect(linkify('hi @Bapu')).toContain('<a href="/profile/bapu">@Bapu</a>');
  });

  it('does not treat an email address as a mention', () => {
    expect(linkify('mail name@example.com')).not.toContain('/profile/');
  });

  it('does not treat a URL path segment as a mention', () => {
    expect(linkify('medium.com/@someone')).not.toContain('/profile/');
  });

  it('ignores a handle that is too short to exist', () => {
    // The real rule is 3-20 characters.
    expect(linkify('@ab')).not.toContain('/profile/');
  });

  it('links a hashtag, lowercased and NFC-normalised', () => {
    expect(linkify('#Cricket')).toContain('<a href="/hashtag/cricket">#Cricket</a>');
  });

  it('links a Devanagari hashtag', () => {
    const out = linkify('#भारत');
    expect(out).toContain(`/hashtag/${encodeURIComponent('भारत')}`);
  });

  it('does not read an HTML entity as a hashtag', () => {
    expect(linkify('&#39;')).not.toContain('/hashtag/');
  });

  it('escapes injected markup around a link', () => {
    const out = linkify('<img src=x onerror=alert(1)> @bapu');
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;img');
    expect(out).toContain('/profile/bapu');
  });

  it('cannot be used to break out of the href attribute', () => {
    const out = linkify('https://example.com/"onmouseover="alert(1)');
    // The quote terminates the URL match, so it can never land inside href.
    const hrefs = [...out.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!);
    for (const h of hrefs) expect(h).not.toContain('onmouseover');
  });

  it('handles several tokens in one string', () => {
    const out = linkify('@bapu posted #cricket at https://example.com');
    expect(out).toContain('/profile/bapu');
    expect(out).toContain('/hashtag/cricket');
    // `new URL().href` normalises a bare origin by adding the root path, which
    // is why the href is `.com/` while the visible text stays as typed.
    expect(out).toContain('href="https://example.com/"');
    expect(out).toContain('>https://example.com</a>');
  });
});
