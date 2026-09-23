import { ImageResponse } from '@vercel/og';
import type { OgEntity } from './api.js';
import { buildEntityCard, buildFallbackCard, OG_IMAGE_SIZE } from './card.js';

/**
 * Renders the 1200×630 PNG for an /api/og/* endpoint. `entity` is whatever
 * fetchProfile/fetchPost/fetchTool/fetchClub (lib/og/api.ts) returned — null
 * means "not found, private, or the backend didn't respond", in which case
 * this still returns 200 with a generic branded Lokips card rather than a
 * broken-image icon in the wild on someone's shared link.
 *
 * Cache-Control is deliberately generous: this image is fetched once by a
 * crawler (WhatsApp, Slack, …) and then that platform caches/serves its own
 * copy for the life of the shared link — our origin rarely gets hit again
 * for the same URL, so there's no freshness pressure worth trading away
 * cold-start latency for.
 */
const CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
};

export function ogImageResponse(entity: OgEntity | null): ImageResponse {
  try {
    const element = entity ? buildEntityCard(entity) : buildFallbackCard();
    return new ImageResponse(element as any, { ...OG_IMAGE_SIZE, headers: CACHE_HEADERS });
  } catch (err) {
    // buildEntityCard() puts a real, possibly-stale avatar/media URL into an
    // <img> — Satori (the renderer behind ImageResponse) fetches that itself
    // and throws if it 404s, times out, or isn't actually an image. Without
    // this, a broken avatar/media URL 500s the whole endpoint instead of
    // showing anything — worse than the "not found" case, which already
    // falls back cleanly. buildFallbackCard() has no external image
    // reference at all, so it can't fail the same way.
    console.error('[og] entity card render failed, falling back', err);
    return new ImageResponse(buildFallbackCard() as any, { ...OG_IMAGE_SIZE, headers: CACHE_HEADERS });
  }
}
