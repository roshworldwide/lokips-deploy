import { apiGet } from '@/lib/apiClient';
import { ApiUser } from '@/lib/api/auth';
import { API_BASE_URL, getAuthToken } from '@/lib/apiClient';

export interface ProfileResponse {
  user: ApiUser;
  /** The profile owner has blocked the viewer — `user` is an id/name stub. */
  hasBlockedYou: boolean;
  /** Private account the viewer doesn't follow — `user` is a small stub. */
  isLocked: boolean;
}

/**
 * Fields the profile UI reads unconditionally. The blocked / locked responses
 * are deliberately thin stubs, so fill them in rather than letting `undefined`
 * reach the renderer.
 */
const STUB_DEFAULTS = {
  isPrivate: false,
  avatar: null as string | null,
  banner: null as string | null,
  bio: '',
  type: 'individual' as const,
  isVerified: false,
  followers: 0,
  following: 0,
  interests: [] as string[],
  followingList: [] as string[],
};

/** GET /users/:username — public profile (auth optional). */
export async function fetchUserProfile(username: string): Promise<ProfileResponse> {
  const r = await apiGet<{ user: ApiUser; hasBlockedYou?: boolean; isLocked?: boolean }>(
    `/users/${encodeURIComponent(username)}`,
  );
  return {
    user: { ...STUB_DEFAULTS, ...r.user } as ApiUser,
    hasBlockedYou: !!r.hasBlockedYou,
    isLocked: !!r.isLocked,
  };
}

/** GET /users/:username — just the user, for callers that ignore block/lock state. */
export async function fetchUserByUsername(username: string): Promise<ApiUser> {
  const { user } = await fetchUserProfile(username);
  return user;
}

/** GET /users/search?q=&limit= */
export async function searchUsers(q: string, limit = 20): Promise<ApiUser[]> {
  const params = new URLSearchParams({ q, limit: String(limit) });
  const r = await apiGet<{ users: ApiUser[] }>(`/users/search?${params}`);
  return r.users.map((u) => ({ isPrivate: false, ...u } as ApiUser));
}

/**
 * POST /uploads (multipart/form-data) — uploads one file and returns its URL.
 * Used for avatar/banner image uploads from EditProfile.
 */
export async function uploadFile(file: File): Promise<string> {
  const token = getAuthToken();
  const fd = new FormData();
  fd.append('file', file);

  const res = await fetch(`${API_BASE_URL}/uploads`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { message?: string }).message ?? `Upload failed (${res.status})`);
  }

  const data = (await res.json()) as { url: string };
  if (data.url.startsWith('/')) {
    const base = new URL(API_BASE_URL);
    return `${base.origin}${data.url}`;
  }
  return data.url;
}
