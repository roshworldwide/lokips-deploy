import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Loader2, MessageSquare, MoreHorizontal, RefreshCw, Trash2 } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { useReplies, replyContainerKey, type Reply } from '@/contexts/ReplyContext';
import { fetchReply } from '@/lib/api/replies';
import { FeedErrorState } from '@/components/feed/FeedStates';
import { friendlyErrorMessage, isOfflineError } from '@/lib/apiClient';
import { SubscriptionBadge, normalizeTier } from '@/components/VerifiedBadge';
import { ReplyBody } from '@/components/composer/ReplyBody';
import { useComposerMedia } from '@/components/composer/useComposerMedia';
import { ComposerAttachments, ComposerToolbar } from '@/components/composer/ComposerMedia';
import { buildReplyContent } from '@/lib/composer/attachments';

interface PostReplyThreadProps {
  postId: string;
  postOwnerId: string;
  postAuthorHandle?: string;
  defaultExpanded?: boolean;
  /** When set, show ONLY this reply (rendered like a post of its own) plus its
   *  nested replies — the X-style "reply opens its own thread" view. */
  focusReplyId?: string;
  /** The page already renders the focused reply as the page hero, so this
   *  component should render only the composer + that reply's direct replies. */
  hideFocusedHero?: boolean;
}

/** Friendly relative-time string (matches the rest of the app's tone). */
function fmtTime(iso: string): string {
  const ts = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - ts);
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString();
}

const ReplySkeleton: React.FC = () => (
  <div className="flex gap-3 py-3 animate-pulse" data-testid="reply-skeleton">
    <div className="w-9 h-9 rounded-full bg-muted/70 flex-shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-3 w-32 bg-muted/70 rounded" />
      <div className="h-3 w-3/4 bg-muted/60 rounded" />
      <div className="h-3 w-1/2 bg-muted/60 rounded" />
    </div>
  </div>
);

interface ReplyNodeProps {
  reply: Reply;
  postId: string;
  postOwnerId: string;
  /** Container this row is rendered in (post's direct list or a reply's children). */
  containerKey: string;
  /** True when this row IS the reply opened as a post (not clickable again). */
  isFocused?: boolean;
}

/**
 * One reply row, X.com style. A reply is a full post: it shows its own like
 * and reply counts, and clicking anywhere on it opens it as its own post view
 * (`/post/:postId/thread/:replyId`) where ONLY its direct children render.
 * Nothing nests inline — no "Show replies", no indent lines.
 */
const ReplyNode: React.FC<ReplyNodeProps> = ({ reply, postId, postOwnerId, containerKey, isFocused }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { addReply, deleteReply, toggleReplyLike, isReplyLiked, toggleReplySave, isReplySaved } = useReplies();
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isAuthorReply = reply.userId === postOwnerId;
  const canDelete = !!user && (user.id === reply.userId || user.id === postOwnerId);
  const liked = isReplyLiked(reply.id);
  const canOpenThread = !reply.pending && !reply.failed && !isFocused;
  const openThread = () => {
    if (canOpenThread) navigate(`/post/${postId}/thread/${reply.id}`);
  };

  const onSubmit = async () => {
    const txt = replyText.trim();
    if (!txt) return;
    setSubmitting(true);
    try {
      await addReply(postId, txt, reply.id);
      setReplyText('');
      setShowReplyBox(false);
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async () => {
    if (!window.confirm('Delete this reply?')) return;
    await deleteReply(containerKey, reply.id);
  };

  return (
    <div className={reply.failed ? 'opacity-60' : ''}>
      <div
        className={`flex gap-3 py-3 ${canOpenThread ? 'cursor-pointer hover:bg-muted/30 rounded-lg -mx-2 px-2 transition-colors' : ''} ${isFocused ? 'bg-muted/20 rounded-lg -mx-2 px-2' : ''}`}
        onClick={openThread}
        role={canOpenThread ? 'link' : undefined}
        aria-label={canOpenThread ? `Open reply by ${reply.authorName || 'user'} as a post` : undefined}
      >
        <Avatar className="w-9 h-9 flex-shrink-0">
          {reply.authorAvatar && <AvatarImage src={reply.authorAvatar} />}
          <AvatarFallback>{(reply.authorName || 'U')[0]}</AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm">{reply.authorName || 'User'}</span>
            {(() => {
              const t = normalizeTier((reply as any).authorSubscriptionTier);
              return t ? <SubscriptionBadge tier={t} size={13} /> : null;
            })()}
            <span className="text-xs text-muted-foreground">@{reply.authorHandle || 'user'}</span>
            {isAuthorReply && (
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Author</Badge>
            )}
            <span className="text-xs text-muted-foreground">· {fmtTime(reply.timestamp)}</span>
            {reply.pending && (
              <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" /> sending…
              </span>
            )}
            {reply.failed && (
              <span className="text-xs text-red-600 inline-flex items-center gap-1">
                <RefreshCw className="w-3 h-3" /> failed
              </span>
            )}
          </div>
          <ReplyBody content={reply.content} className="text-sm mt-1" />

          {/* stopPropagation everywhere below: taps on actions/composer must
              not trigger the row's open-as-post navigation. */}
          <div className="flex items-center gap-4 mt-2 text-muted-foreground" onClick={(e) => e.stopPropagation()}>
            <button
              className={`text-xs ${liked ? 'text-red-500' : 'hover:text-foreground'}`}
              disabled={reply.pending}
              onClick={() => { void toggleReplyLike(containerKey, reply.id); }}
            >
              ♥ {reply.likes}
            </button>
            {/* The reply's OWN reply count — its children are only visible by
                opening it as a post. */}
            {!isFocused && (
              <button
                className="text-xs hover:text-foreground inline-flex items-center gap-1"
                onClick={openThread}
                aria-label="View replies to this reply"
              >
                <MessageSquare className="w-3 h-3" /> {reply.repliesCount ?? 0}
              </button>
            )}
            {!reply.pending && !reply.failed && (
              <button
                className="text-xs hover:text-foreground"
                onClick={() => setShowReplyBox((v) => !v)}
              >
                Reply
              </button>
            )}
            {/* Save — a reply is a full post (client 2026-08-04). */}
            {!reply.pending && !reply.failed && (
              <button
                className={`text-xs inline-flex items-center gap-1 ${isReplySaved(reply.id) ? 'text-primary' : 'hover:text-foreground'}`}
                onClick={() => { void toggleReplySave(reply.id); }}
                aria-label={isReplySaved(reply.id) ? 'Unsave reply' : 'Save reply'}
              >
                <Bookmark className={`w-3 h-3 ${isReplySaved(reply.id) ? 'fill-current' : ''}`} />
              </button>
            )}
            {canDelete && !reply.pending && (
              <button
                className="text-xs text-muted-foreground hover:text-red-500 inline-flex items-center gap-1"
                onClick={onDelete}
                aria-label="Delete reply"
              >
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            )}
          </div>

          {showReplyBox && (
            <div className="mt-3 space-y-2" onClick={(e) => e.stopPropagation()}>
              <Textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'center' })}
                placeholder={`Reply to ${reply.authorName || 'user'}…`}
                className="min-h-[64px] text-sm"
                autoFocus
              />
              <div className="flex gap-2 justify-end">
                <Button size="sm" variant="outline" onClick={() => setShowReplyBox(false)}>Cancel</Button>
                <Button size="sm" onClick={onSubmit} disabled={!replyText.trim() || submitting}>
                  {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Reply'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Backend-backed comment widget for posts. Companion of the legacy
 * `CommentThread` component (which still drives tool comments via
 * localStorage); this one talks to /api/v1/posts/:id/replies.
 *
 * Features:
 *   - Lazy-loads on first expand
 *   - Cursor-based "Load more replies" pagination
 *   - Optimistic insert with `pending` indicator + revert on failure
 *   - Optimistic delete with revert on failure
 *   - Threaded children rendered from `parentReplyId` (built into a tree
 *     by ReplyContext.buildTree)
 */
export function PostReplyThread({ postId, postOwnerId, postAuthorHandle, defaultExpanded = true, focusReplyId, hideFocusedHero = false }: PostReplyThreadProps) {
  const { user } = useAuth();
  const {
    getRepliesForPost,
    isLoadingReplies,
    hasMoreReplies,
    errorForPost,
    loadReplies,
    loadMoreReplies,
    addReply,
    getReplyCount,
    hydrateReplyFlags,
  } = useReplies();

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [composer, setComposer] = useState('');
  // Shared with the post composer: images/video uploaded to /uploads, plus code
  // snippets and emoji.
  const media = useComposerMedia();
  const [submitting, setSubmitting] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  // X.com model: one container = one level. Top-level view lists the post's
  // direct replies; a focused view lists the focused reply's direct children.
  const containerKey = replyContainerKey(postId, focusReplyId);

  // The focused reply itself, rendered like a post of its own above its
  // children. Fetched directly so deep links work even when the reply is
  // nested levels below anything we've loaded.
  const [focusedReply, setFocusedReply] = useState<Reply | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!focusReplyId) { setFocusedReply(null); return; }
    fetchReply(focusReplyId)
      .then((r) => {
        if (cancelled) return;
        // The focused reply bypasses the buckets — register its viewer flags
        // so heart/bookmark states survive a reload.
        hydrateReplyFlags(r);
        setFocusedReply({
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
          repliesCount: r.repliesCount ?? 0,
          replies: [],
          isHidden: r.isHidden,
          hiddenBy: r.hiddenBy ?? undefined,
          mentionedUsers: r.mentionedUsers,
        });
      })
      .catch(() => { if (!cancelled) setFocusedReply(null); });
    return () => { cancelled = true; };
  }, [focusReplyId]);

  // Lazy-load on first expand.
  useEffect(() => {
    if (expanded && !hasLoaded) {
      void loadReplies(containerKey).then(() => setHasLoaded(true));
    }
  }, [expanded, hasLoaded, containerKey, loadReplies]);

  // ONLY one level, always: the container's direct replies, flat.
  const replies = getRepliesForPost(containerKey);
  const total = focusReplyId
    ? Math.max(replies.length, focusedReply?.repliesCount ?? 0)
    : getReplyCount(postId);
  const loading = isLoadingReplies(containerKey);
  const hasMore = hasMoreReplies(containerKey);
  const error = errorForPost(containerKey);

  const canSubmit = (!!composer.trim() || media.hasAny) && media.uploading === 0 && !submitting && !!user;

  const onSubmit = async () => {
    if (!canSubmit) return;
    // Attachments ride inside `content` — see lib/composer/attachments.ts.
    const content = buildReplyContent(composer, {
      images: media.images,
      videos: media.videos,
      codeSnippets: media.codeSnippets,
    });
    setSubmitting(true);
    try {
      // In a focused view, the top composer replies to the focused reply.
      await addReply(postId, content, focusReplyId);
      setComposer('');
      media.reset();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border-t border-border pt-4">
      {/* The reply opened as a post, above its own conversation. Suppressed
          when the PAGE renders it as the hero (ReplyThreadView). */}
      {!hideFocusedHero && focusReplyId && focusedReply && (
        <div className="mb-2">
          <ReplyNode
            reply={focusedReply}
            postId={postId}
            postOwnerId={postOwnerId}
            containerKey={containerKey}
            isFocused
          />
        </div>
      )}

      <button
        className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-4"
        onClick={() => setExpanded((v) => !v)}
      >
        <MessageSquare className="w-5 h-5" />
        <span className="font-semibold">{total} {total === 1 ? 'Reply' : 'Replies'}</span>
      </button>

      {expanded && (
        <div className="space-y-4">
          {/* Composer */}
          <div className="flex gap-3">
            <Avatar className="w-10 h-10 flex-shrink-0">
              {user?.avatar && <AvatarImage src={user.avatar} />}
              <AvatarFallback>{(user?.name || 'U')[0]}</AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <Textarea
                placeholder={`Reply to @${(focusReplyId ? focusedReply?.authorHandle : postAuthorHandle) || 'user'}`}
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'center' })}
                className="min-h-[80px] resize-none"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void onSubmit();
                }}
              />
              <ComposerAttachments media={media} />
              <div className="flex items-center justify-between mt-2">
                <ComposerToolbar media={media} onEmoji={(e) => setComposer((prev) => prev + e)} />
                <Button size="sm" onClick={onSubmit} disabled={!canSubmit}>
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Reply'}
                </Button>
              </div>
            </div>
          </div>

          {/* Skeleton on first load */}
          {loading && replies.length === 0 && !error && (
            <div>
              <ReplySkeleton />
              <ReplySkeleton />
              <ReplySkeleton />
            </div>
          )}

          {/* Error state — only when we have nothing to show. */}
          {error && replies.length === 0 && !loading && (
            <FeedErrorState
              message={friendlyErrorMessage(error, 'Failed to load replies.')}
              isOffline={isOfflineError(error)}
              onRetry={() => { void loadReplies(containerKey); }}
              isRetrying={loading}
            />
          )}

          {/* Empty */}
          {!loading && !error && replies.length === 0 && hasLoaded && (
            <div className="text-center py-12">
              <MessageSquare className="w-12 h-12 mx-auto mb-3 text-muted-foreground" />
              <p className="text-muted-foreground">Be the first to reply.</p>
            </div>
          )}

          {/* Flat, single-level list — X.com style. Going deeper = opening a
              reply as its own post. */}
          {replies.length > 0 && (
            <div className="space-y-1">
              {replies.map((r) => (
                <ReplyNode key={r.id} reply={r} postId={postId} postOwnerId={postOwnerId} containerKey={containerKey} />
              ))}
            </div>
          )}

          {/* "Load more replies" — only shown when there's a next cursor. */}
          {hasMore && replies.length > 0 && (
            <div className="text-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { void loadMoreReplies(containerKey); }}
                disabled={loading}
              >
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <MoreHorizontal className="w-4 h-4 mr-2" />}
                Load more replies
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
