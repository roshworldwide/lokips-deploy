import { apiGet } from '@/lib/apiClient';
import { ApiUser } from '@/lib/api/auth';
import { API_BASE_URL, getAuthToken } from '@/lib/apiClient';

export interface ProfileResponse {
  user: ApiUser;
  hasBlockedYou: boolean;
  isLocked: boolean;
}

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

export async function fetchUserByUsername(username: string): Promise<ApiUser> {
  const { user } = await fetchUserProfile(username);
  return user;
}

export async function searchUsers(q: string, limit = 20): Promise<ApiUser[]> {
  const params = new URLSearchParams({ q, limit: String(limit) });
  const r = await apiGet<{ users: ApiUser[] }>(`/users/search?${params}`);
  return r.users.map((u) => ({ isPrivate: false, ...u } as ApiUser));
}

export type SuggestedUser = ApiUser & {
  suggestionReason?: 'internal' | 'interest' | 'random';
};

export async function fetchSuggestedUsers(opts: {
  limit?: number;
  interests?: string[];
  context?: 'signup' | 'general';
} = {}): Promise<SuggestedUser[]> {
  const params = new URLSearchParams();
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.interests?.length) params.set('interests', opts.interests.join(','));
  if (opts.context) params.set('context', opts.context);
  const qs = params.toString();
  const r = await apiGet<{ users: SuggestedUser[] }>(`/users/suggested${qs ? `?${qs}` : ''}`);
  return r.users.map((u) => ({ isPrivate: false, ...u }));
}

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
