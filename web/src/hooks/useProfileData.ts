import { useCallback, useEffect, useRef, useState } from 'react';
import { User, Post } from '@/lib/index';
import { fetchUserProfile, ProfileResponse } from '@/lib/api/users';
import { fetchPostsByUser } from '@/lib/api/posts';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { adaptApiUser } from '@/hooks/useAuth';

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

  /** Follow state: the server's viewer-relative answer, kept current. */
  isFollowing: boolean;
  /** A follow request to this private account is waiting — "Requested". */
  isRequested: boolean;
  followersCount: number;
  /** Follow / unfollow, or withdraw a pending request. */
  handleFollow: () => void;
  followPending: boolean;
}

/**
 * Loads a public profile by username from the backend and manages:
 *   - cursor-paginated post feed
 *   - follow / unfollow / follow requests (P-k)
 *
 * Follow state comes from the server's viewer-relative `isFollowing` /
 * `isFollowRequested` when the profile response carries them, else from the
 * signed-in user's `followingList` (`currentUser` from `useAuth()`). It used
 * to come ONLY from that list, which went stale after a follow: a refreshed
 * profile read "Follow" for someone just followed (B7).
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
  const [isRequested, setIsRequested] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followPending, setFollowPending] = useState(false);
  // Whether the viewer's followingList had this profile when last looked at —
  // only a CHANGE of that membership (a follow made elsewhere, or /auth/me
  // catching up) may move the button; the list's first reading must not
  // override the server's answer.
  const listedRef = useRef<boolean | null>(null);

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
    setIsRequested(false);
    listedRef.current = null;

    fetchUserProfile(username)
      .then((res: ProfileResponse) => {
        if (reqId.current !== myReq) return;
        const adapted = adaptApiUser(res.user);
        setProfileUser(adapted);
        setHasBlockedYou(res.hasBlockedYou);
        setIsLocked(res.isLocked);
        setFollowersCount(adapted.followers ?? 0);
        // The server's answer when it gives one; older servers don't, and
        // then the logged-in user's followingList is all there is.
        setIsFollowing(res.isFollowing ?? !!currentUser?.followingList?.includes(adapted.id));
        setIsRequested(!!res.isFollowRequested);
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

  // Follow this profile through changes to the viewer's followingList — a
  // follow / unfollow made on another screen, or /auth/me replacing a stale
  // cached list. Only a change counts: re-reading an unchanged (possibly
  // stale) list used to flip a correct "Following" back to "Follow".
  useEffect(() => {
    if (!profileUser) return;
    const listed = !!currentUser?.followingList?.includes(profileUser.id);
    if (listedRef.current !== null && listedRef.current !== listed) {
      setIsFollowing(listed);
      if (listed) setIsRequested(false);
    }
    listedRef.current = listed;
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
  // The button flips at once; the follower COUNT is the server's (`followers`
  // in the response), so a repeated follow can't add the viewer twice. Only an
  // older server without that field gets a local ±1, and only for a real
  // change. A private account answers with a pending request: "Requested",
  // no +1; tapping it again withdraws the request.
  const handleFollow = useCallback(() => {
    if (!currentUser || !profileUser || followPending) return;
    const id = profileUser.id;
    const wasFollowing = isFollowing;
    const wasRequested = isRequested;
    setFollowPending(true);

    if (wasFollowing || wasRequested) {
      setIsFollowing(false);
      setIsRequested(false);
      unfollowUserApi(id)
        .then(({ followers }) => {
          if (typeof followers === 'number') setFollowersCount(followers);
          else if (wasFollowing) setFollowersCount((c) => Math.max(0, c - 1));
        })
        .catch(() => {
          setIsFollowing(wasFollowing);
          setIsRequested(wasRequested);
        })
        .finally(() => setFollowPending(false));
      return;
    }

    const looksPrivate = !!profileUser.isPrivate || isLocked;
    if (looksPrivate) setIsRequested(true);
    else setIsFollowing(true);
    followUserApi(id)
      .then((r) => {
        setIsFollowing(r.isFollowing);
        setIsRequested(r.pending);
        if (typeof r.followers === 'number') setFollowersCount(r.followers);
        else if (r.isFollowing) setFollowersCount((c) => c + 1);
      })
      .catch(() => {
        setIsFollowing(false);
        setIsRequested(false);
      })
      .finally(() => setFollowPending(false));
  }, [currentUser, profileUser, isFollowing, isRequested, isLocked, followPending]);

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
    isRequested,
    followersCount,
    handleFollow,
    followPending,
  };
}
