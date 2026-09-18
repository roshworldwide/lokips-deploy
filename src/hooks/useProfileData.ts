import { useCallback, useEffect, useRef, useState } from 'react';
import { User, Post } from '@/lib/index';
import { fetchUserProfile, ProfileResponse } from '@/lib/api/users';
import { fetchPostsByUser } from '@/lib/api/posts';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { adaptApiUser } from '@/hooks/useAuth';

const PAGE_LIMIT = 20;

export interface ProfileData {
  profileUser: User | null;
  profileLoading: boolean;
  profileError: string | null;

  hasBlockedYou: boolean;
  isLocked: boolean;

  posts: Post[];
  postsLoading: boolean;
  postsError: string | null;
  hasMorePosts: boolean;
  loadMorePosts: () => void;

  isFollowing: boolean;
  followersCount: number;
  handleFollow: () => void;
  followPending: boolean;
}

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

  const reqId = useRef(0);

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

  useEffect(() => {
    if (!profileUser) return;
    setIsFollowing(!!currentUser?.followingList?.includes(profileUser.id));
  }, [currentUser?.followingList, profileUser]);

  useEffect(() => {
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

  useEffect(() => {
    const onDeleted = (e: Event) => {
      const detail = (e as CustomEvent<{ postId: string }>).detail;
      if (!detail?.postId) return;
      setPosts((prev) => prev.filter((p) => p.id !== detail.postId));
    };
    window.addEventListener('lokips-post-deleted', onDeleted);
    return () => window.removeEventListener('lokips-post-deleted', onDeleted);
  }, []);

  const handleFollow = useCallback(() => {
    if (!currentUser || !profileUser || followPending) return;
    const next = !isFollowing;

    setIsFollowing(next);
    setFollowersCount((c) => Math.max(0, next ? c + 1 : c - 1));
    setFollowPending(true);

    const call = next
      ? followUserApi(profileUser.id)
      : unfollowUserApi(profileUser.id);

    call
      .catch(() => {
        setIsFollowing(!next);
        setFollowersCount((c) => Math.max(0, next ? c - 1 : c + 1));
      })
      .finally(() => setFollowPending(false));
  }, [currentUser, profileUser, isFollowing, followPending]);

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
