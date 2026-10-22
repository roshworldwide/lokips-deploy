import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The feed must offer crawlable links to posts and profiles.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 9.3 — "Google only follows
 * `<a href>`". Before this was fixed, `PostCard`'s author avatar and name were
 * `<button onClick={navigate}>` and the handle and timestamp were bare
 * `<span>`s, so a crawler rendering the app found **no path at all** from the
 * feed to any post or profile. The sitemap was the only way in.
 *
 * This is a source-level assertion rather than a render test on purpose:
 * `PostCard` needs six context providers to mount, and the thing worth guarding
 * is a one-line edit (`<Link to>` back to `onClick={() => navigate(...)}`) that
 * looks identical in the browser and is invisible in review. A render test
 * would be better; this is the version that actually exists and runs fast.
 */

const source = readFileSync(join(__dirname, 'Cards.tsx'), 'utf8');

/**
 * The text of each `<Link` in `body`, as a fixed window rather than a parsed
 * tag.
 *
 * Matching an opening tag with a regex that stops at the first `>` does not
 * work here: the `onClick={(e) => ...}` handler contains `>`, so a lazy match
 * truncates the tag before `className` and the assertions below pass or fail
 * for the wrong reason. A fixed window is crude but it cannot misparse.
 */
function linkWindows(body: string, chars = 400): string[] {
  return body.split('<Link').slice(1).map((chunk) => chunk.slice(0, chars));
}

/** The `PostCard` function body, so assertions don't match other cards. */
function postCardSource(): string {
  const start = source.indexOf('export function PostCard(');
  expect(start, 'PostCard not found — was it renamed?').toBeGreaterThan(-1);
  const next = source.indexOf('\nexport function ', start + 1);
  return source.slice(start, next === -1 ? undefined : next);
}

describe('PostCard is crawlable', () => {
  const body = postCardSource();

  it('links the timestamp to the post permalink', () => {
    // Section 9.3 names this one explicitly: the timestamp is the post's link.
    expect(body).toMatch(/<Link\s+to=\{`\/post\/\$\{post\.id\}`\}/);
  });

  it('wraps the timestamp in <time> with a machine-readable date', () => {
    expect(body).toMatch(/<time\s+dateTime=/);
  });

  it('links the author to their profile', () => {
    const profileLinks = body.match(/<Link\s+to=\{`\/profile\//g) ?? [];
    // Avatar, display name and @handle.
    expect(profileLinks.length).toBeGreaterThanOrEqual(3);
  });

  it('does not navigate to a post or profile from an onClick', () => {
    // The regression: an onClick navigate renders no href, so a crawler sees
    // a dead end where a link should be.
    expect(body).not.toMatch(/navigate\(`\/profile\//);
    expect(body).not.toMatch(/navigate\(`\/post\//);
  });

  it('defuses the 44px touch-target rule on every inline link', () => {
    // index.css gives every `a` min-height AND min-width 44px ("Better touch
    // targets"), which turns an inline timestamp link into a 44px box and
    // breaks the single-line header. `.lk-reset` is the documented opt-out
    // (context/web.md "Gotchas"). Every Link in this card must carry it, or
    // the fix trades crawlability for a broken layout.
    const links = linkWindows(body);
    expect(links.length).toBeGreaterThan(0);
    for (const tag of links) {
      expect(tag, `a <Link> in PostCard is missing lk-reset:\n${tag}`).toContain('lk-reset');
    }
  });

  it('has a CSS rule that makes lk-reset work ON the element, not just on an ancestor', () => {
    /**
     * The links above carry `lk-reset` directly. The original rule was
     * descendant-only — `:is(.op-root, .lk-reset) :is(button, a, ...)` — and an
     * element is not its own descendant, so every one of them still had
     * `min-height: 44px` and rendered as a 44px block. The class was present,
     * the test above passed, and the opt-out did nothing.
     *
     * Only running the app surfaced it. This asserts the self-matching
     * selector exists, which is the part a source test can actually check;
     * without it the assertions above are satisfied by markup that has no
     * effect.
     */
    const css = readFileSync(join(__dirname, '..', 'index.css'), 'utf8');
    expect(
      css,
      'index.css lost the self-matching lk-reset selector — links carrying the class will silently go back to 44px',
    ).toMatch(/:is\(button,\s*a,\s*\[role='button'\]\)\.lk-reset/);
  });

  it('stops propagation so the card click does not double-fire', () => {
    // The whole card is clickable. Without this the Link navigates and the
    // card's handler also opens the post detail.
    const links = linkWindows(body);
    for (const tag of links) {
      expect(tag, `a <Link> in PostCard is missing stopPropagation:\n${tag}`).toContain(
        'stopPropagation',
      );
    }
  });

  it('lowercases the handle in profile links', () => {
    // Handles are stored lowercase, so that is the canonical casing; a mixed
    // -case href would 301 on every click (spec 3.4).
    for (const m of body.match(/<Link\s+to=\{`\/profile\/[^`]*`\}/g) ?? []) {
      expect(m, m).toContain('toLowerCase()');
    }
  });
});
