/**
 * Web Network media analysis — upload a video/image with an optional query and
 * get back the same Insight → Guidance → Tools shape as a text search.
 *
 * Endpoints (dev guide §3), relative to the API base (`/api/v1`):
 *   POST /web-network/upload-media   multipart → { mediaUrl, expiresAt }
 *   POST /web-network/analyze-media  json      → MediaAnalysis
 *
 * The guide's body also carries `userId`; we don't send it — the JWT already
 * identifies the caller and a client-supplied user id is spoofable.
 */
import axios from 'axios';
import type { AITool } from '@/lib/index';
import {
  API_BASE_URL,
  ApiError,
  apiPost,
  getAuthToken,
  isOfflineError,
  OFFLINE_MESSAGE,
} from '@/lib/apiClient';

export type MediaKind = 'image' | 'video';

const CONSENT_KEY = 'lokips_media_consent';

// ponytail: consent is remembered per browser. Move it to the user record once
// the backend exposes a field for it — DPDP wants it tied to the account, not
// the device.
export function hasMediaConsent(): boolean {
  try {
    return !!localStorage.getItem(CONSENT_KEY);
  } catch {
    return false;
  }
}

export function recordMediaConsent(): void {
  try {
    localStorage.setItem(CONSENT_KEY, new Date().toISOString());
  } catch {
    /* private mode — the notice just shows again next time */
  }
}

/** Client-side limits (dev guide §2). Rejected here so no bandwidth is spent. */
export const MEDIA_LIMITS = {
  image: {
    maxBytes: 5 * 1024 * 1024,
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
    exts: ['.jpg', '.jpeg', '.png', '.webp'],
    accept: 'image/jpeg,image/png,image/webp',
    hint: 'Max 5MB · JPG, PNG or WebP',
  },
  video: {
    maxBytes: 25 * 1024 * 1024,
    maxSeconds: 60,
    mimes: ['video/mp4', 'video/quicktime'],
    exts: ['.mp4', '.mov'],
    accept: 'video/mp4,video/quicktime',
    hint: 'Max 60 sec, 25MB · MP4 or MOV',
  },
} as const;

export interface MediaGuidanceStep {
  step: number;
  /** "Start here" | "Next steps" | "Go deeper" — present when OpenAI wrote it. */
  phase?: string;
  title: string;
  description: string;
  category?: string;
}

/** A tool row matched from the Lokips database for this analysis. */
export interface MediaTool {
  id: string;
  name: string;
  category: string;
  tier?: string;
  description?: string;
  logo_url?: string | null;
  website?: string | null;
  /** Why this tool was matched — 'confirmed'/'primary' get the MAIN TOOL badge, 'secondary' gets ALSO USEFUL. */
  matchReason?: 'confirmed' | 'primary' | 'secondary';
}

export interface MediaAnalysis {
  success: boolean;
  aiInsight: string;
  difficultyRealityCheck?: {
    level?: string;
    timeEstimate?: string;
    budgetEstimate?: string;
    beginnerFriendly?: boolean;
    note?: string;
  };
  guidance: MediaGuidanceStep[];
  tools: MediaTool[];
  beginnerFriendlyStartingPoint?: string;
  usageRemaining?: { videos: number; images: number };
}

/**
 * Reads duration off a detached <video> — no library needed. Resolves null when
 * the browser can't read metadata; the server validates length again anyway.
 */
function videoDuration(file: File, timeoutMs = 5000): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof URL.createObjectURL !== 'function') return resolve(null);
    const url = URL.createObjectURL(file);
    const el = document.createElement('video');
    const done = (v: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(v);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/**
 * Validates a picked file against the limits. Returns a user-facing message
 * (dev guide §8 copy) or null when the file is good to upload.
 */
export async function validateMedia(file: File, kind: MediaKind): Promise<string | null> {
  const limit = MEDIA_LIMITS[kind];
  // .mov often arrives with an empty or vendor-specific MIME type, so the
  // extension is the fallback rather than an outright reject.
  const dot = file.name.lastIndexOf('.');
  const ext = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  const typeOk =
    (limit.mimes as readonly string[]).includes(file.type) ||
    (limit.exts as readonly string[]).includes(ext);
  if (!typeOk) {
    return kind === 'video'
      ? 'Only MP4 or MOV videos work.'
      : 'Only JPG, PNG or WebP images work.';
  }

  if (file.size > limit.maxBytes) {
    return kind === 'video'
      ? 'Video is too big. Max 25MB. Try compressing it.'
      : 'Image is too big. Max 5MB.';
  }

  if (kind === 'video') {
    const seconds = await videoDuration(file);
    if (seconds !== null && seconds > MEDIA_LIMITS.video.maxSeconds) {
      return 'Video is too long. Max 60 seconds.';
    }
  }

  return null;
}

/**
 * Uploads the file to the 24-hour auto-delete bucket and returns its signed URL.
 * Uses axios directly (not `apiPost`) because the shared client defaults to
 * `Content-Type: application/json` and multipart must set its own boundary —
 * and because a 25MB video needs `onUploadProgress` for the progress bar.
 */
export async function uploadMedia(
  file: File,
  onProgress?: (pct: number) => void,
  timeoutMs = 180_000,
): Promise<{ mediaUrl: string; expiresAt?: number }> {
  const fd = new FormData();
  fd.append('file', file, file.name);
  const token = getAuthToken();

  const r = await axios.post<{ success?: boolean; mediaUrl: string; expiresAt?: number }>(
    `${API_BASE_URL}/web-network/upload-media`,
    fd,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      timeout: timeoutMs,
      onUploadProgress: (e) => {
        if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
      },
    },
  );
  return r.data;
}

/** Grok analysis + OpenAI insight + tool matching. Takes ~12-15s for video. */
export async function analyzeMedia(body: {
  mediaUrl: string;
  mediaType: MediaKind;
  userQuery?: string;
}): Promise<MediaAnalysis> {
  return apiPost<MediaAnalysis>('/web-network/analyze-media', body);
}

/** True when the failure was "monthly limit reached" — caller shows Upgrade. */
export function isUsageLimitError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 403;
  if (axios.isAxiosError(err)) return err.response?.status === 403;
  return false;
}

/** Error → user-facing copy (dev guide §8). Never surfaces a technical string. */
export function mediaErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    if (err.code === 'ECONNABORTED') {
      return 'Upload took too long. Check your connection and try again.';
    }
    if (!err.response) return OFFLINE_MESSAGE;
    const status = err.response.status;
    const msg = (err.response.data as { message?: string } | undefined)?.message;
    if (status === 403 && msg) return msg;
    if (status === 400) return msg ?? "This type of content can't be analyzed. Try another file.";
    return 'Analysis failed. Try again in a moment.';
  }
  if (isOfflineError(err)) return OFFLINE_MESSAGE;
  if (err instanceof ApiError) {
    if (err.status === 403) return err.message;
    if (err.status === 400) return err.message || "This type of content can't be analyzed. Try another file.";
  }
  return 'Analysis failed. Try again in a moment.';
}

/** Media tool row → the AITool shape the shared tool card renders. */
export function adaptMediaTool(t: MediaTool): AITool {
  return {
    id: t.id,
    name: t.name,
    tagline: t.description ?? '',
    description: t.description ?? '',
    category: (t.category as AITool['category']) ?? 'Other',
    price: 'free',
    sellerId: '',
    // These are curated catalogue tools, not user-published ones — without a
    // real publisher name the card fell back to "Unknown Publisher @unknown".
    publisherName: 'Lokips Official',
    publisherHandle: 'lokips',
    rating: 0,
    commentsCount: 0,
    likesCount: 0,
    sharesCount: 0,
    tags: t.tier ? [t.tier] : [],
    hashtags: [],
    type: 'Tools',
    imageUrl: t.logo_url ?? '/placeholder.svg',
    allowMessages: false,
    publishedAt: new Date().toISOString(),
    version: '1.0',
    websiteUrl: t.website ?? undefined,
    matchBadge: t.matchReason === 'secondary' ? 'ALSO USEFUL' : t.matchReason ? 'MAIN TOOL' : undefined,
  };
}
