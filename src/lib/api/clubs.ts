import { supabase } from '@/lib/supabaseClient';
import { adaptApiPost, decorateRows, POSTS_SELECT, type PostRow } from './posts';
import type { Post } from '@/lib/index';

export interface ApiClub {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string | null;
  isPrivate: boolean;
  requiresApproval: boolean;
  avatar: string | null;
  banner: string | null;
  activityLevel: 'high' | 'medium' | 'low';
  isVerified: boolean;
  ownerId: string;
  adminIds: string[];
  tags: string[];
  memberCount: number;
  isJoined: boolean;
  memberStatus: string | null;
  createdAt: number;
}

export interface ApiClubMember {
  user: { id: string; name: string; username: string; avatar: string | null };
  role: string;
  status: string;
  joinedAt: number;
}

export interface CreateClubPayload {
  name: string;
  description?: string;
  category?: string;
  isPrivate?: boolean;
  requiresApproval?: boolean;
  avatar?: string | null;
  banner?: string | null;
  tags?: string[];
}

export type UpdateClubPayload = Partial<CreateClubPayload>;

export interface ClubListQuery {
  category?: string;
  q?: string;
  limit?: number;
}

interface ClubRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string | null;
  is_private: boolean;
  requires_approval: boolean;
  avatar_url: string | null;
  banner_url: string | null;
  activity_level: 'high' | 'medium' | 'low';
  is_verified: boolean;
  owner_id: string;
  created_at: number;
}

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
  return (row as { id: string } | null)?.id ?? null;
}

async function decorateClubs(rows: ClubRow[]): Promise<ApiClub[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const me = await getCurrentUserId();

  const [tagsRes, membersRes, myMembershipRes, adminsRes] = await Promise.all([
    supabase.from('club_tags').select('club_id, tag').in('club_id', ids),
    supabase.from('club_members').select('club_id', { count: 'exact' }).in('club_id', ids).eq('status', 'active'),
    me ? supabase.from('club_members').select('club_id, status').eq('user_id', me).in('club_id', ids) : Promise.resolve({ data: [] }),
    supabase.from('club_members').select('club_id, user_id, role').in('club_id', ids).in('role', ['admin', 'owner']),
  ]);

  const tagsByClub = new Map<string, string[]>();
  for (const t of (tagsRes.data ?? []) as { club_id: string; tag: string }[]) {
    const cur = tagsByClub.get(t.club_id) ?? [];
    cur.push(t.tag);
    tagsByClub.set(t.club_id, cur);
  }

  const memberCountByClub = new Map<string, number>();
  for (const m of (membersRes.data ?? []) as { club_id: string }[]) {
    memberCountByClub.set(m.club_id, (memberCountByClub.get(m.club_id) ?? 0) + 1);
  }

  const myStatusByClub = new Map<string, string>();
  for (const m of ((myMembershipRes as { data?: { club_id: string; status: string }[] }).data ?? [])) {
    myStatusByClub.set(m.club_id, m.status);
  }

  const adminsByClub = new Map<string, string[]>();
  for (const a of (adminsRes.data ?? []) as { club_id: string; user_id: string }[]) {
    const cur = adminsByClub.get(a.club_id) ?? [];
    cur.push(a.user_id);
    adminsByClub.set(a.club_id, cur);
  }

  return rows.map((r): ApiClub => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    category: r.category,
    isPrivate: r.is_private,
    requiresApproval: r.requires_approval,
    avatar: r.avatar_url,
    banner: r.banner_url,
    activityLevel: r.activity_level,
    isVerified: r.is_verified,
    ownerId: r.owner_id,
    adminIds: adminsByClub.get(r.id) ?? [],
    tags: tagsByClub.get(r.id) ?? [],
    memberCount: memberCountByClub.get(r.id) ?? 0,
    isJoined: myStatusByClub.get(r.id) === 'active',
    memberStatus: myStatusByClub.get(r.id) ?? null,
    createdAt: r.created_at,
  }));
}

export async function fetchClubs(query: ClubListQuery = {}): Promise<ApiClub[]> {
  let q = supabase.from('clubs').select('*').order('created_at', { ascending: false }).limit(query.limit ?? 50);
  if (query.category) q = q.eq('category', query.category);
  if (query.q) {
    const pattern = `%${query.q.replace(/[%_]/g, '')}%`;
    q = q.or(`name.ilike.${pattern},description.ilike.${pattern}`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return decorateClubs((data ?? []) as ClubRow[]);
}

export async function fetchClub(idOrSlug: string): Promise<ApiClub> {
  // Try by id first, then by slug
  let { data, error } = await supabase.from('clubs').select('*').eq('id', idOrSlug).maybeSingle();
  if (!data && !error) {
    const fallback = await supabase.from('clubs').select('*').eq('slug', idOrSlug).maybeSingle();
    data = fallback.data;
    error = fallback.error;
  }
  if (error) throw error;
  if (!data) throw new Error('Club not found');
  const decorated = await decorateClubs([data as ClubRow]);
  return decorated[0];
}

export async function createClub(payload: CreateClubPayload): Promise<ApiClub> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');

  const id = `clb_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const slug = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || id;
  const now = Date.now();

  const { data, error } = await supabase.from('clubs').insert({
    id,
    name: payload.name,
    slug,
    description: payload.description ?? '',
    category: payload.category ?? null,
    is_private: payload.isPrivate ?? false,
    requires_approval: payload.requiresApproval ?? false,
    owner_id: me,
    avatar_url: payload.avatar ?? null,
    banner_url: payload.banner ?? null,
    created_at: now,
  }).select('*').single();
  if (error) throw error;

  // Insert owner as a club member
  await supabase.from('club_members').insert({
    club_id: id, user_id: me, role: 'owner', status: 'active', joined_at: now,
  });

  if (payload.tags?.length) {
    await supabase.from('club_tags').insert(payload.tags.map((tag) => ({ club_id: id, tag })));
  }

  const decorated = await decorateClubs([data as ClubRow]);
  return decorated[0];
}

export async function updateClub(id: string, payload: UpdateClubPayload): Promise<ApiClub> {
  const updates: Record<string, unknown> = {};
  if (payload.name !== undefined) updates.name = payload.name;
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.category !== undefined) updates.category = payload.category;
  if (payload.isPrivate !== undefined) updates.is_private = payload.isPrivate;
  if (payload.requiresApproval !== undefined) updates.requires_approval = payload.requiresApproval;
  if (payload.avatar !== undefined) updates.avatar_url = payload.avatar;
  if (payload.banner !== undefined) updates.banner_url = payload.banner;

  const { data, error } = await supabase.from('clubs').update(updates).eq('id', id).select('*').single();
  if (error) throw error;

  if (payload.tags) {
    await supabase.from('club_tags').delete().eq('club_id', id);
    if (payload.tags.length) {
      await supabase.from('club_tags').insert(payload.tags.map((tag) => ({ club_id: id, tag })));
    }
  }

  const decorated = await decorateClubs([data as ClubRow]);
  return decorated[0];
}

export async function joinClub(id: string): Promise<{ status: string }> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');

  const { data: club } = await supabase.from('clubs').select('requires_approval').eq('id', id).single();
  const status = (club as { requires_approval: boolean } | null)?.requires_approval ? 'pending' : 'active';

  const { error } = await supabase.from('club_members').upsert(
    { club_id: id, user_id: me, role: 'member', status, joined_at: Date.now() },
    { onConflict: 'club_id,user_id' },
  );
  if (error) throw error;
  return { status };
}

export async function leaveClub(id: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('club_members').delete().match({ club_id: id, user_id: me });
  if (error) throw error;
}

export async function fetchClubMembers(id: string): Promise<ApiClubMember[]> {
  const { data, error } = await supabase
    .from('club_members')
    .select('role, status, joined_at, user:users!club_members_user_id_fkey(id, name, username, avatar_url)')
    .eq('club_id', id)
    .order('joined_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    role: string; status: string; joined_at: number;
    user: { id: string; name: string; username: string; avatar_url: string | null };
  }>).map((r) => ({
    user: { id: r.user.id, name: r.user.name, username: r.user.username, avatar: r.user.avatar_url },
    role: r.role,
    status: r.status,
    joinedAt: r.joined_at,
  }));
}

export async function fetchClubPosts(id: string): Promise<Post[]> {
  const { data, error } = await supabase
    .from('posts')
    .select(POSTS_SELECT)
    .eq('club_id', id)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  const apiPosts = await decorateRows((data ?? []) as unknown as PostRow[]);
  return apiPosts.map(adaptApiPost);
}

export async function approveMember(clubId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('club_members').update({ status: 'active' }).match({ club_id: clubId, user_id: userId });
  if (error) throw error;
}

export async function promoteToAdmin(clubId: string, userId: string): Promise<void> {
  const { error } = await supabase.from('club_members').update({ role: 'admin' }).match({ club_id: clubId, user_id: userId });
  if (error) throw error;
}

export async function reportClubPost(clubId: string, postId: string, reason?: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('club_post_reports').insert({
    club_id: clubId, post_id: postId, reporter_id: me, reason: reason ?? null, created_at: Date.now(),
  });
  if (error) throw error;
}
