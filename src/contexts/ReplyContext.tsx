import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { usePostDistribution } from './PostDistributionContext';
import { useUniversalPostActions } from './UniversalPostActionsContext';
import {
  ApiReply,
  CreateReplyPayload,
  createReply as apiCreateReply,
  deleteReplyApi,
  fetchReplies,
  hideReplyApi,
  toggleReplyLikeApi,
  toggleReplyRepostApi,
  toggleReplySaveApi,
} from '@/lib/api/replies';
import { ApiError, friendlyErrorMessage } from '@/lib/apiClient';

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
  authorSubscriptionTier?: string | null;
  content: string;
  timestamp: string;
  likes: number;
  reposts: number;
  shares: number;
  /** DIRECT children only (X.com model) — shown as the reply's own reply count. */
  repliesCount: number;
  replies: Reply[];
  isHidden: boolean;
  hiddenBy?: string;
  mentionedUsers: string[];
  pending?: boolean;
  failed?: boolean;
  /** Per-viewer flags from the API — read once by the hydration effect. */
  isLiked?: boolean;
  isReposted?: boolean;
  isSaved?: boolean;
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
  /** Toggle a reply's bookmark — optimistic with revert. */
  toggleReplySave: (replyId: string) => Promise<void>;
  /** Hide a reply (post author only) — optimistic with revert. */
  hideReply: (postId: string, replyId: string) => Promise<boolean>;

  /** Visible (non-hidden) reply count for a post. */
  getReplyCount: (postId: string) => number;
  /**
   * Register the viewer's like/repost/save flags for a reply fetched OUTSIDE
   * the per-post buckets (e.g. the focused reply on a thread page, which comes
   * from GET /replies/:id into local state). Without this, a saved reply
   * rendered "unsaved" after reload because the hydration effect only scans
   * the buckets.
   */
  hydrateReplyFlags: (r: { id: string; isLiked?: boolean; isReposted?: boolean; isSaved?: boolean }) => void;
  isReplyLiked: (replyId: string) => boolean;
  isReplyReposted: (replyId: string) => boolean;
  isReplySaved: (replyId: string) => boolean;
  /**
   * Live like/repost counts for a reply, wherever it is rendered. The focused
   * reply on a thread page lives OUTSIDE the per-post buckets, so bucket-only
   * updates left its counter frozen (client 2026-08-05: liking the reply did
   * nothing). Overrides are keyed by reply id and win over the row's own props.
   */
  getReplyCounts: (reply: { id: string; likes?: number; reposts?: number }) => { likes: number; reposts: number };
}

const ReplyContext = createContext<ReplyContextType | undefined>(undefined);

const PAGE_SIZE = 20;

/**
 * A thread container is either a post's direct replies (key = postId) or a
 * reply's direct children (key = `postId//replyId`) — the X.com model keeps
 * exactly one level per container.
 */
export function replyContainerKey(postId: string, parentReplyId?: string): string {
  return parentReplyId ? `${postId}//${parentReplyId}` : postId;
}

function parseContainerKey(key: string): { postId: string; parent?: string } {
  const idx = key.indexOf('//');
  if (idx < 0) return { postId: key };
  return { postId: key.slice(0, idx), parent: key.slice(idx + 2) };
}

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
    authorSubscriptionTier: r.authorSubscriptionTier ?? null,
    content: r.content,
    timestamp: r.timestamp,
    likes: r.likes,
    reposts: r.reposts,
    shares: 0,
    repliesCount: r.repliesCount ?? 0,
    replies: [],
    isHidden: r.isHidden,
    hiddenBy: r.hiddenBy ?? undefined,
    mentionedUsers: r.mentionedUsers,
    isLiked: r.isLiked,
    isReposted: r.isReposted,
    isSaved: r.isSaved,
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
  // X-style thread order: chronological (oldest first) at every level, so a
  // conversation reads top-to-bottom — matches the backend's created_at ASC
  // and the Android client. A just-typed (pending) reply is naturally newest,
  // so it appears at the bottom of its level, right where it will stay once
  // the server confirms it (no jumping).
  const sortLevel = (arr: Reply[]) => {
    arr.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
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
  const { updatePost, posts } = usePostDistribution();
  const { bumpReplyCount, raiseReplyCountTo, getPostInteraction } = useUniversalPostActions();
  const { toast } = useToast();

  // The feed's post objects live in PostDistributionContext; the numbers the
  // action bar actually renders live in UniversalPostActionsContext. Any reply
  // mutation has to move BOTH, otherwise the counter under a post never budges.
  const postsRef = useRef<typeof posts>(posts);
  postsRef.current = posts;

  /** Apply a relative change to a post's reply counter everywhere it's shown. */
  const applyReplyDelta = useCallback(
    (postId: string, delta: number) => {
      if (!delta) return;
      bumpReplyCount(postId, delta);
      const current = postsRef.current.find((p) => p.id === postId);
      if (current) {
        updatePost(postId, { comments: Math.max(0, (current.comments ?? 0) + delta) });
      }
    },
    [bumpReplyCount, updatePost],
  );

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

  /**
   * Raise (never lower) a post's counter to at least the number of replies we
   * have actually loaded. Used after a fetch: the loaded list is a *lower*
   * bound on the true total because replies are paginated, so we only ever
   * correct the count upwards from here.
   */
  const reconcileFromLoaded = useCallback(
    (postId: string, flat: Reply[]) => {
      const loaded = visibleCount(flat);
      raiseReplyCountTo(postId, loaded);
      const current = postsRef.current.find((p) => p.id === postId);
      if (current && (current.comments ?? 0) < loaded) {
        updatePost(postId, { comments: loaded });
      }
    },
    [raiseReplyCountTo, updatePost, visibleCount],
  );

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  const loadReplies = useCallback(
    async (key: string) => {
      if (inflightRef.current.has(key)) return;
      inflightRef.current.add(key);
      const { postId, parent } = parseContainerKey(key);
      setThread(key, (prev) => ({ ...prev, loading: true, error: null }));
      try {
        const page = await fetchReplies(postId, { limit: PAGE_SIZE, parent });
        const adapted = page.replies.map(adaptApiReply);
        setThread(key, () => ({
          replies: adapted,
          cursor: page.nextCursor,
          hasMore: !!page.nextCursor,
          loaded: true,
          loading: false,
          error: null,
        }));
        // If the server's `comments` counter is behind what we just loaded
        // (stale/never-incremented count), correct it upward so the feed,
        // detail view and profile all show a truthful number. Direct replies
        // to the post only — a reply's children never move the post counter.
        if (!parent) reconcileFromLoaded(postId, adapted);
      } catch (err) {
        const apiErr =
          err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load replies');
        setThread(key, (prev) => ({ ...prev, loading: false, error: apiErr }));
      } finally {
        inflightRef.current.delete(key);
      }
    },
    [setThread, reconcileFromLoaded],
  );

  const loadMoreReplies = useCallback(
    async (postId: string) => {
      const cur = getThread(postId);
      if (!cur.hasMore || !cur.cursor || cur.loading) return;
      if (inflightRef.current.has(postId)) return;
      inflightRef.current.add(postId);
      const parsed = parseContainerKey(postId);
      setThread(postId, (prev) => ({ ...prev, loading: true, error: null }));
      try {
        const page = await fetchReplies(parsed.postId, { cursor: cur.cursor, limit: PAGE_SIZE, parent: parsed.parent });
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

  /** Bump a reply's own repliesCount in every container that renders it. */
  const bumpChildCount = useCallback((parentReplyId: string, delta: number) => {
    setThreads((all) => {
      const next: typeof all = {};
      for (const [k, t] of Object.entries(all)) {
        next[k] = {
          ...t,
          replies: t.replies.map((r) =>
            r.id === parentReplyId ? { ...r, repliesCount: Math.max(0, (r.repliesCount ?? 0) + delta) } : r,
          ),
        };
      }
      return next;
    });
  }, []);

  // ── Optimistic insert ─────────────────────────────────────────────────────

  const addReply = useCallback(
    async (
      // Accepts either a plain post id or a CONTAINER KEY (`postId//replyId`),
      // matching loadReplies/deleteReply. Callers rendering a reply-as-post
      // hold only the container key; passing it straight through used to send
      // `POST /posts/<postId%2F%2FreplyId>/replies`, which 404s — so replying
      // from a reply's own page silently did nothing (client 2026-08-05).
      container: string,
      content: string,
      explicitParentReplyId?: string,
      mentionedUsers: string[] = [],
    ): Promise<Reply | null> => {
      const parsedContainer = parseContainerKey(container);
      const postId = parsedContainer.postId;
      const parentReplyId = explicitParentReplyId ?? parsedContainer.parent;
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
        repliesCount: 0,
        replies: [],
        isHidden: false,
        mentionedUsers,
        pending: true,
      };

      // Insert optimistically into the container it will render in: the post's
      // direct list, or the parent reply's children list. Counters follow the
      // X.com model — a nested reply bumps its PARENT reply's count, never the
      // post's (the post shows direct replies only).
      const bucket = replyContainerKey(postId, parentReplyId);
      setThread(bucket, (prev) => ({ ...prev, replies: [optimistic, ...prev.replies] }));
      // The POST's counter counts every reply in the conversation at any depth,
      // so it moves for nested replies too; the PARENT REPLY's own counter
      // moves only for its direct children. Missing the first half is why the
      // number "didn't show real time" (client 2026-08-05).
      if (parentReplyId) bumpChildCount(parentReplyId, 1);
      applyReplyDelta(postId, 1);

      try {
        const payload: CreateReplyPayload = { content: trimmed, parentReplyId, mentionedUsers };
        const created = await apiCreateReply(postId, payload);
        // Swap the temp reply with the real one (preserve any UI-only fields).
        setThread(bucket, (prev) => ({
          ...prev,
          replies: prev.replies.map((r) => (r.id === tempId ? { ...adaptApiReply(created) } : r)),
        }));
        return adaptApiReply(created);
      } catch (err) {
        // Mark as failed; consumers can show a "couldn't post — retry" indicator.
        setThread(bucket, (prev) => ({
          ...prev,
          replies: prev.replies.map((r) => (r.id === tempId ? { ...r, pending: false, failed: true } : r)),
        }));
        // Roll the optimistic +1 back — the reply never made it to the server.
        if (parentReplyId) bumpChildCount(parentReplyId, -1);
        applyReplyDelta(postId, -1);
        toast({
          title: 'Could not post reply',
          description: friendlyErrorMessage(err),
          variant: 'destructive',
        });
        // Drop the failed row after a short delay so the form clears cleanly.
        setTimeout(() => {
          setThread(bucket, (prev) => ({
            ...prev,
            replies: prev.replies.filter((r) => r.id !== tempId),
          }));
        }, 4000);
        return null;
      }
    },
    [user, toast, setThread, applyReplyDelta, bumpChildCount],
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
      const removed = visibleCount(snapshot) - visibleCount(next);
      const parsedKey = parseContainerKey(postId);
      setThread(postId, (prev) => ({ ...prev, replies: next }));
      if (parsedKey.parent) bumpChildCount(parsedKey.parent, -removed);
      applyReplyDelta(parsedKey.postId, -removed);

      // If the row was a temp/failed local-only reply, no API call needed.
      if (replyId.startsWith('tmp_')) return true;

      try {
        await deleteReplyApi(replyId);
        return true;
      } catch (err) {
        // Revert
        setThread(postId, (prev) => ({ ...prev, replies: snapshot }));
        if (parsedKey.parent) bumpChildCount(parsedKey.parent, removed);
        applyReplyDelta(parsedKey.postId, removed);
        toast({
          title: 'Could not delete reply',
          description: friendlyErrorMessage(err),
          variant: 'destructive',
        });
        return false;
      }
    },
    [getThread, setThread, applyReplyDelta, bumpChildCount, visibleCount, toast],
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
      if (target?.pending) return; // not persisted yet — nothing to like server-side
      const wasLiked = isReplyLikedRef.current.has(replyId);
      // Track the count centrally so a reply rendered OUTSIDE any bucket (the
      // hero of a thread page) moves too.
      setReplyCounts((m) => {
        const base = m[replyId]?.likes ?? target?.likes ?? 0;
        return { ...m, [replyId]: { ...m[replyId], likes: Math.max(0, base + (wasLiked ? -1 : 1)) } };
      });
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
        setReplyCounts((m) => {
          const cur = m[replyId]?.likes;
          return cur == null ? m : { ...m, [replyId]: { ...m[replyId], likes: Math.max(0, cur + (wasLiked ? 1 : -1)) } };
        });
        toast({
          title: wasLiked ? 'Could not unlike' : 'Could not like',
          description: friendlyErrorMessage(err),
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
      if (target?.pending) return;
      const wasReposted = isReplyRepostedRef.current.has(replyId);
      setReplyCounts((m) => {
        const base = m[replyId]?.reposts ?? target?.reposts ?? 0;
        return { ...m, [replyId]: { ...m[replyId], reposts: Math.max(0, base + (wasReposted ? -1 : 1)) } };
      });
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
          description: friendlyErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [user, getThread, setThread, toast],
  );

  /** Bookmark toggle — a reply is a full post, so it can be saved like one. */
  const toggleReplySave = useCallback(
    async (replyId: string): Promise<void> => {
      if (!user?.id) {
        toast({ title: 'Sign in required', description: 'You need to be signed in to save replies.', variant: 'destructive' });
        return;
      }
      const wasSaved = isReplySavedRef.current.has(replyId);
      isReplySavedRef.current = new Set(
        wasSaved
          ? [...isReplySavedRef.current].filter((id) => id !== replyId)
          : [...isReplySavedRef.current, replyId],
      );
      // Nudge consumers to re-render (refs don't).
      setThreads((t) => ({ ...t }));
      try {
        await toggleReplySaveApi(replyId);
      } catch (err) {
        isReplySavedRef.current = new Set(
          wasSaved
            ? [...isReplySavedRef.current, replyId]
            : [...isReplySavedRef.current].filter((id) => id !== replyId),
        );
        setThreads((t) => ({ ...t }));
        toast({
          title: wasSaved ? 'Could not unsave' : 'Could not save',
          description: friendlyErrorMessage(err),
          variant: 'destructive',
        });
      }
    },
    [user, toast],
  );

  const hideReply = useCallback(
    async (postId: string, replyId: string): Promise<boolean> => {
      const snapshot = getThread(postId).replies;
      const wasVisible = snapshot.some((r) => r.id === replyId && !r.isHidden && !r.failed);
      // Optimistic
      setThread(postId, (prev) => ({
        ...prev,
        replies: prev.replies.map((r) => (r.id === replyId ? { ...r, isHidden: true, hiddenBy: user?.id } : r)),
      }));
      const hideKey = parseContainerKey(postId);
      if (wasVisible) {
        if (hideKey.parent) bumpChildCount(hideKey.parent, -1);
        applyReplyDelta(hideKey.postId, -1);
      }
      try {
        await hideReplyApi(replyId);
        return true;
      } catch (err) {
        setThread(postId, (prev) => ({ ...prev, replies: snapshot }));
        if (wasVisible) {
          if (hideKey.parent) bumpChildCount(hideKey.parent, 1);
          applyReplyDelta(hideKey.postId, 1);
        }
        toast({ title: 'Could not hide reply', description: friendlyErrorMessage(err), variant: 'destructive' });
        return false;
      }
    },
    [user, getThread, setThread, applyReplyDelta, bumpChildCount, toast],
  );

  // ── Read-side helpers ─────────────────────────────────────────────────────

  const isReplyLikedRef = useRef<Set<string>>(new Set());
  const isReplyRepostedRef = useRef<Set<string>>(new Set());
  const isReplySavedRef = useRef<Set<string>>(new Set());
  const [replyCounts, setReplyCounts] = useState<Record<string, { likes?: number; reposts?: number }>>({});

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
        const apiR = r as Reply & { isLiked?: boolean; isReposted?: boolean; isSaved?: boolean };
        if (apiR.isLiked) liked.add(r.id);
        if (apiR.isReposted) reposted.add(r.id);
        if (apiR.isSaved) isReplySavedRef.current.add(r.id);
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

  /**
   * The count to display for a post. The API's `comments` field (mirrored in
   * UniversalPostActionsContext, and optimistically bumped on every reply) is
   * the source of truth; the locally-loaded reply list acts as a floor so the
   * number can never render lower than the replies actually on screen.
   */
  const getReplyCount = useCallback(
    (postId: string): number =>
      Math.max(
        visibleCount((threads[postId] ?? EMPTY_STATE).replies),
        getPostInteraction(postId).repliesCount,
      ),
    [threads, visibleCount, getPostInteraction],
  );

  const hydrateReplyFlags = useCallback(
    (r: { id: string; isLiked?: boolean; isReposted?: boolean; isSaved?: boolean }) => {
      if (!r?.id) return;
      if (r.isLiked) isReplyLikedRef.current.add(r.id);
      if (r.isReposted) isReplyRepostedRef.current.add(r.id);
      if (r.isSaved) isReplySavedRef.current.add(r.id);
      // Refs don't re-render — nudge consumers.
      setThreads((t) => ({ ...t }));
    },
    [],
  );

  const isReplyLiked = useCallback((replyId: string) => isReplyLikedRef.current.has(replyId), []);
  const isReplyReposted = useCallback((replyId: string) => isReplyRepostedRef.current.has(replyId), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- threads dependency retriggers reads after the ref mutates
  const isReplySaved = useCallback((replyId: string) => isReplySavedRef.current.has(replyId), [threads]);

  const getReplyCounts = useCallback(
    (reply: { id: string; likes?: number; reposts?: number }) => ({
      likes: replyCounts[reply.id]?.likes ?? reply.likes ?? 0,
      reposts: replyCounts[reply.id]?.reposts ?? reply.reposts ?? 0,
    }),
    [replyCounts],
  );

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
    toggleReplySave,
    hideReply,
    getReplyCount,
    hydrateReplyFlags,
    isReplyLiked,
    isReplyReposted,
    isReplySaved,
    getReplyCounts,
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
