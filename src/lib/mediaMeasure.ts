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
