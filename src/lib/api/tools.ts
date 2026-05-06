import { supabase } from '@/lib/supabaseClient';
import type { AITool } from '@/lib/index';

export interface ApiTool {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string | null;
  imageUrl: string | null;
  websiteUrl: string | null;
  priceInr: number;
  isPublished: boolean;
  tags: string[];
  sellerId: string;
  publisherName: string | null;
  publisherHandle: string | null;
  publisherAvatar: string | null;
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  isLiked: boolean;
  isSaved: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ApiToolComment {
  id: string;
  content: string;
  createdAt: number;
  author: { id: string; name: string; username: string; avatar: string | null };
}

export interface CreateToolPayload {
  name: string;
  tagline?: string;
  description?: string;
  category?: string;
  image?: string | null;
  websiteUrl?: string | null;
  priceInr?: number;
  isPublished?: boolean;
  tags?: string[];
}

export type UpdateToolPayload = Partial<CreateToolPayload>;

export interface ToolListQuery {
  q?: string;
  category?: string;
  ownerId?: string;
  limit?: number;
}

interface ToolRow {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string | null;
  image_url: string | null;
  website_url: string | null;
  price_inr: number;
  is_published: boolean;
  created_at: number;
  updated_at: number;
  owner?: { id: string; name: string; username: string; avatar_url: string | null } | null;
  likes_count?: { count: number }[];
  saves_count?: { count: number }[];
  comments_count?: { count: number }[];
  tags?: { tag: string }[];
}

const TOOL_SELECT = `
  *,
  owner:users!tools_owner_id_fkey(id, name, username, avatar_url),
  likes_count:tool_likes(count),
  saves_count:tool_saves(count),
  comments_count:tool_comments(count),
  tags:tool_tags(tag)
`.trim();

async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from('users').select('id').eq('auth_id', data.user.id).maybeSingle();
  return (row as { id: string } | null)?.id ?? null;
}

async function decorateTools(rows: ToolRow[]): Promise<ApiTool[]> {
  if (rows.length === 0) return [];
  const me = await getCurrentUserId();
  let liked = new Set<string>();
  let saved = new Set<string>();
  if (me) {
    const ids = rows.map((r) => r.id);
    const [l, s] = await Promise.all([
      supabase.from('tool_likes').select('tool_id').eq('user_id', me).in('tool_id', ids),
      supabase.from('tool_saves').select('tool_id').eq('user_id', me).in('tool_id', ids),
    ]);
    liked = new Set((l.data ?? []).map((r: { tool_id: string }) => r.tool_id));
    saved = new Set((s.data ?? []).map((r: { tool_id: string }) => r.tool_id));
  }
  return rows.map((r): ApiTool => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    tagline: r.tagline,
    description: r.description,
    category: r.category,
    imageUrl: r.image_url,
    websiteUrl: r.website_url,
    priceInr: r.price_inr,
    isPublished: r.is_published,
    tags: (r.tags ?? []).map((t) => t.tag),
    sellerId: r.owner_id,
    publisherName: r.owner?.name ?? null,
    publisherHandle: r.owner?.username ?? null,
    publisherAvatar: r.owner?.avatar_url ?? null,
    likesCount: r.likes_count?.[0]?.count ?? 0,
    savesCount: r.saves_count?.[0]?.count ?? 0,
    commentsCount: r.comments_count?.[0]?.count ?? 0,
    isLiked: liked.has(r.id),
    isSaved: saved.has(r.id),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function adaptApiTool(t: ApiTool): AITool {
  return {
    id: t.id,
    name: t.name,
    tagline: t.tagline,
    description: t.description,
    category: (t.category as AITool['category']) ?? 'Other',
    price: t.priceInr === 0 ? 'free' : t.priceInr,
    sellerId: t.sellerId,
    publisherId: t.sellerId,
    publisherName: t.publisherName ?? undefined,
    publisherHandle: t.publisherHandle ?? undefined,
    publisherAvatar: t.publisherAvatar,
    rating: 0,
    commentsCount: t.commentsCount,
    likesCount: t.likesCount,
    sharesCount: 0,
    tags: t.tags,
    hashtags: t.tags.map((tag) => `#${tag}`),
    type: 'Tools',
    imageUrl: t.imageUrl ?? '/placeholder-tool.png',
    allowMessages: true,
    publishedAt: new Date(t.createdAt).toISOString(),
    version: '1.0',
    websiteUrl: t.websiteUrl ?? undefined,
    ...(t as unknown as AITool),
  };
}

export async function fetchTools(query: ToolListQuery = {}): Promise<ApiTool[]> {
  let q = supabase.from('tools').select(TOOL_SELECT).eq('is_published', true).order('created_at', { ascending: false }).limit(query.limit ?? 100);
  if (query.category) q = q.eq('category', query.category);
  if (query.ownerId) q = q.eq('owner_id', query.ownerId);
  if (query.q) {
    const pattern = `%${query.q.replace(/[%_]/g, '')}%`;
    q = q.or(`name.ilike.${pattern},tagline.ilike.${pattern},description.ilike.${pattern}`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return decorateTools((data ?? []) as unknown as ToolRow[]);
}

export async function fetchTool(idOrSlug: string): Promise<ApiTool> {
  let { data, error } = await supabase.from('tools').select(TOOL_SELECT).eq('id', idOrSlug).maybeSingle();
  if (!data && !error) {
    const fallback = await supabase.from('tools').select(TOOL_SELECT).eq('slug', idOrSlug).maybeSingle();
    data = fallback.data;
    error = fallback.error;
  }
  if (error) throw error;
  if (!data) throw new Error('Tool not found');
  const decorated = await decorateTools([data as unknown as ToolRow]);
  return decorated[0];
}

export async function createTool(payload: CreateToolPayload): Promise<ApiTool> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const id = `tol_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const slug = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || id;
  const now = Date.now();
  const { data, error } = await supabase.from('tools').insert({
    id,
    owner_id: me,
    name: payload.name,
    slug,
    tagline: payload.tagline ?? '',
    description: payload.description ?? '',
    category: payload.category ?? null,
    image_url: payload.image ?? null,
    website_url: payload.websiteUrl ?? null,
    price_inr: payload.priceInr ?? 0,
    is_published: payload.isPublished ?? false,
    created_at: now,
    updated_at: now,
  }).select(TOOL_SELECT).single();
  if (error) throw error;
  if (payload.tags?.length) {
    await supabase.from('tool_tags').insert(payload.tags.map((tag) => ({ tool_id: id, tag })));
  }
  const decorated = await decorateTools([data as unknown as ToolRow]);
  return decorated[0];
}

export async function updateTool(id: string, payload: UpdateToolPayload): Promise<ApiTool> {
  const updates: Record<string, unknown> = { updated_at: Date.now() };
  if (payload.name !== undefined) updates.name = payload.name;
  if (payload.tagline !== undefined) updates.tagline = payload.tagline;
  if (payload.description !== undefined) updates.description = payload.description;
  if (payload.category !== undefined) updates.category = payload.category;
  if (payload.image !== undefined) updates.image_url = payload.image;
  if (payload.websiteUrl !== undefined) updates.website_url = payload.websiteUrl;
  if (payload.priceInr !== undefined) updates.price_inr = payload.priceInr;
  if (payload.isPublished !== undefined) updates.is_published = payload.isPublished;

  const { data, error } = await supabase.from('tools').update(updates).eq('id', id).select(TOOL_SELECT).single();
  if (error) throw error;

  if (payload.tags) {
    await supabase.from('tool_tags').delete().eq('tool_id', id);
    if (payload.tags.length) {
      await supabase.from('tool_tags').insert(payload.tags.map((tag) => ({ tool_id: id, tag })));
    }
  }
  const decorated = await decorateTools([data as unknown as ToolRow]);
  return decorated[0];
}

export async function deleteTool(id: string): Promise<void> {
  const { error } = await supabase.from('tools').delete().eq('id', id);
  if (error) throw error;
}

export async function likeTool(id: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('tool_likes').upsert(
    { tool_id: id, user_id: me, created_at: Date.now() },
    { onConflict: 'tool_id,user_id' },
  );
  if (error) throw error;
}

export async function unlikeTool(id: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('tool_likes').delete().match({ tool_id: id, user_id: me });
  if (error) throw error;
}

export async function saveTool(id: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('tool_saves').upsert(
    { tool_id: id, user_id: me, saved_at: Date.now() },
    { onConflict: 'tool_id,user_id' },
  );
  if (error) throw error;
}

export async function unsaveTool(id: string): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const { error } = await supabase.from('tool_saves').delete().match({ tool_id: id, user_id: me });
  if (error) throw error;
}

export async function fetchToolComments(id: string): Promise<ApiToolComment[]> {
  const { data, error } = await supabase
    .from('tool_comments')
    .select('id, content, created_at, author:users!tool_comments_user_id_fkey(id, name, username, avatar_url)')
    .eq('tool_id', id)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as Array<{
    id: string; content: string; created_at: number;
    author: { id: string; name: string; username: string; avatar_url: string | null };
  }>).map((r) => ({
    id: r.id,
    content: r.content,
    createdAt: r.created_at,
    author: { id: r.author.id, name: r.author.name, username: r.author.username, avatar: r.author.avatar_url },
  }));
}

export async function postToolComment(id: string, content: string): Promise<{ id: string }> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const commentId = `tcm_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const { error } = await supabase.from('tool_comments').insert({
    id: commentId, tool_id: id, user_id: me, content, created_at: Date.now(),
  });
  if (error) throw error;
  return { id: commentId };
}

export async function requestCollaboration(id: string, message?: string): Promise<{ requestId: string }> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('Not authenticated');
  const requestId = `tcr_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 14)}`;
  const { error } = await supabase.from('tool_collaboration_requests').insert({
    id: requestId, tool_id: id, requester_id: me, message: message ?? null, created_at: Date.now(),
  });
  if (error) throw error;
  return { requestId };
}
