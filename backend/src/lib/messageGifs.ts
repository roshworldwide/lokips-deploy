/**
 * GIPHY for message GIFs: the chat's GIF picker (`/gifs/*`) and the check on a
 * `gif` message. The key stays here — the apps call `/gifs/*`, never GIPHY, so
 * it never ships in an APK or IPA and can be rotated without a release. With
 * GIPHY_API_KEY unset, GIFs are simply off: `/gifs/*` answers 503 and a `gif`
 * message is refused.
 *
 * Not `lib/giphy.ts`: that one serves the Drops sticker tray (`/drops/gifs`) from
 * GIPHY's *sticker* endpoints and answers `{ enabled: false }` rather than 503.
 * They share the key, the rating ceiling (GIPHY_RATING) and GIPHY's offset limit,
 * and nothing else — a message GIF is a full-colour GIF, stored by URL.
 */
import { env } from '../env.js';
import { AppError } from './errors.js';
import { GIPHY_MAX_OFFSET } from './giphy.js';

export const giphyEnabled = () => !!env.GIPHY_API_KEY;

export interface Gif {
  id: string;
  title: string;
  /** What a message stores and plays: GIPHY's `downsized` (≤ 2 MB). */
  url: string;
  width: number;
  height: number;
  /** The picker's grid tile: `fixed_width_downsampled` (200 px wide, fewer frames). */
  previewUrl: string;
  previewWidth: number;
  previewHeight: number;
}

export interface GifPage {
  items: Gif[];
  nextOffset: number | null;
}

const PAGE = 24;

type Rendition = { url?: string; width?: string; height?: string };
type GiphyGif = { id?: string; title?: string; images?: Record<string, Rendition | undefined> };

function slim(g: GiphyGif): Gif | null {
  const full = g.images?.downsized ?? g.images?.fixed_width ?? g.images?.original;
  const preview = g.images?.fixed_width_downsampled ?? g.images?.fixed_width ?? full;
  if (!g.id || !full?.url || !preview?.url || !isGiphyMediaUrl(full.url)) return null;
  return {
    id: g.id,
    title: g.title ?? '',
    url: full.url,
    width: Number(full.width) || 0,
    height: Number(full.height) || 0,
    previewUrl: preview.url,
    previewWidth: Number(preview.width) || 0,
    previewHeight: Number(preview.height) || 0,
  };
}

/** Only GIPHY's own media CDN may be sent as a GIF — never an arbitrary URL. */
export function isGiphyMediaUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && /^(media\d?|i)\.giphy\.com$/.test(u.hostname);
  } catch {
    return false;
  }
}

// ponytail: per-process cache, so trending doesn't spend the key's hourly quota; a shared
// cache (Redis) only if several instances ever run.
const cache = new Map<string, { at: number; page: GifPage }>();
const TTL_MS = 10 * 60_000;
const CACHE_MAX = 500;

/** Trending when `q` is empty, otherwise a search. Cached for 10 minutes. */
export async function giphyPage(q: string, offset: number): Promise<GifPage> {
  if (!env.GIPHY_API_KEY) throw new AppError(503, 'GifsUnavailable', 'GIFs are not available.');
  const at = Math.min(Math.max(0, offset), GIPHY_MAX_OFFSET);
  const key = `${q.toLowerCase()}|${at}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.page;

  const params = new URLSearchParams({ api_key: env.GIPHY_API_KEY, limit: String(PAGE), offset: String(at), rating: env.GIPHY_RATING });
  if (q) {
    params.set('q', q);
    params.set('lang', 'en');
  }
  let body: { data?: GiphyGif[]; pagination?: { total_count?: number; count?: number; offset?: number } };
  try {
    const res = await fetch(`https://api.giphy.com/v1/gifs/${q ? 'search' : 'trending'}?${params}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`GIPHY ${res.status}`);
    body = (await res.json()) as typeof body;
  } catch {
    // Never log the URL: it carries the key.
    throw new AppError(502, 'GifsUnavailable', "Couldn't load GIFs. Try again.");
  }
  const items = (body.data ?? []).map(slim).filter((g): g is Gif => g !== null);
  const count = body.pagination?.count ?? body.data?.length ?? 0;
  const next = at + count;
  const total = body.pagination?.total_count ?? 0;
  const page: GifPage = { items, nextOffset: count > 0 && next < total && next <= GIPHY_MAX_OFFSET ? next : null };

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), page });
  return page;
}
