import { apiGet } from '@/lib/apiClient';
import { ApiUser } from '@/lib/api/auth';
import { API_BASE_URL, getAuthToken } from '@/lib/apiClient';

/** GET /users/:username — public profile (auth optional). */
export async function fetchUserByUsername(username: string): Promise<ApiUser> {
  const r = await apiGet<{ user: ApiUser }>(`/users/${encodeURIComponent(username)}`);
  return { isPrivate: false, ...r.user } as ApiUser;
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
