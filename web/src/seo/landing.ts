import { matchAppOnlyRoute, matchPublicRoute } from '@/routes';

/**
 * The `web_landing` event: how someone arrived, once per web session.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 12. This is the only way to
 * answer "is the SEO work doing anything" — Search Console shows impressions,
 * but only this shows which page types actually receive search traffic.
 *
 * ## The referrer rule is a privacy rule, not a convenience
 *
 * **Never send the full referrer URL or its query string.** A Google referrer
 * can carry the search terms, and search terms are personal — someone looking
 * up a medical condition before landing on a post must not have that query
 * stored against their session. Only a coarse CATEGORY leaves this module, and
 * `referrerType` is written so it can only ever return one of a fixed set.
 */

/** Page types, matching the spec's `page_type` enumeration. */
export type PageType =
  | 'home'
  | 'profile'
  | 'post'
  | 'clip'
  | 'hashtag'
  | 'trending'
  | 'opinions'
  | 'tool'
  | 'category'
  | 'other';

export type ReferrerType =
  | 'google'
  | 'bing'
  | 'other_search'
  | 'whatsapp'
  | 'x'
  | 'instagram'
  | 'other_social'
  | 'direct'
  | 'other';

/**
 * Classify a path using the same route list the renderer uses, so the event's
 * `page_type` cannot drift from what was actually served.
 */
export function pageTypeOf(pathname: string): PageType {
  const hit = matchPublicRoute(pathname);
  if (hit) {
    switch (hit.route.kind) {
      case 'home':
      case 'social':
        return 'home';
      case 'profile':
        return 'profile';
      case 'post':
        return 'post';
      case 'videos':
        return 'clip';
      case 'hashtag':
        return 'hashtag';
      case 'trending':
        return 'trending';
      case 'opinionsHome':
      case 'opinionsTopic':
        return 'opinions';
      case 'tool':
        return 'tool';
      case 'networkHome':
        return 'category';
      default:
        return 'other';
    }
  }
  // A known-but-not-indexable route is still a landing; it is just 'other'.
  return matchAppOnlyRoute(pathname) ? 'other' : 'other';
}

/**
 * Coarse source category for a referrer.
 *
 * Takes the raw referrer but returns only a category — the raw value never
 * leaves this function. Parsing is wrapped because `document.referrer` can be
 * an opaque or malformed string.
 */
export function referrerType(referrer: string | null | undefined): ReferrerType {
  if (!referrer) return 'direct';
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return 'other';
  }
  // Same-origin navigation is not a landing source.
  if (typeof window !== 'undefined' && host === window.location.hostname) return 'direct';

  const is = (...needles: string[]) => needles.some((n) => host === n || host.endsWith(`.${n}`));

  /**
   * Google's many ccTLDs — google.com, google.co.in, google.de.
   *
   * The suffix is bounded to one or two short labels on purpose. An earlier
   * `google\.[a-z.]+$` also matched `google.com.evil.example`, because
   * `[a-z.]+` happily swallows the remaining labels — so anyone could have had
   * their traffic counted as organic Google search just by choosing a hostname.
   * Only misattributed analytics, but it is the same mistake that matters when
   * a host check guards something real.
   */
  if (/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host)) return 'google';
  if (is('bing.com')) return 'bing';
  if (is('duckduckgo.com', 'search.yahoo.com', 'yandex.com', 'ecosia.org', 'brave.com')) {
    return 'other_search';
  }
  if (is('whatsapp.com')) return 'whatsapp';
  if (is('x.com', 'twitter.com', 't.co')) return 'x';
  if (is('instagram.com')) return 'instagram';
  if (is('facebook.com', 'linkedin.com', 'lnkd.in', 'reddit.com', 'youtube.com', 't.me', 'telegram.org')) {
    return 'other_social';
  }
  return 'other';
}

/** The event payload. Deliberately three coarse fields and nothing else. */
export type WebLanding = {
  page_type: PageType;
  referrer_type: ReferrerType;
  is_logged_in: boolean;
};

/** Session-scoped so a reload or an in-app navigation does not re-fire. */
const SESSION_KEY = 'lokips_web_landing_sent';

/**
 * Build the event for this page load, or null if it has already been sent this
 * session.
 *
 * Returns the payload rather than sending it, so the caller owns the transport
 * and this module stays testable and dependency-free.
 */
export function buildWebLanding(isLoggedIn: boolean): WebLanding | null {
  if (typeof window === 'undefined') return null;
  try {
    if (sessionStorage.getItem(SESSION_KEY)) return null;
    sessionStorage.setItem(SESSION_KEY, '1');
  } catch {
    // Private mode: send it. One duplicate beats never measuring at all.
  }
  return {
    page_type: pageTypeOf(window.location.pathname),
    referrer_type: referrerType(document.referrer),
    is_logged_in: isLoggedIn,
  };
}

/**
 * Build and send the event, once per session.
 *
 * Fire-and-forget: it swallows every failure, because a missed analytics event
 * must never surface to someone reading the feed. `POST /analytics/events` runs
 * on `optionalUser`, so it accepts the event from a signed-out visitor — which
 * is the interesting case here, since search traffic arrives logged out.
 */
export async function trackWebLanding(isLoggedIn: boolean): Promise<void> {
  const payload = buildWebLanding(isLoggedIn);
  if (!payload) return;
  try {
    const { apiPost } = await import('@/lib/apiClient');
    await apiPost('/analytics/events', {
      events: [{ event: 'web_landing', properties: { ...payload, platform: 'web' } }],
    });
  } catch {
    // Deliberately silent.
  }
}

/** Reset between tests. */
export function __resetWebLanding(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* nothing to do */
  }
}
