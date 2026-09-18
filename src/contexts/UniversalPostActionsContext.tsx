import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import {
  likePost,
  unlikePost,
  savePost,
  unsavePost,
  repostPost,
  unrepostPost,
} from '@/lib/api/posts';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';
import type { Post } from '@/lib/index';

interface UniversalPostInteraction {
  postId: string;
  isLiked: boolean;
  isReposted: boolean;
  isSaved: boolean;
  likesCount: number;
  repostsCount: number;
  sharesCount: number;
  repliesCount: number;
}

interface CountState {
  likesCount: number;
  repostsCount: number;
  sharesCount: number;
  repliesCount: number;
}

interface ViewerState {
  isLiked: boolean;
  isReposted: boolean;
  isSaved: boolean;
}

interface UniversalPostActionsContextType {
  getPostInteraction: (postId: string) => UniversalPostInteraction;
  hydratePost: (post: Post) => void;
  bumpReplyCount: (postId: string, delta: number) => void;
  raiseReplyCountTo: (postId: string, min: number) => void;
  toggleLike: (postId: string, currentCount: number, postData?: Post | null) => Promise<void> | void;
  toggleRepost: (postId: string, currentCount: number, postData?: Post | null) => Promise<void> | void;
  toggleSave: (postId: string, postData?: Post | null) => Promise<void> | void;
  updateReplyCount: (postId: string, count: number) => void;
  updateShareCount: (postId: string, count: number) => void;
  isPostLiked: (postId: string) => boolean;
  isPostReposted: (postId: string) => boolean;
  isPostSaved: (postId: string) => boolean;
}

const UniversalPostActionsContext = createContext<UniversalPostActionsContextType | undefined>(undefined);

const ZERO_COUNTS: CountState = {
  likesCount: 0,
  repostsCount: 0,
  sharesCount: 0,
  repliesCount: 0,
};
const ZERO_VIEWER: ViewerState = { isLiked: false, isReposted: false, isSaved: false };

export function UniversalPostActionsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [counts, setCounts] = useState<Record<string, CountState>>({});
  const [viewer, setViewer] = useState<Record<string, ViewerState>>({});

  const hydratedRef = useRef<Set<string>>(new Set());
  const serverCountsRef = useRef<Record<string, CountState>>({});

  useEffect(() => {
    setViewer({});
    hydratedRef.current = new Set();
    serverCountsRef.current = {};
  }, [user?.id]);

  const hydratePost = useCallback((post: Post) => {
    if (!post?.id) return;
    const incoming: CountState = {
      likesCount: post.likes ?? 0,
      repostsCount: post.reposts ?? 0,
      sharesCount: post.shares ?? 0,
      repliesCount: post.comments ?? 0,
    };

    const firstTime = !hydratedRef.current.has(post.id);
    if (firstTime) {
      hydratedRef.current.add(post.id);
      serverCountsRef.current[post.id] = incoming;
      setCounts((prev) => ({ ...prev, [post.id]: incoming }));
      setViewer((prev) => ({
        ...prev,
        [post.id]: {
          isLiked: !!post.isLiked,
          isReposted: !!post.isReposted,
          isSaved: !!post.isSaved,
        },
      }));
      return;
    }

    const prevServer = serverCountsRef.current[post.id];
    if (!prevServer) {
      serverCountsRef.current[post.id] = incoming;
      return;
    }
    const delta: CountState = {
      likesCount: incoming.likesCount - prevServer.likesCount,
      repostsCount: incoming.repostsCount - prevServer.repostsCount,
      sharesCount: incoming.sharesCount - prevServer.sharesCount,
      repliesCount: incoming.repliesCount - prevServer.repliesCount,
    };
    serverCountsRef.current[post.id] = incoming;
    if (
      delta.likesCount === 0 &&
      delta.repostsCount === 0 &&
      delta.sharesCount === 0 &&
      delta.repliesCount === 0
    ) {
      return;
    }
    setCounts((prev) => {
      const cur = prev[post.id] ?? ZERO_COUNTS;
      return {
        ...prev,
        [post.id]: {
          likesCount: Math.max(0, cur.likesCount + delta.likesCount),
          repostsCount: Math.max(0, cur.repostsCount + delta.repostsCount),
          sharesCount: Math.max(0, cur.sharesCount + delta.sharesCount),
          repliesCount: Math.max(0, cur.repliesCount + delta.repliesCount),
        },
      };
    });
  }, []);

  const getPostInteraction = useCallback(
    (postId: string): UniversalPostInteraction => {
      const c = counts[postId] ?? ZERO_COUNTS;
      const v = viewer[postId] ?? ZERO_VIEWER;
      return {
        postId,
        isLiked: v.isLiked,
        isReposted: v.isReposted,
        isSaved: v.isSaved,
        likesCount: c.likesCount,
        repostsCount: c.repostsCount,
        sharesCount: c.sharesCount,
        repliesCount: c.repliesCount,
      };
    },
    [counts, viewer],
  );

  const requireUser = useCallback((): boolean => {
    if (!user) {
      toast({
        title: 'Sign in required',
        description: 'You need to be signed in to interact with posts.',
        variant: 'destructive',
      });
      return false;
    }
    return true;
  }, [user, toast]);

  const toggleLike = useCallback(
    async (postId: string, currentCount: number, postData?: Post | null): Promise<void> => {
      if (!requireUser()) return;
      if (postData) hydratePost(postData);
      else if (!hydratedRef.current.has(postId)) {
        hydratedRef.current.add(postId);
        setCounts((p) => ({ ...p, [postId]: { ...ZERO_COUNTS, ...p[postId], likesCount: currentCount } }));
        setViewer((p) => ({ ...p, [postId]: { ...ZERO_VIEWER, ...p[postId] } }));
      }

      const before = viewer[postId] ?? ZERO_VIEWER;
      const wasLiked = before.isLiked;
      const optimisticDelta = wasLiked ? -1 : 1;

      setViewer((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_VIEWER), isLiked: !wasLiked } }));
      setCounts((p) => {
        const cur = p[postId] ?? { ...ZERO_COUNTS, likesCount: currentCount };
        return { ...p, [postId]: { ...cur, likesCount: Math.max(0, cur.likesCount + optimisticDelta) } };
      });

      try {
        if (wasLiked) await unlikePost(postId);
        else await likePost(postId);
      } catch (err) {
        setViewer((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_VIEWER), isLiked: wasLiked } }));
        setCounts((p) => {
          const cur = p[postId] ?? ZERO_COUNTS;
          return { ...p, [postId]: { ...cur, likesCount: Math.max(0, cur.likesCount - optimisticDelta) } };
        });
        toast({
          title: wasLiked ? 'Could not unlike' : 'Could not like',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [hydratePost, requireUser, toast, viewer],
  );

  const toggleRepost = useCallback(
    async (postId: string, currentCount: number, postData?: Post | null): Promise<void> => {
      if (!requireUser()) return;
      if (postData) hydratePost(postData);
      else if (!hydratedRef.current.has(postId)) {
        hydratedRef.current.add(postId);
        setCounts((p) => ({ ...p, [postId]: { ...ZERO_COUNTS, ...p[postId], repostsCount: currentCount } }));
        setViewer((p) => ({ ...p, [postId]: { ...ZERO_VIEWER, ...p[postId] } }));
      }

      const before = viewer[postId] ?? ZERO_VIEWER;
      const wasReposted = before.isReposted;
      const optimisticDelta = wasReposted ? -1 : 1;

      setViewer((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_VIEWER), isReposted: !wasReposted } }));
      setCounts((p) => {
        const cur = p[postId] ?? { ...ZERO_COUNTS, repostsCount: currentCount };
        return { ...p, [postId]: { ...cur, repostsCount: Math.max(0, cur.repostsCount + optimisticDelta) } };
      });

      try {
        if (wasReposted) await unrepostPost(postId);
        else await repostPost(postId);
      } catch (err) {
        setViewer((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_VIEWER), isReposted: wasReposted } }));
        setCounts((p) => {
          const cur = p[postId] ?? ZERO_COUNTS;
          return { ...p, [postId]: { ...cur, repostsCount: Math.max(0, cur.repostsCount - optimisticDelta) } };
        });
        toast({
          title: wasReposted ? 'Could not undo repost' : 'Could not repost',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [hydratePost, requireUser, toast, viewer],
  );

  const toggleSave = useCallback(
    async (postId: string, postData?: Post | null): Promise<void> => {
      if (!requireUser()) return;
      if (postData) hydratePost(postData);
      else if (!hydratedRef.current.has(postId)) {
        hydratedRef.current.add(postId);
        setViewer((p) => ({ ...p, [postId]: { ...ZERO_VIEWER, ...p[postId] } }));
      }

      const before = viewer[postId] ?? ZERO_VIEWER;
      const wasSaved = before.isSaved;

      setViewer((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_VIEWER), isSaved: !wasSaved } }));

      try {
        if (wasSaved) await unsavePost(postId);
        else await savePost(postId);
      } catch (err) {
        setViewer((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_VIEWER), isSaved: wasSaved } }));
        const isAuthError = err instanceof ApiError && err.status === 401;
        toast({
          title: isAuthError ? 'Sign in required' : wasSaved ? 'Could not unsave' : 'Could not save',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [hydratePost, requireUser, toast, viewer],
  );

  const updateReplyCount = useCallback((postId: string, count: number) => {
    setCounts((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_COUNTS), repliesCount: Math.max(0, count) } }));
  }, []);

  const bumpReplyCount = useCallback((postId: string, delta: number) => {
    if (!delta) return;
    setCounts((p) => {
      const cur = p[postId] ?? ZERO_COUNTS;
      return { ...p, [postId]: { ...cur, repliesCount: Math.max(0, cur.repliesCount + delta) } };
    });
    const server = serverCountsRef.current[postId];
    if (server) {
      serverCountsRef.current[postId] = {
        ...server,
        repliesCount: Math.max(0, server.repliesCount + delta),
      };
    }
  }, []);

  const updateShareCount = useCallback((postId: string, count: number) => {
    setCounts((p) => ({ ...p, [postId]: { ...(p[postId] ?? ZERO_COUNTS), sharesCount: count } }));
  }, []);

  const raiseReplyCountTo = useCallback((postId: string, min: number) => {
    const server = serverCountsRef.current[postId];
    if (server && server.repliesCount < min) {
      serverCountsRef.current[postId] = { ...server, repliesCount: min };
    }
    setCounts((p) => {
      const cur = p[postId] ?? ZERO_COUNTS;
      if (cur.repliesCount >= min) return p;
      return { ...p, [postId]: { ...cur, repliesCount: min } };
    });
  }, []);

  const isPostLiked = useCallback((postId: string) => (viewer[postId] ?? ZERO_VIEWER).isLiked, [viewer]);
  const isPostReposted = useCallback((postId: string) => (viewer[postId] ?? ZERO_VIEWER).isReposted, [viewer]);
  const isPostSaved = useCallback((postId: string) => (viewer[postId] ?? ZERO_VIEWER).isSaved, [viewer]);

  const value: UniversalPostActionsContextType = {
    getPostInteraction,
    hydratePost,
    bumpReplyCount,
    raiseReplyCountTo,
    toggleLike,
    toggleRepost,
    toggleSave,
    updateReplyCount,
    updateShareCount,
    isPostLiked,
    isPostReposted,
    isPostSaved,
  };

  return (
    <UniversalPostActionsContext.Provider value={value}>
      {children}
    </UniversalPostActionsContext.Provider>
  );
}

export function useUniversalPostActions() {
  const context = useContext(UniversalPostActionsContext);
  if (context === undefined) {
    throw new Error('useUniversalPostActions must be used within a UniversalPostActionsProvider');
  }
  return context;
}
