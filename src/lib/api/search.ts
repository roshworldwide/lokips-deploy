import { ApiUser } from '@/lib/api/auth';
import { ApiPost } from '@/lib/api/posts';
import { searchUsers as searchUsersImpl } from '@/lib/api/users';
import { supabase } from '@/lib/supabaseClient';

export type SearchType = 'all' | 'users' | 'posts' | 'tools' | 'hashtags' | 'clubs' | 'jobs';

export interface SearchTool {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  category: string;
  imageUrl: string | null;
  priceInr: number | null;
}

export interface SearchClub {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  avatarUrl: string | null;
}

export interface SearchJob {
  id: string;
  title: string;
  company: string;
  location: string | null;
  mode: string | null;
  type: string | null;
}

export interface SearchResults {
  users?: ApiUser[];
  posts?: ApiPost[];
  hashtagPosts?: ApiPost[];
  hashtag?: string;
  tools?: SearchTool[];
  clubs?: SearchClub[];
  jobs?: SearchJob[];
}

/**
 * Multi-domain search. The previous backend's `/search` endpoint did this
 * server-side; here we run the per-domain queries in parallel from the client.
 */
export async function searchAll(q: string, type: SearchType = 'all', limit = 20): Promise<SearchResults> {
  const pattern = `%${q.replace(/[%_]/g, '')}%`;
  const tasks: Promise<unknown>[] = [];
  const results: SearchResults = {};

  if (type === 'all' || type === 'users') {
    tasks.push(
      searchUsersImpl(q, limit).then((users) => {
        results.users = users;
      }).catch(() => {
        results.users = [];
      }),
    );
  }

  if (type === 'all' || type === 'posts' || type === 'hashtags') {
    const tagOnly = q.startsWith('#') ? q.slice(1) : null;
    if (tagOnly) {
      tasks.push(
        supabase
          .from('posts')
          .select('id, user_id, content, created_at, hashtags_json')
          .is('deleted_at', null)
          .or(`hashtags_json.cs.["#${tagOnly}"],hashtags_json.cs.["${tagOnly}"]`)
          .order('created_at', { ascending: false })
          .limit(limit)
          .then(({ data }) => {
            results.hashtagPosts = ((data ?? []) as unknown as ApiPost[]);
            results.hashtag = tagOnly;
          })
          .catch(() => {
            results.hashtagPosts = [];
          }),
      );
    } else {
      tasks.push(
        supabase
          .from('posts')
          .select('id, user_id, content, created_at, hashtags_json')
          .is('deleted_at', null)
          .ilike('content', pattern)
          .order('created_at', { ascending: false })
          .limit(limit)
          .then(({ data }) => {
            results.posts = ((data ?? []) as unknown as ApiPost[]);
          })
          .catch(() => {
            results.posts = [];
          }),
      );
    }
  }

  if (type === 'all' || type === 'tools') {
    tasks.push(
      supabase
        .from('tools')
        .select('id, name, slug, tagline, category, image_url, price_inr')
        .eq('is_published', true)
        .or(`name.ilike.${pattern},tagline.ilike.${pattern}`)
        .limit(limit)
        .then(({ data }) => {
          results.tools = (data ?? []).map((r: { id: string; name: string; slug: string; tagline: string | null; category: string | null; image_url: string | null; price_inr: number | null }) => ({
            id: r.id,
            name: r.name,
            slug: r.slug,
            tagline: r.tagline,
            category: r.category ?? '',
            imageUrl: r.image_url,
            priceInr: r.price_inr,
          }));
        })
        .catch(() => {
          results.tools = [];
        }),
    );
  }

  if (type === 'all' || type === 'clubs') {
    tasks.push(
      supabase
        .from('clubs')
        .select('id, name, slug, description, category, avatar_url')
        .eq('is_private', false)
        .or(`name.ilike.${pattern},description.ilike.${pattern}`)
        .limit(limit)
        .then(({ data }) => {
          results.clubs = (data ?? []).map((r: { id: string; name: string; slug: string; description: string | null; category: string | null; avatar_url: string | null }) => ({
            id: r.id,
            name: r.name,
            slug: r.slug,
            description: r.description,
            category: r.category,
            avatarUrl: r.avatar_url,
          }));
        })
        .catch(() => {
          results.clubs = [];
        }),
    );
  }

  if (type === 'all' || type === 'jobs') {
    tasks.push(
      supabase
        .from('jobs')
        .select('id, title, company, location, mode, type')
        .or(`title.ilike.${pattern},company.ilike.${pattern},description.ilike.${pattern}`)
        .order('created_at', { ascending: false })
        .limit(limit)
        .then(({ data }) => {
          results.jobs = (data ?? []).map((r: { id: string; title: string; company: string | null; location: string | null; mode: string | null; type: string | null }) => ({
            id: r.id,
            title: r.title,
            company: r.company ?? '',
            location: r.location,
            mode: r.mode,
            type: r.type,
          }));
        })
        .catch(() => {
          results.jobs = [];
        }),
    );
  }

  await Promise.all(tasks);
  return results;
}
