/**
 * Measure a file's intrinsic dimensions before upload.
 *
 * Media spec §2: "On upload store width, height, and for video also duration."
 *
 * The server probes images from their own bytes (`backend/src/lib/imageSize.ts`)
 * and does not need our answer for those. Video is the gap: reading a container
 * needs a demuxer the backend does not have, and the browser already decoded
 * enough to show a preview, so the honest number is free here and nowhere else.
 *
 * Everything resolves to `{}` rather than rejecting. The spec forbids refusing a
 * file over its shape, so a file we cannot measure must still upload — it simply
 * carries no dimensions and every client falls back to measuring on load.
 */

export interface MeasuredMedia {
  width?: number;
  height?: number;
  /** Seconds, video only. */
  duration?: number;
}

/** Give up rather than hold an upload hostage to a file that won't decode. */
const MEASURE_TIMEOUT_MS = 5000;

function measureVideo(url: string): Promise<MeasuredMedia> {
  return new Promise((resolve) => {
    const el = document.createElement('video');
    let settled = false;
    const done = (out: MeasuredMedia) => {
      if (settled) return;
      settled = true;
      el.removeAttribute('src');
      el.load();
      resolve(out);
    };
    const timer = setTimeout(() => done({}), MEASURE_TIMEOUT_MS);
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () => {
      clearTimeout(timer);
      done({
        width: el.videoWidth || undefined,
        height: el.videoHeight || undefined,
        duration: Number.isFinite(el.duration) && el.duration > 0 ? el.duration : undefined,
      });
    };
    el.onerror = () => {
      clearTimeout(timer);
      done({});
    };
    el.src = url;
  });
}

function measureImage(url: string): Promise<MeasuredMedia> {
  return new Promise((resolve) => {
    const el = new Image();
    let settled = false;
    const done = (out: MeasuredMedia) => {
      if (settled) return;
      settled = true;
      resolve(out);
    };
    const timer = setTimeout(() => done({}), MEASURE_TIMEOUT_MS);
    el.onload = () => {
      clearTimeout(timer);
      done({ width: el.naturalWidth || undefined, height: el.naturalHeight || undefined });
    };
    el.onerror = () => {
      clearTimeout(timer);
      done({});
    };
    el.src = url;
  });
}

/**
 * Dimensions remembered per uploaded URL, so post creation can attach them
 * without every composer having to thread them through its own state.
 *
 * The alternative — adding a parallel meta array to `useComposerMedia`,
 * `PostCreationModal`, `MobileCreatePost` and the reply composers — touches
 * five components to carry a value that is already uniquely keyed by the URL
 * the upload just returned. Keying on that URL means `createPost` can look it
 * up at the moment it builds the payload, and a composer that knows nothing
 * about dimensions still posts them correctly.
 *
 * Deliberately a plain module-level Map: this only has to outlive the gap
 * between uploading and posting, usually seconds. It is bounded so a long
 * session of uploads cannot grow it without limit, and a miss is harmless —
 * the post simply carries no dimensions, exactly as before.
 */
const MAX_REMEMBERED = 100;
const remembered = new Map<string, MeasuredMedia>();

/**
 * Record what an upload turned out to be. Called by `uploadFile`. Only a full
 * width + height pair is kept: `POST /posts` rejects a `mediaMeta` entry
 * without both, so a duration-only measurement (an audio-only "video") would
 * fail the whole post. iOS and Android apply the same rule.
 */
export function rememberMediaMeta(url: string, meta: MeasuredMedia): void {
  if (!url || !meta.width || !meta.height) return;
  // Re-inserting moves the key to the end, so the oldest is evicted first.
  remembered.delete(url);
  remembered.set(url, meta);
  while (remembered.size > MAX_REMEMBERED) {
    const oldest = remembered.keys().next().value;
    if (oldest === undefined) break;
    remembered.delete(oldest);
  }
}

/**
 * The `mediaMeta` array for a post's `media`, aligned index-for-index, or
 * `undefined` when nothing is known about any of it.
 *
 * Returning `undefined` rather than an array of nulls keeps the key off the
 * payload entirely in the common case, so a post with no measured media sends
 * exactly what it sent before this existed.
 */
export function mediaMetaFor(urls: string[]): (MeasuredMedia | null)[] | undefined {
  if (!Array.isArray(urls) || urls.length === 0) return undefined;
  const out = urls.map((u) => remembered.get(u) ?? null);
  return out.some((m) => m !== null) ? out : undefined;
}

/**
 * Intrinsic size (and, for video, duration) of a `File`, or `{}` when it cannot
 * be determined. Never throws.
 */
export async function measureMedia(file: File): Promise<MeasuredMedia> {
  const isVideo = file.type.startsWith('video/');
  const isImage = file.type.startsWith('image/');
  if (!isVideo && !isImage) return {};
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') return {};

  const url = URL.createObjectURL(file);
  try {
    return isVideo ? await measureVideo(url) : await measureImage(url);
  } catch {
    return {};
  } finally {
    // Always revoke: a leaked object URL pins the whole file in memory, which
    // for a 50MB video is not a rounding error.
    URL.revokeObjectURL(url);
  }
}
