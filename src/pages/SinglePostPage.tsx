import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { SEO } from '@/components/SEO';
import { InlinePostDetail } from '@/components/InlinePostDetail';
import { ReplyThreadView } from '@/components/ReplyThreadView';
import { UniversalPostActions } from '@/components/UniversalPostActions';
import { FeedVideo } from '@/components/feed/FeedVideo';
import { Post, ROUTE_PATHS } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { fetchPost, logImpression } from '@/lib/api/posts';
import { useUniversalPostActions } from '@/contexts/UniversalPostActionsContext';
import { useReplies } from '@/contexts/ReplyContext';
import { ApiError, friendlyErrorMessage, isOfflineError } from '@/lib/apiClient';
import { PostSkeleton, FeedErrorState } from '@/components/feed/FeedStates';

export default function SinglePostPage() {
  // `replyId` set = the X-style "reply as its own thread" view: same post
  // header, but the replies section shows only that reply + its subtree.
  const { postId, replyId } = useParams<{ postId: string; replyId?: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { hydratePost } = useUniversalPostActions();
  // Reply counter: whichever is larger of the server's count and the number of
  // replies we've actually loaded/optimistically inserted for this post, so the
  // number ticks up the moment a reply is posted.
  const { getReplyCount } = useReplies();

  const [post, setPost] = useState<Post | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiError | null>(null);

  // Hiring / open-to-work ring around the author avatar (mirrors the feed).
  // For the current user use their live auth data so it's always fresh; for
  // others fall back to the cached all-users store.
  const authorStatus = useMemo(() => {
    if (post && currentUser && post.userId === currentUser.id) {
      return {
        isHiring: (currentUser as any).isHiring || false,
        openToWork: (currentUser as any).openToWork || false,
      };
    }
    try {
      const all = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
      const found = all.find((u: any) => u.id === post?.userId);
      return { isHiring: found?.isHiring || false, openToWork: found?.openToWork || false };
    } catch {
      return { isHiring: false, openToWork: false };
    }
  }, [post, currentUser]);

  const load = useCallback(async () => {
    if (!postId) return;
    setIsLoading(true);
    setError(null);
    try {
      const fetched = await fetchPost(postId);
      setPost(fetched);
      hydratePost(fetched);
      // Fire-and-forget impression log so view counts increment.
      void logImpression(postId);
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load post'));
    } finally {
      setIsLoading(false);
    }
  }, [postId, hydratePost]);

  useEffect(() => {
    void load();
  }, [load]);

  // A REPLY opens as its own post page (X model): the reply is the hero, the
  // conversation above it is context, and its own replies are listed below.
  if (replyId) {
    return <ReplyThreadView postId={postId ?? ''} replyId={replyId} />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background pb-24">
        <div className="border-b border-border bg-card/50 sticky top-0 z-10">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors group"
            >
              <ArrowLeft className="w-4 h-4 mr-2 group-hover:-translate-x-1 transition-transform" />
              Back
            </button>
          </div>
        </div>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
          <PostSkeleton />
        </div>
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="min-h-screen bg-background pb-24">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
          <div className="mb-4">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors group"
            >
              <ArrowLeft className="w-4 h-4 mr-2 group-hover:-translate-x-1 transition-transform" />
              Back
            </button>
          </div>
          {error?.status === 404 ? (
            <div className="border border-dashed border-border rounded-2xl py-12 text-center text-muted-foreground">
              This post doesn't exist or has been deleted.
            </div>
          ) : (
            <FeedErrorState
              message={friendlyErrorMessage(error, 'Failed to load post.')}
              isOffline={isOfflineError(error)}
              onRetry={() => { void load(); }}
              isRetrying={isLoading}
            />
          )}
        </div>
      </div>
    );
  }

  // ONE UI everywhere (client 2026-08-05): the post page, the feed overlay and
  // the reply-as-post page all render InlinePostDetail, so the chrome is
  // identical by construction rather than by two look-alike implementations.
  return (
    <>
      <SEO
        title={`Post by ${post.authorName || 'User'}`}
        description={post.content.substring(0, 160)}
      />
      <InlinePostDetail
        post={post}
        // A post is the TOP of a conversation, so back leaves it for the feed.
        // `navigate(-1)` walked BROWSER history instead, which — after opening
        // replies — pointed further INTO the thread you were trying to leave
        // (client 2026-08-05). Replies still step one rung up; only the post,
        // which has no rung above it, exits to the feed.
        onBack={() => navigate(ROUTE_PATHS.HOME)}
        onLike={() => {}}
        onRepost={() => {}}
        onShare={() => {}}
        onComment={() => {}}
      />
    </>
  );
}
