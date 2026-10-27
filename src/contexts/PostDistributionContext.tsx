import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Post } from '@/lib/index';
import {
  createPost,
  deletePostApi,
  fetchFeed,
  fetchPostsByHashtag,
  type CreatePostPayload,
  type PostPage,
} from '@/lib/api/posts';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { completeOnboarding } from '@/lib/api/auth';
import { useAuth } from '@/hooks/useAuth';
import { ApiError, isOfflineError } from '@/lib/apiClient';
import { feedImpressions, reelImpressions } from '@/lib/impressions';

/**
 * PostDistributionContext — backend-backed.
 *
 * The previous implementation kept the entire feed in memory + localStorage and
 * computed personalization client-side. The backend now owns:
 *   - social feed:       GET /api/v1/feed (one server-built feed per load)
 *   - hashtag feed:      GET /api/v1/posts/by-hashtag/:tag
 *   - post creation:     POST /api/v1/posts
 *   - post deletion:     DELETE /api/v1/posts/:id
 *   - follow / unfollow: POST | DELETE /api/v1/follows/:userId
 *   - onboarding:        POST /api/v1/auth/onboarding
 *
 * `posts` is ONE feed of at most 20 posts, built and ordered server-side
 * (followed-and-unseen first, then trending topics, then everyone else) with
 * `nextCursor: null`. There is no load-more and no background polling: the
 * user refreshes (`refreshPosts`) to get a brand-new feed, which replaces this
 * one. Posts they've already seen drop out server-side, so it brings
 * different posts.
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
  isRefreshing: boolean;
  error: ApiError | null;
  /** True when the last call failed because the API was unreachable. */
  isOffline: boolean;
  /** Load a brand-new feed, replacing the current one. */
  refreshPosts: () => Promise<void>;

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

/** The server builds at most this many posts per feed. */
const FEED_SIZE = 20;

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
  const { user } = useAuth();
  // Who the feed is built for (null: signed out).
  const viewerId = user?.id ?? null;
  const [posts, setPosts] = useState<Post[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Signed in, out, or as someone else: the feed held here was built for the
  // previous viewer (e.g. the signed-out one fetched while on /login). Drop it
  // in this same render, so no card mounts with it and reports it as seen by
  // the new viewer, and their feed loads from empty instead of under it.
  const [feedViewerId, setFeedViewerId] = useState<string | null>(viewerId);
  if (feedViewerId !== viewerId) {
    setFeedViewerId(viewerId);
    setPosts([]);
    setError(null);
    setIsRefreshing(false);
    setIsLoading(true);
  }

  // Local engagement-history keyed by userId, used by `updateEngagement`.
  const [engagementByUser, setEngagementByUser] = useState<Record<string, Record<string, number>>>({});

  // Bumped for each new viewer: a request made for the previous one is
  // ignored when it lands.
  const feedEpoch = useRef<number>(0);
  // The epoch of the feed request in flight, if any.
  const refreshInflight = useRef<number | null>(null);

  const refreshPosts = useCallback(async () => {
    const epoch = feedEpoch.current;
    if (refreshInflight.current === epoch) return;
    refreshInflight.current = epoch;
    if (posts.length === 0) setIsLoading(true);
    else setIsRefreshing(true);
    setError(null);
    try {
      // Kept in the server's order: its phases (followed → trending topics →
      // everyone else) are the point of the feed. `nextCursor` is always null.
      const page: PostPage = await fetchFeed({ limit: FEED_SIZE });
      if (epoch !== feedEpoch.current) return; // the previous viewer's feed
      // A new feed: its posts get reported again when they come on screen
      // (only posts already seen come back, when nothing unseen is left, and
      // reporting them again moves them to the back of that queue). Only its
      // own posts: cards elsewhere (profiles, search) keep reporting once.
      feedImpressions.forget(page.posts.map((p) => p.id));
      setPosts(page.posts);
    } catch (err) {
      if (epoch !== feedEpoch.current) return;
      const apiErr = err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load feed');
      setError(apiErr);
    } finally {
      if (epoch === feedEpoch.current) {
        setIsLoading(false);
        setIsRefreshing(false);
        refreshInflight.current = null;
        // A new viewer's feed is in (or failed): cards report again.
        feedImpressions.viewerReady();
      }
    }
  }, [posts.length]);

  // A new viewer: a feed request made for the previous one is dropped, and
  // cards hold their reports until the new viewer's feed is in (nothing on
  // screen before it is their view). Layout effect, so it's in place before
  // any card's observer can fire.
  const lastViewerId = useRef<string | null>(viewerId);
  useLayoutEffect(() => {
    if (lastViewerId.current === viewerId) return;
    lastViewerId.current = viewerId;
    feedEpoch.current += 1;
    feedImpressions.switchViewer();
    // Videos has no feed here to wait for, but a reel report still waiting
    // to retry was the previous viewer's: drop it before it goes out as the
    // new one's.
    reelImpressions.switchViewer();
    reelImpressions.viewerReady();
  }, [viewerId]);

  // Initial load, and a new feed for each new viewer.
  useEffect(() => {
    void refreshPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerId]);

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
    const epoch = feedEpoch.current;
    try {
      const created = await createPost(body);
      // Local echo, deliberately outside the server's 20: the viewer's own
      // post goes on top of the feed they're looking at as confirmation that
      // it was sent. The server never puts your own posts in the feed, so the
      // next refresh drops it (it stays on your profile).
      // Scheduled posts aren't live yet — keep them out of the visible feed.
      // They go live on their own once due (the backend filters by time).
      // Not into the next viewer's feed if the account changed meanwhile.
      if (!created.isScheduled && epoch === feedEpoch.current) {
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
    const epoch = feedEpoch.current;
    setPosts((prev) => prev.filter((p) => p.id !== postId)); // optimistic
    try {
      await deletePostApi(postId);
    } catch (err) {
      console.error('[PostDistributionContext] deletePost failed; reverting:', err);
      // Never put the previous viewer's feed back.
      if (epoch === feedEpoch.current) setPosts(snapshot);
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
        isRefreshing,
        error,
        isOffline: isOfflineError(error),
        refreshPosts,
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
