import { useCallback, useEffect, useRef, useState } from 'react';
import { User, Post } from '@/lib/index';
import { fetchUserProfile, ProfileResponse } from '@/lib/api/users';
import { fetchPostsByUser } from '@/lib/api/posts';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { adaptApiUser } from '@/hooks/useAuth';
import { requestAuthPrompt } from '@/contexts/AuthGateContext';

const PAGE_LIMIT = 20;

export interface ProfileData {
  /** Adapted legacy User ready for the existing profile UI. */
  profileUser: User | null;
  profileLoading: boolean;
  profileError: string | null;

  /**
   * This profile's owner has blocked the viewer. The API only returns an
   * id/name/username stub, so the page must render nothing but the notice.
   */
  hasBlockedYou: boolean;
  /** Private account the viewer doesn't follow — show the private-account state. */
  isLocked: boolean;

  /** Cursor-paginated post feed for this profile. */
  posts: Post[];
  postsLoading: boolean;
  postsError: string | null;
  hasMorePosts: boolean;
  loadMorePosts: () => void;

  /** Follow state (optimistic). */
  isFollowing: boolean;
  followersCount: number;
  handleFollow: () => void;
  followPending: boolean;
}

/**
 * Loads a public profile by username from the backend and manages:
 *   - cursor-paginated post feed
 *   - optimistic follow / unfollow with instant counter update
 *
 * Pass `currentUser` from `useAuth()` so follow state is derived from live
 * auth data rather than a stale localStorage scan.
 */
export function useProfileData(username: string | undefined, currentUser: User | null): ProfileData {
  const [profileUser, setProfileUser] = useState<User | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [posts, setPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMorePosts, setHasMorePosts] = useState(false);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followPending, setFollowPending] = useState(false);

  const [hasBlockedYou, setHasBlockedYou] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  // Cancel stale loads when username changes.
  const reqId = useRef(0);

  // ── Profile load ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!username) return;
    const myReq = ++reqId.current;
    setProfileLoading(true);
    setProfileError(null);
    setProfileUser(null);
    setPosts([]);
    setCursor(null);
    setHasMorePosts(false);
    setHasBlockedYou(false);
    setIsLocked(false);

    fetchUserProfile(username)
      .then((res: ProfileResponse) => {
        if (reqId.current !== myReq) return;
        const adapted = adaptApiUser(res.user);
        setProfileUser(adapted);
        setHasBlockedYou(res.hasBlockedYou);
        setIsLocked(res.isLocked);
        setFollowersCount(adapted.followers ?? 0);
        // Derive follow state from the logged-in user's followingList.
        setIsFollowing(!!currentUser?.followingList?.includes(adapted.id));
      })
      .catch((e: Error) => {
        if (reqId.current !== myReq) return;
        setProfileError(e.message || 'Failed to load profile');
      })
      .finally(() => {
        if (reqId.current === myReq) setProfileLoading(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  // Re-derive isFollowing if the auth user's followingList changes.
  useEffect(() => {
    if (!profileUser) return;
    setIsFollowing(!!currentUser?.followingList?.includes(profileUser.id));
  }, [currentUser?.followingList, profileUser]);

  // ── First page of posts (fires once profileUser is known) ──────────────────
  useEffect(() => {
    // Blocked / locked profiles serve no posts — don't bother asking.
    if (!profileUser?.id || hasBlockedYou || isLocked) return;
    const myReq = reqId.current;
    setPostsLoading(true);
    setPostsError(null);

    fetchPostsByUser(profileUser.id, { limit: PAGE_LIMIT })
      .then((page) => {
        if (reqId.current !== myReq) return;
        setPosts(page.posts);
        setCursor(page.nextCursor);
        setHasMorePosts(!!page.nextCursor);
      })
      .catch((e: Error) => {
        if (reqId.current !== myReq) return;
        setPostsError(e.message || 'Failed to load posts');
      })
      .finally(() => {
        if (reqId.current === myReq) setPostsLoading(false);
      });
  }, [profileUser?.id, hasBlockedYou, isLocked]);

  // ── Pagination ─────────────────────────────────────────────────────────────
  const loadingMoreRef = useRef(false);

  const loadMorePosts = useCallback(() => {
    if (!profileUser?.id || !cursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setPostsLoading(true);

    fetchPostsByUser(profileUser.id, { cursor, limit: PAGE_LIMIT })
      .then((page) => {
        setPosts((prev) => [...prev, ...page.posts]);
        setCursor(page.nextCursor);
        setHasMorePosts(!!page.nextCursor);
      })
      .catch((e: Error) => setPostsError(e.message))
      .finally(() => {
        loadingMoreRef.current = false;
        setPostsLoading(false);
      });
  }, [profileUser?.id, cursor]);

  // Listen for post deletions from anywhere in the app (MeatballMenu fires
  // `lokips-post-deleted` after a successful API delete) and drop the row
  // locally so the profile feed doesn't show stale rows.
  useEffect(() => {
    const onDeleted = (e: Event) => {
      const detail = (e as CustomEvent<{ postId: string }>).detail;
      if (!detail?.postId) return;
      setPosts((prev) => prev.filter((p) => p.id !== detail.postId));
    };
    window.addEventListener('lokips-post-deleted', onDeleted);
    return () => window.removeEventListener('lokips-post-deleted', onDeleted);
  }, []);

  // ── Follow / Unfollow ──────────────────────────────────────────────────────
  const handleFollow = useCallback(() => {
    // Profiles are public since 2026-10-11, so a signed-out visitor can reach
    // the Follow button. Ask for an account rather than returning silently —
    // a dead button reads as a broken one.
    if (!currentUser) {
      requestAuthPrompt('follow people');
      return;
    }
    if (!profileUser || followPending) return;
    const next = !isFollowing;

    // Optimistic update.
    setIsFollowing(next);
    setFollowersCount((c) => Math.max(0, next ? c + 1 : c - 1));
    setFollowPending(true);

    const call = next
      ? followUserApi(profileUser.id)
      : unfollowUserApi(profileUser.id);

    call
      .catch(() => {
        // Roll back on failure.
        setIsFollowing(!next);
        setFollowersCount((c) => Math.max(0, next ? c - 1 : c + 1));
      })
      .finally(() => setFollowPending(false));
  }, [currentUser, profileUser, isFollowing, followPending]);

  // For the signed-in user's OWN profile, prefer the live auth user so profile
  // edits (name, avatar, bio, open-to-work / hiring) and the avatar ring/badge
  // reflect instantly instead of showing the once-fetched, now-stale copy.
  const effectiveProfileUser =
    profileUser && currentUser && profileUser.id === currentUser.id
      ? ({ ...profileUser, ...currentUser } as User)
      : profileUser;

  return {
    profileUser: effectiveProfileUser,
    profileLoading,
    profileError,
    hasBlockedYou,
    isLocked,
    posts,
    postsLoading,
    postsError,
    hasMorePosts,
    loadMorePosts,
    isFollowing,
    followersCount,
    handleFollow,
    followPending,
  };
}
