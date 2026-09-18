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
  const { postId, replyId } = useParams<{ postId: string; replyId?: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { hydratePost } = useUniversalPostActions();
  const { getReplyCount } = useReplies();

  const [post, setPost] = useState<Post | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    if (!postId) return;
    setIsLoading(true);
    setError(null);
    try {
      const fetched = await fetchPost(postId);
      setPost(fetched);
      hydratePost(fetched);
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

  return (
    <>
      <SEO
        title={`Post by ${post.authorName || 'User'}`}
        description={post.content.substring(0, 160)}
      />
      <InlinePostDetail
        post={post}
        onBack={() => navigate(ROUTE_PATHS.HOME)}
        onLike={() => {}}
        onRepost={() => {}}
        onShare={() => {}}
        onComment={() => {}}
      />
    </>
  );
}
