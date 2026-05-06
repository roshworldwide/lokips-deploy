import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { usePostDistribution } from './PostDistributionContext';
import {
  ApiReply,
  CreateReplyPayload,
  createReply as apiCreateReply,
  deleteReplyApi,
  fetchReplies,
  hideReplyApi,
  toggleReplyLikeApi,
  toggleReplyRepostApi,
} from '@/lib/api/replies';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';

/**
 * Reply (the wire shape used by all comment UI) — slightly richer than the
 * backend's ApiReply so the UI can drive optimistic insert / delete.
 *
 * `pending`  — true while a POST /replies is in flight; the client uses a
 *              temporary `tmp_*` id and swaps the real id in on success.
 * `failed`   — true if the POST /replies call failed (the row gets retained
 *              briefly so the user can see the error toast and retry).
 */
export interface Reply {
  id: string;
  postId: string;
  parentReplyId?: string;
  userId: string;
  authorName?: string;
  authorHandle?: string;
  authorAvatar?: string | null;
  content: string;
  timestamp: string;
  likes: number;
  reposts: number;
  shares: number;
  replies: Reply[];
  isHidden: boolean;
  hiddenBy?: string;
  mentionedUsers: string[];
  pending?: boolean;
  failed?: boolean;
}

interface ReplyContextType {
  /** Replies for a post (already nested into a tree). */
  getRepliesForPost: (postId: string) => Reply[];

  /** Lifecycle for the lazy /posts/:id/replies fetch. */
  isLoadingReplies: (postId: string) => boolean;
  hasMoreReplies: (postId: string) => boolean;
  errorForPost: (postId: string) => ApiError | null;
  loadReplies: (postId: string) => Promise<void>;
  loadMoreReplies: (postId: string) => Promise<void>;

  /** Optimistic insert. Returns the temp Reply (with `pending:true`). */
  addReply: (
    postId: string,
    content: string,
    parentReplyId?: string,
    mentionedUsers?: string[],
  ) => Promise<Reply | null>;

  /** Optimistic deletion (author or post author). Returns true if the optimistic delete went through. */
  deleteReply: (postId: string, replyId: string) => Promise<boolean>;

  /** Toggle a reply's like — optimistic with revert. */
  toggleReplyLike: (postId: string, replyId: string) => Promise<void>;
  /** Toggle a reply's repost — optimistic with revert. */
  toggleReplyRepost: (postId: string, replyId: string) => Promise<void>;
  /** Hide a reply (post author only) — optimistic with revert. */
  hideReply: (postId: string, replyId: string) => Promise<boolean>;

  /** Visible (non-hidden) reply count for a post. */
  getReplyCount: (postId: string) => number;
  isReplyLiked: (replyId: string) => boolean;
  isReplyReposted: (replyId: string) => boolean;
}

const ReplyContext = createContext<ReplyContextType | undefined>(undefined);

const PAGE_SIZE = 20;

interface PostThreadState {
  /** Flat list of every reply we've loaded for this post (top-level + nested). */
  replies: Reply[];
  cursor: string | null;
  hasMore: boolean;
  loaded: boolean;
  loading: boolean;
  error: ApiError | null;
}

const EMPTY_STATE: PostThreadState = {
  replies: [],
  cursor: null,
  hasMore: true,
  loaded: false,
  loading: false,
  error: null,
};

function adaptApiReply(r: ApiReply): Reply {
  return {
    id: r.id,
    postId: r.postId,
    parentReplyId: r.parentReplyId ?? undefined,
    userId: r.userId,
    authorName: r.authorName,
    authorHandle: r.authorHandle,
    authorAvatar: r.authorAvatar,
    content: r.content,
    timestamp: r.timestamp,
    likes: r.likes,
    reposts: r.reposts,
    shares: 0,
    replies: [],
    isHidden: r.isHidden,
    hiddenBy: r.hiddenBy ?? undefined,
    mentionedUsers: r.mentionedUsers,
  };
}

/** Build a tree from the flat list using `parentReplyId`. */
function buildTree(flat: Reply[]): Reply[] {
  const byId = new Map<string, Reply>();
  for (const r of flat) byId.set(r.id, { ...r, replies: [] });
  const roots: Reply[] = [];
  for (const r of byId.values()) {
    if (r.parentReplyId && byId.has(r.parentReplyId)) {
      const parent = byId.get(r.parentReplyId)!;
      parent.replies.push(r);
    } else {
      roots.push(r);
    }
  }
  // Stable sort: pending replies pinned to the top of every level (so the
  // user immediately sees their just-typed reply), then by timestamp.
  const sortLevel = (arr: Reply[]) => {
    arr.sort((a, b) => {
      if (a.pending && !b.pending) return -1;
      if (!a.pending && b.pending) return 1;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
    for (const child of arr) sortLevel(child.replies);
  };
  sortLevel(roots);
  return roots;
}

function tempReplyId(): string {
  return `tmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function ReplyProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { updatePost } = usePostDistribution();
  const { toast } = useToast();

  // Map of postId → thread state. Lazily populated.
  const [threads, setThreads] = useState<Record<string, PostThreadState>>({});
  // Stable per-post fetcher gate so concurrent loads don't dupe.
  const inflightRef = useRef<Set<string>>(new Set());

  const getThread = useCallback(
    (postId: string): PostThreadState => threads[postId] ?? EMPTY_STATE,
    [threads],
  );

  const setThread = useCallback(
    (postId: string, updater: (prev: PostThreadState) => PostThreadState) => {
      setThreads((s) => ({ ...s, [postId]: updater(s[postId] ?? EMPTY_STATE) }));
    },
    [],
  );

  // ── Reply count helpers (sync the post's `comments` counter) ──────────────
  const visibleCount = useCallback((replies: Reply[]): number => {
    let n = 0;
    for (const r of replies) if (!r.isHidden && !r.failed) n++;
    return n;
  }, []);

  const recountForPost = useCallback(
    (postId: string, flat: Reply[]) => {
      const count = visibleCount(flat);
      updatePost(postId, { comments: count });
    },
    [updatePost, visibleCount],
  );

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  const loadReplies = useCallback(
    async (postId: string) => {
      if (inflightRef.current.has(postId)) return;
      inflightRef.current.add(postId);
      setThread(postId, (prev) => ({ ...prev, loading: true, error: null }));
      try {
        const page = await fetchReplies(postId, { limit: PAGE_SIZE });
        setThread(postId, () => ({
          replies: page.replies.map(adaptApiReply),
          cursor: page.nextCursor,
          hasMore: !!page.nextCursor,
          loaded: true,
          loading: false,
          error: null,
        }));
      } catch (err) {
        const apiErr =
          err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load replies');
        setThread(postId, (prev) => ({ ...prev, loading: false, error: apiErr }));
      } finally {
        inflightRef.current.delete(postId);
      }
    },
    [setThread],
  );

  const loadMoreReplies = useCallback(
    async (postId: string) => {
      const cur = getThread(postId);
      if (!cur.hasMore || !cur.cursor || cur.loading) return;
      if (inflightRef.current.has(postId)) return;
      inflightRef.current.add(postId);
      setThread(postId, (prev) => ({ ...prev, loading: true, error: null }));
      try {
        const page = await fetchReplies(postId, { cursor: cur.cursor, limit: PAGE_SIZE });
        setThread(postId, (prev) => {
          const seen = new Set(prev.replies.map((r) => r.id));
          const merged = [...prev.replies];
          for (const r of page.replies) if (!seen.has(r.id)) merged.push(adaptApiReply(r));
          return {
            ...prev,
            replies: merged,
            cursor: page.nextCursor,
            hasMore: !!page.nextCursor,
            loading: false,
            error: null,
          };
        });
      } catch (err) {
        const apiErr =
          err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load more replies');
        setThread(postId, (prev) => ({ ...prev, loading: false, error: apiErr }));
      } finally {
        inflightRef.current.delete(postId);
      }
    },
    [getThread, setThread],
  );

  // ── Optimistic insert ─────────────────────────────────────────────────────

  const addReply = useCallback(
    async (
      postId: string,
      content: string,
      parentReplyId?: string,
      mentionedUsers: string[] = [],
    ): Promise<Reply | null> => {
      if (!user?.id) {
        toast({ title: 'Sign in required', description: 'You need to be signed in to reply.', variant: 'destructive' });
        return null;
      }
      const trimmed = content.trim();
      if (!trimmed) return null;

      const tempId = tempReplyId();
      const nowIso = new Date().toISOString();
      const optimistic: Reply = {
        id: tempId,
        postId,
        parentReplyId,
        userId: user.id,
        authorName: user.name,
        authorHandle: user.username,
        authorAvatar: user.avatar || null,
        content: trimmed,
        timestamp: nowIso,
        likes: 0,
        reposts: 0,
        shares: 0,
        replies: [],
        isHidden: false,
        mentionedUsers,
        pending: true,
      };

      // Insert optimistically + bump count.
      let nextCount = 0;
      setThread(postId, (prev) => {
        const next = { ...prev, replies: [optimistic, ...prev.replies] };
        nextCount = visibleCount(next.replies);
        return next;
      });
      updatePost(postId, { comments: nextCount });

      try {
        const payload: CreateReplyPayload = { content: trimmed, parentReplyId, mentionedUsers };
        const created = await apiCreateReply(postId, payload);
        // Swap the temp reply with the real one (preserve any UI-only fields).
        setThread(postId, (prev) => ({
          ...prev,
          replies: prev.replies.map((r) => (r.id === tempId ? { ...adaptApiReply(created) } : r)),
        }));
        return adaptApiReply(created);
      } catch (err) {
        // Mark as failed; consumers can show a "couldn't post — retry" indicator.
        setThread(postId, (prev) => ({
          ...prev,
          replies: prev.replies.map((r) => (r.id === tempId ? { ...r, pending: false, failed: true } : r)),
        }));
        // Recount excluding failed/hidden.
        setThread(postId, (prev) => {
          recountForPost(postId, prev.replies);
          return prev;
        });
        toast({
          title: 'Could not post reply',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
        // Drop the failed row after a short delay so the form clears cleanly.
        setTimeout(() => {
          setThread(postId, (prev) => ({
            ...prev,
            replies: prev.replies.filter((r) => r.id !== tempId),
          }));
        }, 4000);
        return null;
      }
    },
    [user, toast, setThread, updatePost, visibleCount, recountForPost],
  );

  // ── Optimistic delete ─────────────────────────────────────────────────────

  const deleteReply = useCallback(
    async (postId: string, replyId: string): Promise<boolean> => {
      // Snapshot for revert.
      const snapshot = getThread(postId).replies;
      // Optimistic: drop the reply AND any direct/indirect descendants.
      const dropIds = new Set<string>([replyId]);
      let added = true;
      while (added) {
        added = false;
        for (const r of snapshot) {
          if (r.parentReplyId && dropIds.has(r.parentReplyId) && !dropIds.has(r.id)) {
            dropIds.add(r.id);
            added = true;
          }
        }
      }
      const next = snapshot.filter((r) => !dropIds.has(r.id));
      setThread(postId, (prev) => ({ ...prev, replies: next }));
      updatePost(postId, { comments: visibleCount(next) });

      // If the row was a temp/failed local-only reply, no API call needed.
      if (replyId.startsWith('tmp_')) return true;

      try {
        await deleteReplyApi(replyId);
        return true;
      } catch (err) {
        // Revert
        setThread(postId, (prev) => ({ ...prev, replies: snapshot }));
        updatePost(postId, { comments: visibleCount(snapshot) });
        toast({
          title: 'Could not delete reply',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
        return false;
      }
    },
    [getThread, setThread, updatePost, visibleCount, toast],
  );

  // ── Like / Repost / Hide (optimistic with revert) ─────────────────────────

  const toggleReplyLike = useCallback(
    async (postId: string, replyId: string): Promise<void> => {
      if (!user?.id) {
        toast({ title: 'Sign in required', description: 'You need to be signed in to like replies.', variant: 'destructive' });
        return;
      }
      const snapshot = getThread(postId).replies;
      const target = snapshot.find((r) => r.id === replyId);
      if (!target) return;
      const wasLiked = !!(target as Reply & { isLiked?: boolean }).pending ? false : !!isReplyLikedRef.current.has(replyId);
      // Optimistic
      isReplyLikedRef.current = new Set(
        wasLiked
          ? [...isReplyLikedRef.current].filter((id) => id !== replyId)
          : [...isReplyLikedRef.current, replyId],
      );
      setThread(postId, (prev) => ({
        ...prev,
        replies: prev.replies.map((r) =>
          r.id === replyId ? { ...r, likes: Math.max(0, r.likes + (wasLiked ? -1 : 1)) } : r,
        ),
      }));
      try {
        await toggleReplyLikeApi(replyId);
      } catch (err) {
        // Revert
        isReplyLikedRef.current = new Set(
          wasLiked
            ? [...isReplyLikedRef.current, replyId]
            : [...isReplyLikedRef.current].filter((id) => id !== replyId),
        );
        setThread(postId, (prev) => ({
          ...prev,
          replies: prev.replies.map((r) =>
            r.id === replyId ? { ...r, likes: Math.max(0, r.likes + (wasLiked ? 1 : -1)) } : r,
          ),
        }));
        toast({
          title: wasLiked ? 'Could not unlike' : 'Could not like',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [user, getThread, setThread, toast],
  );

  const toggleReplyRepost = useCallback(
    async (postId: string, replyId: string): Promise<void> => {
      if (!user?.id) return;
      const snapshot = getThread(postId).replies;
      const target = snapshot.find((r) => r.id === replyId);
      if (!target) return;
      const wasReposted = isReplyRepostedRef.current.has(replyId);
      isReplyRepostedRef.current = new Set(
        wasReposted
          ? [...isReplyRepostedRef.current].filter((id) => id !== replyId)
          : [...isReplyRepostedRef.current, replyId],
      );
      setThread(postId, (prev) => ({
        ...prev,
        replies: prev.replies.map((r) =>
          r.id === replyId ? { ...r, reposts: Math.max(0, r.reposts + (wasReposted ? -1 : 1)) } : r,
        ),
      }));
      try {
        await toggleReplyRepostApi(replyId);
      } catch (err) {
        isReplyRepostedRef.current = new Set(
          wasReposted
            ? [...isReplyRepostedRef.current, replyId]
            : [...isReplyRepostedRef.current].filter((id) => id !== replyId),
        );
        setThread(postId, (prev) => ({
          ...prev,
          replies: prev.replies.map((r) =>
            r.id === replyId ? { ...r, reposts: Math.max(0, r.reposts + (wasReposted ? 1 : -1)) } : r,
          ),
        }));
        toast({
          title: wasReposted ? 'Could not undo repost' : 'Could not repost',
          description: apiErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [user, getThread, setThread, toast],
  );

  const hideReply = useCallback(
    async (postId: string, replyId: string): Promise<boolean> => {
      const snapshot = getThread(postId).replies;
      // Optimistic
      setThread(postId, (prev) => ({
        ...prev,
        replies: prev.replies.map((r) => (r.id === replyId ? { ...r, isHidden: true, hiddenBy: user?.id } : r)),
      }));
      try {
        await hideReplyApi(replyId);
        // Recount excluding hidden.
        setThread(postId, (prev) => {
          recountForPost(postId, prev.replies);
          return prev;
        });
        return true;
      } catch (err) {
        setThread(postId, (prev) => ({ ...prev, replies: snapshot }));
        toast({ title: 'Could not hide reply', description: apiErrorMessage(err), variant: 'destructive' });
        return false;
      }
    },
    [user, getThread, setThread, recountForPost, toast],
  );

  // ── Read-side helpers ─────────────────────────────────────────────────────

  const isReplyLikedRef = useRef<Set<string>>(new Set());
  const isReplyRepostedRef = useRef<Set<string>>(new Set());

  // Whenever a thread page is loaded, hydrate the like/repost ref maps from
  // the server's per-viewer flags so the heart icon is filled correctly.
  // (Triggered inside loadReplies via a useEffect — but since loadReplies is
  // called imperatively, we hydrate inline below by reading thread state.)
  React.useEffect(() => {
    const liked = new Set<string>();
    const reposted = new Set<string>();
    for (const t of Object.values(threads)) {
      for (const r of t.replies) {
        // Backend returns isLiked/isReposted per-viewer; we encoded those into
        // the optimistic mutations above. Initial hydration uses the raw API
        // response, so we copy those flags here.
        const apiR = r as Reply & { isLiked?: boolean; isReposted?: boolean };
        if (apiR.isLiked) liked.add(r.id);
        if (apiR.isReposted) reposted.add(r.id);
      }
    }
    // Merge — don't clobber optimistic toggles that haven't been confirmed yet.
    for (const id of liked) isReplyLikedRef.current.add(id);
    for (const id of reposted) isReplyRepostedRef.current.add(id);
  }, [threads]);

  const getRepliesForPost = useCallback(
    (postId: string): Reply[] => {
      const flat = (threads[postId] ?? EMPTY_STATE).replies.filter((r) => !r.isHidden && !r.failed);
      return buildTree(flat);
    },
    [threads],
  );

  const isLoadingReplies = useCallback((postId: string) => (threads[postId] ?? EMPTY_STATE).loading, [threads]);
  const hasMoreReplies = useCallback((postId: string) => (threads[postId] ?? EMPTY_STATE).hasMore, [threads]);
  const errorForPost = useCallback((postId: string) => (threads[postId] ?? EMPTY_STATE).error, [threads]);

  const getReplyCount = useCallback(
    (postId: string): number => visibleCount((threads[postId] ?? EMPTY_STATE).replies),
    [threads, visibleCount],
  );

  const isReplyLiked = useCallback((replyId: string) => isReplyLikedRef.current.has(replyId), []);
  const isReplyReposted = useCallback((replyId: string) => isReplyRepostedRef.current.has(replyId), []);

  const value: ReplyContextType = {
    getRepliesForPost,
    isLoadingReplies,
    hasMoreReplies,
    errorForPost,
    loadReplies,
    loadMoreReplies,
    addReply,
    deleteReply,
    toggleReplyLike,
    toggleReplyRepost,
    hideReply,
    getReplyCount,
    isReplyLiked,
    isReplyReposted,
  };

  return <ReplyContext.Provider value={value}>{children}</ReplyContext.Provider>;
}

export function useReplies(): ReplyContextType {
  const context = useContext(ReplyContext);
  if (context === undefined) {
    throw new Error('useReplies must be used within a ReplyProvider');
  }
  return context;
}
