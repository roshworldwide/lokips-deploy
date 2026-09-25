import { apiDelete, apiGet, apiPost } from '@/lib/apiClient';

/**
 * Blocks and mutes. A block is symmetric for visibility and also severs
 * messaging (the backend then answers `GET /users/:username` with a
 * `hasBlockedYou` stub); a mute only silences that user's notifications.
 */
export interface BlockedUser {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  createdAt?: number;
  /** Present only for bot accounts while the badge is switched on. */
  isBot?: boolean;
  botLabel?: string;
}

export async function blockUserApi(userId: string): Promise<void> {
  await apiPost<{ ok: true; isBlocked: true }>(`/blocks/${encodeURIComponent(userId)}`);
}

export async function unblockUserApi(userId: string): Promise<void> {
  await apiDelete<{ ok: true; isBlocked: false }>(`/blocks/${encodeURIComponent(userId)}`);
}

export async function fetchBlockedUsers(): Promise<BlockedUser[]> {
  const r = await apiGet<{ blocked: BlockedUser[] }>('/blocks');
  return r.blocked ?? [];
}

export async function muteUserApi(userId: string): Promise<void> {
  await apiPost<{ ok: true; isMuted: true }>(`/mutes/${encodeURIComponent(userId)}`);
}

export async function unmuteUserApi(userId: string): Promise<void> {
  await apiDelete<{ ok: true; isMuted: false }>(`/mutes/${encodeURIComponent(userId)}`);
}

export async function fetchMutedUsers(): Promise<BlockedUser[]> {
  const r = await apiGet<{ muted: BlockedUser[] }>('/mutes');
  return r.muted ?? [];
}
