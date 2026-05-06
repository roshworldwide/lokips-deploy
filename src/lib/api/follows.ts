import { supabase } from '@/lib/supabaseClient';

export interface FollowRequester {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  bio: string;
  isVerified: boolean;
  requestedAt: number;
}

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
  return (row as { id: string } | null)?.id ?? null;
}

/**
 * Insert a follow row. The BEFORE-INSERT `handle_follow_status` trigger sets
 * `status = 'pending'` if the target's `is_private = true`, else `'accepted'`.
 * The AFTER-INSERT trigger fires the appropriate notification.
 */
export async function followUserApi(userId: string): Promise<{ status: 'pending' | 'accepted' }> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  if (me === userId) throw new Error('Cannot follow yourself');
  // Use insert (not upsert) so the BEFORE trigger gets to set status on each new row.
  // ON CONFLICT DO NOTHING via .upsert with ignoreDuplicates avoids re-triggering.
  const { error } = await supabase.from('follows').upsert(
    { follower_id: me, followed_id: userId, created_at: Date.now() },
    { onConflict: 'follower_id,followed_id', ignoreDuplicates: true },
  );
  if (error) throw error;
  // Read back the actual status (trigger may have set it to 'pending').
  const { data: row } = await supabase
    .from('follows')
    .select('status')
    .match({ follower_id: me, followed_id: userId })
    .maybeSingle();
  return { status: ((row as { status: 'pending' | 'accepted' } | null)?.status) ?? 'accepted' };
}

export async function unfollowUserApi(userId: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('follows').delete().match({ follower_id: me, followed_id: userId });
  if (error) throw error;
}

/**
 * Accept a pending follow request AND auto-follow-back. Implemented as a
 * Postgres RPC so both writes happen in one transaction with a marker that
 * suppresses the duplicate "started following you" notification on the
 * auto-back-follow. The original requester ends up with exactly one
 * `follow_accepted` notification ("xyz Accepted your invitation & followed back!").
 */
export async function acceptFollowRequest(followerId: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.rpc('accept_follow_request', { p_requester_id: followerId });
  if (error) throw error;
}

/** Decline a pending follow request — deletes the follow row entirely. */
export async function declineFollowRequest(followerId: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase
    .from('follows')
    .delete()
    .match({ follower_id: followerId, followed_id: me, status: 'pending' });
  if (error) throw error;
}

export async function fetchPendingFollowRequests(): Promise<FollowRequester[]> {
  const me = await getCurrentUserId();
  if (!me) return [];
  const { data, error } = await supabase
    .from('follows')
    .select('created_at, requester:users!follows_follower_id_fkey(id, name, username, avatar_url, bio, is_verified)')
    .eq('followed_id', me)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    created_at: number;
    requester: { id: string; name: string; username: string; avatar_url: string | null; bio: string; is_verified: boolean };
  }>).map((r) => ({
    id: r.requester.id,
    name: r.requester.name,
    username: r.requester.username,
    avatar: r.requester.avatar_url,
    bio: r.requester.bio,
    isVerified: r.requester.is_verified,
    requestedAt: r.created_at,
  }));
}

/** True if `viewerId` is in `targetId`'s accepted-followers set. */
export async function isFollowerOf(viewerId: string, targetId: string): Promise<boolean> {
  const { data } = await supabase
    .from('follows')
    .select('status')
    .match({ follower_id: viewerId, followed_id: targetId, status: 'accepted' })
    .maybeSingle();
  return !!data;
}
