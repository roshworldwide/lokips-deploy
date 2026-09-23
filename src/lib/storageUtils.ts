// Image compression utilities and minimal localStorage helpers for tool publishing.

import { API_BASE_URL } from './apiClient';

// ─── Legacy direct-S3 media URLs ──────────────────────────────────────────────

/**
 * Media uploaded during the S3 window (Sep 2026) was stored as a direct
 * `https://<bucket>.s3.<region>.amazonaws.com/<key>` URL. Anonymous reads of
 * that bucket are 403 — there is no public-read bucket policy — so those URLs
 * render as a broken image or "video not available". The API serves the same
 * objects at `/media/<key>` (a redirect to a presigned GET), and rewrites the
 * URL in every response it sends.
 *
 * What the server can't reach is what the browser already cached: posts and
 * users saved under `lokips_*` in localStorage still carry the dead direct
 * link, and Videos deliberately prefers that cached copy. Rewrite them once on
 * boot so every consumer (feed, reels, profile, avatars) sees the live URL.
 *
 * Only keys the media proxy serves are rewritten — bare `<id>` and `media/<id>`
 * — matching the server-side rule, so a `web-network-uploads/` analysis URL is
 * left exactly as uploaded.
 */
// The trailing lookahead is load-bearing: without it `web-network-uploads/x.mp4`
// matches as far as the folder name and gets half-rewritten. The key has to end
// at a non-key character (quote, escape, whitespace, end) — same rule as the server.
const LEGACY_S3_URL =
  /https?:\/\/[A-Za-z0-9.-]+\.s3[.-][A-Za-z0-9-]*\.?amazonaws\.com\/((?:media\/)?[A-Za-z0-9_-][A-Za-z0-9._-]*)(?![A-Za-z0-9._/-])/g;

/** Swap every legacy direct-S3 URL in `text` for its media-proxy equivalent. */
export function rewriteLegacyMediaUrls(text: string, apiBase: string = API_BASE_URL): string {
  return text.replace(LEGACY_S3_URL, `${apiBase.replace(/\/+$/, '')}/media/$1`);
}

/**
 * One-time sweep of the cached `lokips_*` entries. Idempotent and cheap: the
 * substring guard skips every key that has no S3 URL in it, which after the
 * first pass is all of them.
 */
export function migrateLegacyMediaUrls(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('lokips_')) continue;
      const raw = localStorage.getItem(key);
      if (!raw || !raw.includes('amazonaws.com/')) continue;
      const next = rewriteLegacyMediaUrls(raw);
      if (next !== raw) localStorage.setItem(key, next);
    }
  } catch {
    /* private mode / quota — the API copy is already correct, this is cache repair */
  }
}

// ─── Image Compression ────────────────────────────────────────────────────────

/**
 * Compress a base64 image to a small thumbnail.
 * Resizes to max 400px wide (banner) or 120px (avatar), JPEG 70% quality.
 * Reduces a 1–2 MB base64 image down to ~10–40 KB.
 */
export function compressBase64Image(
  base64: string,
  maxWidth = 400,
  maxHeight = 200,
  quality = 0.7
): Promise<string> {
  return new Promise((resolve) => {
    // If not a data URL or already tiny, return as-is
    if (!base64 || !base64.startsWith('data:image')) {
      resolve(base64);
      return;
    }
    // If already small enough (< 60KB), skip compression
    if (base64.length < 80000) {
      resolve(base64);
      return;
    }

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let { width, height } = img;

      // Maintain aspect ratio
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      if (height > maxHeight) {
        width = Math.round((width * maxHeight) / height);
        height = maxHeight;
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(base64); return; }
      ctx.drawImage(img, 0, 0, width, height);

      const compressed = canvas.toDataURL('image/jpeg', quality);
      resolve(compressed);
    };
    img.onerror = () => resolve(base64); // fallback: keep original
    img.src = base64;
  });
}

/**
 * Compress an avatar image (small, square-ish).
 */
export function compressAvatarImage(base64: string): Promise<string> {
  return compressBase64Image(base64, 120, 120, 0.75);
}

/**
 * Compress a banner/hero image.
 */
export function compressBannerImage(base64: string): Promise<string> {
  return compressBase64Image(base64, 400, 200, 0.70);
}

export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e: any) {
    if (e.name === 'QuotaExceededError' || e.message?.includes('quota')) {
      console.warn('⚠️ localStorage quota exceeded — running cleanup...');
      runStorageCleanup();

      // Retry once after cleanup
      try {
        localStorage.setItem(key, value);
        return true;
      } catch (e2) {
        console.error('❌ Still exceeded after cleanup:', key);
        // Dispatch a custom event so any component can show an error
        window.dispatchEvent(new CustomEvent('lokips-storage-full', {
          detail: { key }
        }));
        return false;
      }
    }
    console.error('❌ localStorage error:', e);
    return false;
  }
}

export function runStorageCleanup() {
  try {
    // 1. Strip large base64 images from posts (videos + image media > 100KB)
    cleanLargeMediaFromPosts();

    // 2. LEGACY quota-cleanup helper: strip large base64 images from any tool
    //    rows still left in localStorage from before the backend migration.
    //    These keys are no longer a source of truth (tools live in the backend);
    //    this only frees quota for leftover rows.
    cleanLargeImagesFromTools('lokips_user_tools');
    cleanLargeImagesFromTools('lokips_offline_tools');
    cleanLargeImagesFromTools('lokips_tools');

    // 3. Trim impression log to last 200 entries
    trimArray('lokips_impression_log', 200);

    // 4. Trim profile views to last 100
    trimArray('lokips_profile_views', 100);

    // 5. Trim notifications to last 50 per user
    const cu = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    if (cu?.id) {
      trimArray(`lokips_notifications_${cu.id}`, 50);
    }

    console.log('✅ Storage cleanup complete');
  } catch (err) {
    console.warn('⚠️ Cleanup error:', err);
  }
}

function cleanLargeMediaFromPosts() {
  try {
    const posts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    let changed = false;
    const cleaned = posts.map((p: any) => {
      // Strip large base64 video data
      if (p.videos && Array.isArray(p.videos)) {
        const newVids = p.videos.filter((v: string) => !isLargeBase64(v));
        if (newVids.length !== p.videos.length) { changed = true; return { ...p, videos: newVids }; }
      }
      if (p.media && typeof p.media === 'string' && isLargeBase64(p.media)) {
        changed = true;
        return { ...p, media: null };
      }
      if (Array.isArray(p.media)) {
        const newMedia = p.media.filter((m: string) => !isLargeBase64(m));
        if (newMedia.length !== p.media.length) { changed = true; return { ...p, media: newMedia }; }
      }
      // Strip large base64 image attachments
      if (p.images && Array.isArray(p.images)) {
        const newImgs = p.images.filter((img: string) => !isLargeBase64(img));
        if (newImgs.length !== p.images.length) { changed = true; return { ...p, images: newImgs }; }
      }
      return p;
    });
    if (changed) {
      localStorage.setItem('lokips_all_posts', JSON.stringify(cleaned));
      console.log('🧹 Stripped large media from posts');
    }
  } catch (err) { console.warn('⚠️ cleanLargeMediaFromPosts error:', err); }
}

function cleanLargeImagesFromTools(key: string) {
  try {
    const tools = JSON.parse(localStorage.getItem(key) || '[]');
    let changed = false;
    const cleaned = tools.map((t: any) => {
      const updates: any = {};
      if (isLargeBase64(t.banner)) { updates.banner = ''; changed = true; }
      if (isLargeBase64(t.bannerUrl)) { updates.bannerUrl = ''; changed = true; }
      if (isLargeBase64(t.imageUrl)) { updates.imageUrl = ''; changed = true; }
      if (isLargeBase64(t.publisherAvatar)) { updates.publisherAvatar = null; changed = true; }
      return Object.keys(updates).length ? { ...t, ...updates } : t;
    });
    if (changed) {
      localStorage.setItem(key, JSON.stringify(cleaned));
      console.log(`🧹 Stripped large images from ${key}`);
    }
  } catch (err) { console.warn(`⚠️ cleanLargeImagesFromTools(${key}) error:`, err); }
}

function trimArray(key: string, maxCount: number) {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    if (arr.length > maxCount) {
      localStorage.setItem(key, JSON.stringify(arr.slice(-maxCount)));
      console.log(`🧹 Trimmed ${key} to last ${maxCount} entries`);
    }
  } catch (err) { console.warn(`⚠️ trimArray(${key}) error:`, err); }
}

function isLargeBase64(str: any): boolean {
  return typeof str === 'string' && str.startsWith('data:') && str.length > 100000; // > ~75KB
}

