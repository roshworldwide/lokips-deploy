/**
 * Escaping, truncation and linkification for server-rendered SEO HTML.
 *
 * Spec: `Lokips_SEO_Implementation.md` sections 7.2–7.4.
 *
 * Imported by BOTH the page renderer and the app, so the server HTML and what
 * React renders afterwards can never disagree. Everything here is pure and
 * DOM-free — the renderer runs in a Netlify Function (Node 20), not a browser.
 *
 * All post text, bios, display names and tool descriptions are user-supplied
 * and therefore hostile. They will contain `"`, `<`, `</script>`, astral
 * emoji, RTL overrides and U+2028. Nothing from a user may reach the HTML
 * except through `escapeHtml` (text and attribute values) or `safeJson`
 * (`<script>` bodies).
 */

/**
 * Escape a string for use as an HTML text node or a quoted attribute value.
 *
 * `'` is escaped as well as `"`, so the result is safe in single-quoted
 * attributes too. Each character matches the class exactly once, so there is
 * no double-escaping of the `&` introduced by another replacement.
 */
export function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

/**
 * Serialise data for a `<script type="application/ld+json">` body or the
 * section 5.8 preload element.
 *
 * `JSON.stringify` on its own is not enough inside `<script>`: a `</script>`
 * in a user's bio would close the element and the rest would parse as HTML.
 * Escaping `<`, `>` and `&` as `\uXXXX` keeps the JSON valid while making that
 * impossible.
 *
 * U+2028 and U+2029 are legal in JSON strings but are line terminators in
 * JavaScript source, so leaving one raw is a syntax error in the script. They
 * are written here as `\u2028` escape sequences on purpose — a raw U+2028
 * inside a regex literal is itself a syntax error (section 7.2).
 *
 * Never build this JSON by concatenating strings.
 */
export function safeJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Drop C0/C1 control characters, keeping tab, newline and carriage return
 * (U+0009, U+000A, U+000D) so deliberate line breaks in a post survive to be
 * collapsed by `truncate`.
 */
export function stripControl(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Validate a user-supplied URL for an `href`.
 *
 * Returns the normalised absolute URL, or null for anything that is not plain
 * http(s) — which is what keeps `javascript:`, `data:` and `vbscript:` out of
 * the page. Returning the parsed `href` rather than the input also normalises
 * the host, so look-alike encodings cannot slip through.
 */
export function safeHttpUrl(s: string): string | null {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Grapheme segmenter, or null where `Intl.Segmenter` is unavailable.
 *
 * Built once. Constructing a Segmenter per call is measurably slow and the
 * renderer truncates several fields on every request.
 */
const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * Split into user-perceived characters.
 *
 * Counting with `.length` would cut a title mid-surrogate and emit a lone
 * surrogate — invalid UTF-8 that corrupts the whole meta tag. Code points are
 * not enough either: a family emoji or a Devanagari cluster is several code
 * points that must not be separated. `Array.from` is the fallback (code
 * points), which is at least surrogate-safe.
 */
export function graphemes(s: string): string[] {
  return segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s);
}

/**
 * Collapse whitespace and cut to at most `max` graphemes, preferring a word
 * boundary, with an ellipsis.
 *
 * `max - 1` leaves room for the ellipsis so the result is never longer than
 * `max`. The word-boundary backtrack only applies within the last 20
 * characters — beyond that it would discard too much of the text, so a string
 * with no spaces (a long Devanagari compound, say) keeps its hard cut.
 */
export function truncate(text: string, max: number): string {
  const clean = stripControl(text).replace(/\s+/g, ' ').trim();
  const g = graphemes(clean);
  if (g.length <= max) return clean;
  let cut = g.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  if (space > 0 && space > cut.length - 20) cut = cut.slice(0, space);
  return cut.trimEnd() + '…';
}

/**
 * Handles are stored lowercase: `usernameRegex` in
 * `backend/src/routes/auth.routes.ts` is `/^[a-z][a-z0-9_]{2,19}$/` and the
 * signup schema calls `.toLowerCase()` before validating. So the canonical
 * casing is lowercase and a mention typed `@Bapu` must link to
 * `/profile/bapu` (section 3.4).
 */
export function canonicalHandleCase(handle: string): string {
  return handle.toLowerCase();
}

/**
 * Matches a URL, an `@mention`, or a `#hashtag`, in that order of preference.
 *
 * The URL branch comes first so `https://x.com/#a` stays one link instead of
 * ending in a hashtag. The lookbehinds are what stop `medium.com/@user` and
 * `name@email.com` being read as mentions, and `&#39;` being read as a hashtag.
 *
 * The mention body is `[A-Za-z0-9_]{3,20}` — the app's own handle rule (with
 * uppercase allowed so `@Bapu` is recognised, then lowercased for the href).
 * Deliberately NOT the spec sketch's `[A-Za-z0-9_.]{1,30}`, which would match
 * dots and 1–2 character handles that this app cannot create.
 */
const TOKEN =
  /(https?:\/\/[^\s<>"']+)|(?<![\p{L}\p{N}_/@.])@([A-Za-z0-9_]{3,20})|(?<![\p{L}\p{N}_/&#])#([\p{L}\p{M}\p{N}_]{1,100})/gu;

/**
 * Turn URLs, mentions and hashtags in raw user text into links, in one pass.
 *
 * One pass matters. Escaping first and then matching would mean matching
 * against `&amp;`; linking first and then escaping would destroy the markup
 * just added. Here each literal run and each link's visible text is escaped
 * separately, so links can never nest and user text can never break out of an
 * attribute.
 *
 * Trailing punctuation is pulled back out of URLs, so "see https://x.com/a."
 * links the URL and leaves the full stop as text.
 *
 * External links carry `rel="nofollow ugc noopener"`: `nofollow ugc` because
 * user-posted links must not pass ranking signals (which is also what stops
 * the site becoming a spam target), and `noopener` because `target="_blank"`
 * without it hands the opened page a reference back to ours.
 */
export function linkify(raw: string): string {
  const text = stripControl(raw);
  let out = '';
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index!;
    out += escapeHtml(text.slice(last, i));
    if (m[1]) {
      const trailing = m[1].match(/[).,!?:;]+$/)?.[0] ?? '';
      const shown = m[1].slice(0, m[1].length - trailing.length);
      const href = safeHttpUrl(shown);
      out += href
        ? `<a href="${escapeHtml(href)}" rel="nofollow ugc noopener" target="_blank">${escapeHtml(shown)}</a>${escapeHtml(trailing)}`
        : escapeHtml(m[1]);
    } else if (m[2]) {
      out += `<a href="/profile/${encodeURIComponent(canonicalHandleCase(m[2]))}">@${escapeHtml(m[2])}</a>`;
    } else {
      const tag = m[3]!;
      out += `<a href="/hashtag/${encodeURIComponent(tag.normalize('NFC').toLowerCase())}">#${escapeHtml(tag)}</a>`;
    }
    last = i + m[0].length;
  }
  return out + escapeHtml(text.slice(last));
}
