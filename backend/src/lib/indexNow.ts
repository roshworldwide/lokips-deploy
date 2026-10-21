import { env } from '../env.js';

/**
 * IndexNow pings, for Bing and the engines that share its index.
 *
 * Spec: `Lokips_SEO_Implementation.md` section 10.7 (P2).
 *
 * **Google does not use IndexNow** — sitemaps cover Google entirely. This is
 * worth having anyway because Bing powers DuckDuckGo and Yahoo, and it turns
 * "a new post appears in days" into "minutes" on those.
 *
 * ## How it is wired
 *
 * Nothing calls this on a schedule. It is called when a URL's indexability
 * CHANGES — a post published, edited or deleted; a profile's `search_visible`
 * flipped — because that is the only time IndexNow has anything to say. Pinging
 * unchanged URLs is what gets a host rate-limited.
 *
 * ## Configuration
 *
 *   INDEXNOW_KEY  the key, which must ALSO be served at
 *                 https://lokips.com/<key>.txt containing exactly the key.
 *
 * Unset means disabled, silently: this is a nice-to-have and must never be
 * able to fail a write path that a user is waiting on.
 */

const ENDPOINT = 'https://api.indexnow.org/indexnow';
const HOST = 'lokips.com';

/** IndexNow accepts at most 10,000 URLs per request. */
const MAX_BATCH = 10_000;

/**
 * Tell IndexNow that these paths changed.
 *
 * Fire-and-forget by design: it never throws and never rejects, so a caller
 * can `void notifyIndexNow([...])` inside a request handler without risking
 * the user's write. A failed ping costs nothing — the sitemap still carries
 * the URL.
 *
 * Paths, not URLs: the caller should not have to know the origin, and building
 * the absolute URL here is what guarantees we never ping a staging host.
 */
export async function notifyIndexNow(paths: string[]): Promise<void> {
  const key = env.INDEXNOW_KEY;
  if (!key || paths.length === 0) return;

  // Only ever our own origin, and only paths. A caller that passed a full URL
  // or a protocol-relative path would otherwise have us vouch for someone
  // else's host.
  const urlList = [...new Set(paths)]
    .filter((p) => p.startsWith('/') && !p.startsWith('//'))
    .slice(0, MAX_BATCH)
    .map((p) => new URL(p, `https://${HOST}`).href);
  if (urlList.length === 0) return;

  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: HOST,
        key,
        keyLocation: `https://${HOST}/${key}.txt`,
        urlList,
      }),
      // A slow ping must not hold a request open.
      signal: AbortSignal.timeout(5_000),
    });
    // 200 and 202 are both success; 422 means the key file could not be read,
    // which is worth a log because it means every ping is being discarded.
    if (res.status === 422) {
      console.warn(
        `indexnow_key_rejected: https://${HOST}/${key}.txt must serve exactly the key`,
      );
    }
  } catch {
    // Deliberately silent. See the doc comment: this is never load-bearing.
  }
}
