import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Post } from '@/lib/index';
import {
  createPost,
  deletePostApi,
  fetchFeed,
  fetchNewPostsSummary,
  fetchPostsByHashtag,
  type CreatePostPayload,
  type NewPostsSummary,
  type PostPage,
} from '@/lib/api/posts';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { completeOnboarding } from '@/lib/api/auth';
import { useAuth } from '@/hooks/useAuth';
import { ApiError, isOfflineError } from '@/lib/apiClient';
import { shuffleFeedWindows } from '@/lib/feedShuffle';

/**
 * PostDistributionContext — backend-backed.
 *
 * The previous implementation kept the entire feed in memory + localStorage and
 * computed personalization client-side. The backend now owns:
 *   - personalized feed: GET /api/v1/feed (one batch of ≤20, stamped `servedAt`)
 *   - "N new posts":     GET /api/v1/feed/new?since=<servedAt>
 *   - hashtag feed:      GET /api/v1/posts/by-hashtag/:tag
 *   - post creation:     POST /api/v1/posts
 *   - post deletion:     DELETE /api/v1/posts/:id
 *   - follow / unfollow: POST | DELETE /api/v1/follows/:userId
 *   - onboarding:        POST /api/v1/auth/onboarding
 *
 * The public surface of this context is unchanged so existing consumers keep
 * compiling without edits. Internally `posts` is sourced from the feed API
 * with cursor pagination exposed through `loadMore` and `hasMore`.
 */

export const INTEREST_CATEGORIES = [
  'Technology', 'AI & Machine Learning', 'Web Development', 'Mobile Development',
  'Data Science', 'Cybersecurity', 'Cloud Computing', 'DevOps',
  'Design', 'UI/UX', 'Graphic Design', 'Product Design',
  'Business', 'Entrepreneurship', 'Marketing', 'Finance',
  'Science', 'Research', 'Innovation', 'Startups',
  'Gaming', 'Entertainment', 'Sports', 'Travel',
  'Health', 'Fitness', 'Lifestyle', 'Food',
  'Education', 'Career', 'Productivity', 'News',
];

export const SUGGESTED_ACCOUNTS = [
  { id: 'u1', username: 'sarah_chen', name: 'Sarah Chen', category: 'AI & Machine Learning', followers: 15200 },
  { id: 'u2', username: 'alex_dev', name: 'Alex Rivera', category: 'Web Development', followers: 8900 },
  { id: 'u3', username: 'jordan_design', name: 'Jordan Kim', category: 'UI/UX', followers: 12400 },
  { id: 'u4', username: 'marcus_data', name: 'Marcus Johnson', category: 'Data Science', followers: 9800 },
  { id: 'u5', username: 'emily_startup', name: 'Emily Davis', category: 'Entrepreneurship', followers: 18600 },
  { id: 'u6', username: 'david_security', name: 'David Wilson', category: 'Cybersecurity', followers: 7300 },
  { id: 'u7', username: 'lisa_mobile', name: 'Lisa Zhang', category: 'Mobile Development', followers: 11200 },
  { id: 'u8', username: 'ryan_cloud', name: 'Ryan Thompson', category: 'Cloud Computing', followers: 14500 },
];

interface UserProfile {
  id: string;
  interests: string[];
  following: string[];
  followers: string[];
  engagementHistory: Record<string, number>;
  feedPreferences: {
    showFollowing: boolean;
    showTrending: boolean;
    showInterests: boolean;
    contentTypes: string[];
  };
  onboardingCompleted: boolean;
  createdAt: string;
}

interface PostDistributionContextType {
  posts: Post[];
  trendingHashtags: string[];
  trendingKeywords: string[];

  // Feed lifecycle
  isLoading: boolean;
  isLoadingMore: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  /** True when the last call failed because the API was unreachable. */
  isOffline: boolean;
  hasMore: boolean;
  /**
   * Replace the feed with a brand-new server batch. Resolves `true` once the
   * new batch is on screen, `false` if the request failed (the old feed stays).
   * `since` puts the posts that went live after it first (the pill's refresh);
   * `minDurationMs` keeps the old feed up until that long after the call, so a
   * visible refresh indicator never just flickers.
   */
  refreshPosts: (opts?: RefreshOptions) => Promise<boolean>;
  loadMore: () => Promise<void>;

  // The "N new posts" pill (GET /feed/new, client spec 2026-10-03)
  /** Unseen posts that went live since the batch on screen was served. */
  newPosts: NewPostsSummary;
  /** Ask the server once how many new posts there are. Never disturbs the feed. */
  checkNewPosts: () => Promise<void>;
  /** The pill's tap: a new batch with those posts first. Same contract as `refreshPosts`. */
  showNewPosts: (opts?: Pick<RefreshOptions, 'minDurationMs'>) => Promise<boolean>;

  // CRUD
  addPost: (payload: Post | CreatePostPayload) => Promise<Post | null>;
  updatePost: (postId: string, updates: Partial<Post>) => void;
  deletePost: (postId: string) => Promise<void>;

  // Filters / lookups (kept for backwards compatibility)
  getPostsForUser: (userId: string) => Post[];
  getPostsByHashtag: (hashtag: string) => Post[];
  getPostsByKeyword: (keyword: string) => Post[];
  notifyFollowers: (post: Post, authorId: string) => void;

  // Profile
  userProfile: UserProfile | null;
  setUserInterests: (interests: string[]) => void;
  followUser: (userId: string) => Promise<void> | void;
  unfollowUser: (userId: string) => Promise<void> | void;
  getPersonalizedFeed: (userId: string) => Post[];
  updateEngagement: (userId: string, topic: string, score: number) => void;
  getSuggestedAccounts: (interests: string[]) => typeof SUGGESTED_ACCOUNTS;
  initializeNewUser: (userId: string, interests: string[], initialFollows: string[]) => Promise<void>;
  needsOnboarding: (userId: string) => boolean;
  markOnboardingComplete: (userId: string) => void;
  resetOnboarding: (userId: string) => void;
}

const PostDistributionContext = createContext<PostDistributionContextType | undefined>(undefined);

const PAGE_SIZE = 20;

export interface RefreshOptions {
  /** A previous batch's `servedAt`: the posts that went live after it come first. */
  since?: number;
  /** Keep the old feed on screen until at least this long after the call began. */
  minDurationMs?: number;
}

const NO_NEW_POSTS: NewPostsSummary = Object.freeze({ count: 0, authors: [] }) as NewPostsSummary;

const sameSummary = (a: NewPostsSummary, b: NewPostsSummary) =>
  a.count === b.count &&
  a.authors.length === b.authors.length &&
  a.authors.every((x, i) => x.id === b.authors[i].id && x.avatar === b.authors[i].avatar);

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function extractHashtags(content: string): string[] {
  const out = new Set<string>();
  const re = /#([a-zA-Z0-9_]{1,40})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.add(m[1].toLowerCase());
  return [...out];
}

function extractKeywords(content: string): string[] {
  // Keep this intentionally simple: split on whitespace, lowercase, drop short tokens.
  return Array.from(
    new Set(
      content
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    ),
  );
}

export function PostDistributionProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Local engagement-history keyed by userId, used by `updateEngagement`.
  const [engagementByUser, setEngagementByUser] = useState<Record<string, Record<string, number>>>({});

  const refreshInflight = useRef<boolean>(false);

  // ── The "N new posts" pill ────────────────────────────────────────────────
  // `servedAt` is the server's clock when it built the batch on screen; the
  // Social page polls `GET /feed/new?since=<servedAt>` (every 2 minutes and
  // whenever the feed comes back into view) and the pill's tap refreshes with
  // the same `since`, which puts those posts first. A ref, not state: nothing
  // renders from it, and the poll must read the latest value.
  const servedAtRef = useRef<number | null>(null);
  const [newPosts, setNewPosts] = useState<NewPostsSummary>(NO_NEW_POSTS);
  const newPostsInflight = useRef<boolean>(false);

  const refreshPosts = useCallback(async (opts: RefreshOptions = {}): Promise<boolean> => {
    if (refreshInflight.current) return false;
    refreshInflight.current = true;
    const startedAt = Date.now();
    if (posts.length === 0) setIsLoading(true);
    else setIsRefreshing(true);
    setError(null);
    try {
      const page: PostPage = await fetchFeed({
        limit: PAGE_SIZE,
        ...(opts.since !== undefined ? { since: opts.since } : {}),
      });
      // The old feed stays up until the indicator has been seen (see `minDurationMs`).
      const hold = (opts.minDurationMs ?? 0) - (Date.now() - startedAt);
      if (hold > 0) await delay(hold);
      // One server-built batch (followed → trending → random, ≤20, nothing
      // already seen; with `since`, the new posts ahead of all that). Keep its
      // order: shuffling or re-sorting here would scatter the phases.
      setPosts(page.posts);
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
      // A new batch starts a new count. A server that predates the pill sends
      // no `servedAt`, and then the pill simply never shows.
      servedAtRef.current = typeof page.servedAt === 'number' ? page.servedAt : null;
      setNewPosts(NO_NEW_POSTS);
      return true;
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load feed');
      setError(apiErr);
      return false;
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
      refreshInflight.current = false;
    }
  }, [posts.length]);

  const loadMore = useCallback(async () => {
    if (!hasMore || !cursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const page = await fetchFeed({ cursor, limit: PAGE_SIZE });
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        // Shuffle only the newly-appended page — already-visible posts keep
        // their order so the list doesn't jump around while scrolling.
        return [...prev, ...shuffleFeedWindows(page.posts.filter((p) => !seen.has(p.id)))];
      });
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load more');
      setError(apiErr);
    } finally {
      setIsLoadingMore(false);
    }
  }, [cursor, hasMore, isLoadingMore]);

  // Initial load + reload-on-auth-change.
  useEffect(() => {
    void refreshPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  /**
   * One `GET /feed/new`. It only reports a count — the feed itself never moves
   * until the reader taps the pill. (Polling `/feed` instead, as this used to,
   * can't work: every call builds a different batch, so it would announce old
   * posts as "new".) The Social page decides when to call it.
   */
  const checkNewPosts = useCallback(async () => {
    const since = servedAtRef.current;
    if (!isAuthenticated || since === null) return;
    if (newPostsInflight.current || refreshInflight.current) return;
    newPostsInflight.current = true;
    try {
      const summary = await fetchNewPostsSummary(since);
      // A refresh that landed meanwhile served a newer batch: this answer is stale.
      if (servedAtRef.current !== since) return;
      const next = summary.count > 0 ? summary : NO_NEW_POSTS;
      setNewPosts((prev) => (sameSummary(prev, next) ? prev : next));
    } catch {
      /* a background check — the next one tries again */
    } finally {
      newPostsInflight.current = false;
    }
  }, [isAuthenticated]);

  const showNewPosts = useCallback(
    (opts: Pick<RefreshOptions, 'minDurationMs'> = {}) =>
      refreshPosts({ ...opts, ...(servedAtRef.current !== null ? { since: servedAtRef.current } : {}) }),
    [refreshPosts],
  );

  // A sign-in/out (or another account) starts over: the old batch's `since`
  // and count belong to the previous session.
  useEffect(() => {
    servedAtRef.current = null;
    setNewPosts(NO_NEW_POSTS);
  }, [isAuthenticated, user?.id]);

  // Trending — derived locally from the feed we already have.
  const trendingHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      const tags = p.hashtags && p.hashtags.length > 0 ? p.hashtags : extractHashtags(p.content);
      for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return [...counts.entries()]
      .filter(([, c]) => c >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([t]) => t);
  }, [posts]);

  const trendingKeywords = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      for (const w of extractKeywords(p.content)) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    return [...counts.entries()]
      .filter(([, c]) => c >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([w]) => w);
  }, [posts]);

  // CRUD —
  const addPost = useCallback(async (payload: Post | CreatePostPayload): Promise<Post | null> => {
    const isLegacyPost = typeof (payload as Post).timestamp === 'string';
    const body: CreatePostPayload = isLegacyPost
      ? {
          content: (payload as Post).content,
          media: Array.isArray((payload as Post).media)
            ? ((payload as Post).media as string[])
            : (payload as Post).media
            ? [(payload as Post).media as string]
            : undefined,
          mediaType: (payload as Post).mediaType,
          clubId: (payload as Post).clubId,
          threadId: (payload as Post).threadId,
          parentId: (payload as Post).parentId ?? undefined,
          isThreadHead: (payload as Post).isThreadHead,
          replyPermission: (payload as Post).replySettings?.permission,
          scheduledAt: (payload as Post).scheduledAt ?? undefined,
        }
      : (payload as CreatePostPayload);

    if (!body.content || body.content.trim().length === 0) {
      // The backend will also reject this, but bail early so we don't spam errors.
      console.warn('[PostDistributionContext] addPost called with empty content');
      return null;
    }
    try {
      const created = await createPost(body);
      // Scheduled posts aren't live yet — keep them out of the visible feed.
      // They'll surface automatically once due (the backend filters by time).
      if (!created.isScheduled) {
        setPosts((prev) => (prev.some((p) => p.id === created.id) ? prev : [created, ...prev]));
      }
      return created;
    } catch (err) {
      console.error('[PostDistributionContext] createPost failed:', err);
      return null;
    }
  }, []);

  const updatePost = useCallback((postId: string, updates: Partial<Post>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...updates } : p)));
  }, []);

  const deletePost = useCallback(async (postId: string) => {
    const snapshot = posts;
    setPosts((prev) => prev.filter((p) => p.id !== postId)); // optimistic
    try {
      await deletePostApi(postId);
    } catch (err) {
      console.error('[PostDistributionContext] deletePost failed; reverting:', err);
      setPosts(snapshot);
    }
  }, [posts]);

  // Lookups — kept identical-by-shape to the legacy implementation.
  const getPostsForUser = useCallback(
    (_userId: string): Post[] => posts.filter((p) => p.isThreadHead !== false && !p.clubId),
    [posts],
  );

  const getPersonalizedFeed = useCallback(
    (_userId: string): Post[] => posts.filter((p) => p.isThreadHead !== false && !p.clubId),
    [posts],
  );

  const getPostsByHashtag = useCallback(
    (hashtag: string): Post[] => {
      const tag = hashtag.replace(/^#/, '').toLowerCase();
      return posts
        .filter((p) => p.isThreadHead !== false && !p.clubId)
        .filter((p) => {
          const tags = p.hashtags && p.hashtags.length > 0 ? p.hashtags : extractHashtags(p.content);
          return tags.some((t) => t.toLowerCase().includes(tag));
        });
    },
    [posts],
  );

  const getPostsByKeyword = useCallback(
    (keyword: string): Post[] => {
      const k = keyword.toLowerCase();
      return posts
        .filter((p) => p.isThreadHead !== false && !p.clubId)
        .filter((p) => p.content.toLowerCase().includes(k));
    },
    [posts],
  );

  // Notifications are now created by the backend on like/repost/follow/etc.
  // This is kept as a no-op so any straggling caller doesn't crash.
  const notifyFollowers = useCallback((_post: Post, _authorId: string) => {
    /* backend handles notifications */
  }, []);

  // Profile + onboarding — derived from useAuth's user.
  const userProfile = useMemo<UserProfile | null>(() => {
    if (!user) return null;
    return {
      id: user.id,
      interests: user.interests ?? [],
      following: user.followingList ?? [],
      followers: [],
      engagementHistory: engagementByUser[user.id] ?? {},
      feedPreferences: {
        showFollowing: true,
        showTrending: true,
        showInterests: true,
        contentTypes: ['text', 'image', 'video', 'poll'],
      },
      onboardingCompleted: !!user.isOnboarded,
      createdAt: user.joinedDate,
    };
  }, [user, engagementByUser]);

  const setUserInterests = useCallback(
    (_interests: string[]) => {
      // Persisting interests now lives behind PATCH /users/me. Kept as a no-op
      // hook; the Settings page will call the API directly when wired.
    },
    [],
  );

  const followUser = useCallback(async (targetUserId: string) => {
    try {
      await followUserApi(targetUserId);
    } catch (err) {
      console.error('[PostDistributionContext] follow failed:', err);
    }
  }, []);

  const unfollowUser = useCallback(async (targetUserId: string) => {
    try {
      await unfollowUserApi(targetUserId);
    } catch (err) {
      console.error('[PostDistributionContext] unfollow failed:', err);
    }
  }, []);

  const updateEngagement = useCallback((userId: string, topic: string, score: number) => {
    setEngagementByUser((prev) => ({
      ...prev,
      [userId]: { ...(prev[userId] ?? {}), [topic]: (prev[userId]?.[topic] ?? 0) + score },
    }));
  }, []);

  const getSuggestedAccounts = useCallback((interests: string[]) => {
    return SUGGESTED_ACCOUNTS
      .filter((account) => interests.includes(account.category))
      .sort((a, b) => b.followers - a.followers)
      .slice(0, 8);
  }, []);

  const needsOnboarding = useCallback(
    (_userId: string): boolean => !!user && !user.isOnboarded,
    [user],
  );

  const initializeNewUser = useCallback(
    async (_userId: string, interests: string[], initialFollows: string[]) => {
      try {
        await completeOnboarding({ interests, follow: initialFollows });
      } catch (err) {
        console.error('[PostDistributionContext] onboarding failed:', err);
      }
    },
    [],
  );

  const markOnboardingComplete = useCallback((_userId: string) => {
    /* The backend marks the user onboarded as part of POST /auth/onboarding. */
  }, []);

  const resetOnboarding = useCallback((_userId: string) => {
    // No client-side onboarding flag exists anymore; this is a noop. We keep
    // the method so testing scripts (`window.resetOnboarding()`) don't break.
    console.log('[PostDistributionContext] resetOnboarding is a noop on the API-backed provider');
  }, []);

  return (
    <PostDistributionContext.Provider
      value={{
        posts,
        trendingHashtags,
        trendingKeywords,
        isLoading,
        isLoadingMore,
        isRefreshing,
        error,
        isOffline: isOfflineError(error),
        hasMore,
        refreshPosts,
        loadMore,
        newPosts,
        checkNewPosts,
        showNewPosts,
        addPost,
        updatePost,
        deletePost,
        getPostsForUser,
        getPostsByHashtag,
        getPostsByKeyword,
        notifyFollowers,
        userProfile,
        setUserInterests,
        followUser,
        unfollowUser,
        getPersonalizedFeed,
        updateEngagement,
        getSuggestedAccounts,
        initializeNewUser,
        needsOnboarding,
        markOnboardingComplete,
        resetOnboarding,
      }}
    >
      {children}
    </PostDistributionContext.Provider>
  );
}

export function usePostDistribution() {
  const context = useContext(PostDistributionContext);
  if (context === undefined) {
    throw new Error('usePostDistribution must be used within a PostDistributionProvider');
  }
  return context;
}

/**
 * Optional helper for places that already need server-side hashtag results
 * (rather than filtering the in-memory feed). Not part of the context.
 */
export async function fetchHashtagPostsRemote(hashtag: string, limit = 50): Promise<Post[]> {
  return fetchPostsByHashtag(hashtag, { limit });
}
