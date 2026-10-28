import { env } from '../env.js';

/**
 * GIPHY search for the Drops sticker tray. The apps ask GET /drops/gifs, which
 * asks here, so the key stays on the server and the apps only ever see GIPHY's
 * ids and its own CDN URLs.
 *
 * Stickers, not GIFs: GIPHY's sticker endpoints return transparent animations,
 * which is what a story's GIF search shows. A placed one is stored on the drop
 * by its id alone (`type: "giphy"` in drops.routes.ts `Sticker`), and every app
 * draws it from media.giphy.com/media/<id>/.
 *
 * ## Configuration
 *
 *   GIPHY_API_KEY  unset means `{ enabled: false }`: the apps show the GIFs
 *                  they bundle and no call is made.
 *   GIPHY_RATING   the rating ceiling (default pg-13).
 *
 * A beta key allows about 100 calls an hour, so answers are cached for ten
 * minutes and shared by everyone asking the same thing: trending is one call
 * per ten minutes for the whole app. A failure is never cached.
 */

const API = 'https://api.giphy.com/v1/stickers';
const PAGE = 24;
/** GIPHY's own ceiling for `offset`. */
export const GIPHY_MAX_OFFSET = 4999;
const TTL_MS = 10 * 60_000;
const MAX_ENTRIES = 500;

/** A GIPHY id as the drop's sticker schema takes it. */
export const GIPHY_ID = /^[A-Za-z0-9]{1,64}$/;

export type GiphyItem = { id: string; title: string; url: string; width: number; height: number };
export type GiphyPage = { enabled: boolean; gifs: GiphyItem[]; next: number | null };

/** GIPHY answered with an error, or not at all. */
export class GiphyUnavailable extends Error {}

const cache = new Map<string, { at: number; page: GiphyPage }>();

/** For tests. */
export function resetGiphyCache(): void {
  cache.clear();
}

/** Trending when `query` is blank, else a search; `offset` pages through it. */
export async function searchGiphy(query: string, offset: number): Promise<GiphyPage> {
  const key = env.GIPHY_API_KEY;
  if (!key) return { enabled: false, gifs: [], next: null };
  const q = query.trim().replace(/\s+/g, ' ').slice(0, 50);
  const from = Math.min(Math.max(0, Math.floor(offset)), GIPHY_MAX_OFFSET);
  const cacheKey = `${q.toLowerCase()}|${from}`;
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && now - hit.at < TTL_MS) return hit.page;

  const url = new URL(q ? `${API}/search` : `${API}/trending`);
  url.searchParams.set('api_key', key);
  if (q) url.searchParams.set('q', q);
  url.searchParams.set('limit', String(PAGE));
  url.searchParams.set('offset', String(from));
  url.searchParams.set('rating', env.GIPHY_RATING);

  let body: unknown;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6_000) });
    if (!res.ok) {
      // Never the URL: it carries the key. 429 means the hour's calls are spent.
      console.warn(`giphy_http_${res.status}`);
      throw new GiphyUnavailable(String(res.status));
    }
    body = await res.json();
  } catch (e) {
    if (e instanceof GiphyUnavailable) throw e;
    throw new GiphyUnavailable('network');
  }
  const page = toPage(body, from);
  cache.set(cacheKey, { at: now, page });
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return page;
}

type Raw = { data?: unknown; pagination?: { total_count?: unknown; count?: unknown } };
type RawItem = {
  id?: unknown;
  title?: unknown;
  images?: { fixed_width?: { url?: unknown; webp?: unknown; width?: unknown; height?: unknown } };
};

/** Only what the tray needs, and only what checks out. */
function toPage(body: unknown, from: number): GiphyPage {
  const raw = (body ?? {}) as Raw;
  const data = Array.isArray(raw.data) ? (raw.data as RawItem[]) : [];
  const gifs: GiphyItem[] = [];
  const seen = new Set<string>();
  for (const item of data) {
    const id = typeof item?.id === 'string' ? item.id : '';
    if (!GIPHY_ID.test(id) || seen.has(id)) continue;
    const r = item.images?.fixed_width;
    const url = cdnUrl(r?.webp) ?? cdnUrl(r?.url);
    const width = Number(r?.width);
    const height = Number(r?.height);
    if (!url || !(width > 0) || !(height > 0)) continue;
    seen.add(id);
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 80) : '';
    gifs.push({ id, title, url, width, height });
  }
  const total = Number(raw.pagination?.total_count);
  const count = Number(raw.pagination?.count) || data.length;
  const end = from + count;
  const next = count > 0 && Number.isFinite(total) && end < total && end <= GIPHY_MAX_OFFSET ? end : null;
  return { enabled: true, gifs, next };
}

/** GIPHY's own CDN over https, without its tracking query. */
function cdnUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    const giphy = u.hostname === 'giphy.com' || u.hostname.endsWith('.giphy.com');
    if (u.protocol !== 'https:' || !giphy) return null;
    return `https://${u.hostname}${u.pathname}`;
  } catch {
    return null;
  }
}
