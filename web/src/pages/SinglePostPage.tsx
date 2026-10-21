import { markNotFound } from '@/seo/usePageMeta';
import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/UserAvatar';
import { Badge } from '@/components/ui/badge';
import { SEO } from '@/components/SEO';
import { PostReplyThread } from '@/components/PostReplyThread';
import { UniversalPostActions } from '@/components/UniversalPostActions';
import { FeedVideo } from '@/components/feed/FeedVideo';
import { Post } from '@/lib/index';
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
      const e =
        err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load post');
      setError(e);
      /**
       * Spec section 9.5. A direct load of a dead post already gets 404 or 410
       * from the renderer, with noindex in the response. This covers the other
       * route in: an in-app navigation to a post that turns out to be gone.
       * Without it, a crawler rendering the app would index the "doesn't exist"
       * view under a canonical still pointing at the post.
       *
       * Only for a genuine not-found/gone — a network blip or a 5xx is
       * temporary, and telling Google noindex because our API hiccuped is the
       * mistake the renderer's 503 path exists to avoid.
       */
      if (e.status === 404 || e.status === 410) markNotFound();
    } finally {
      setIsLoading(false);
    }
  }, [postId, hydratePost]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const replyCount = Math.max(getReplyCount(post.id), post.comments ?? 0);
  const images = post.images ?? (post.mediaType === 'image' && Array.isArray(post.media) ? post.media : null);
  const video = post.videos?.[0] ?? (post.mediaType === 'video' && typeof post.media === 'string' ? post.media : null);

  return (
    <div className="min-h-screen bg-background pb-24">
      <SEO
        title={`Post by ${post.authorName || 'User'}`}
        description={post.content.substring(0, 160)}
      />

      {/* Header */}
      <div className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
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

      {/* Post Content */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {/* Author Info */}
          <div className="p-6 pb-4">
            <div className="flex items-start gap-3">
              <UserAvatar
                name={post.authorName || 'U'}
                imageUrl={post.authorAvatar}
                size="lg"
              />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-lg hover:underline cursor-pointer">
                    {post.authorName || 'Unknown User'}
                  </h3>
                </div>
                <p className="text-sm text-muted-foreground">@{post.authorHandle || 'unknown'}</p>
              </div>
            </div>
          </div>

          {/* Post Content */}
          <div className="px-6 pb-4">
            <p className="text-base leading-relaxed whitespace-pre-wrap break-words">{post.content}</p>
          </div>

          {/* Images */}
          {images && images.length > 0 && (
            <div className="px-6 pb-4">
              <div className="rounded-xl overflow-hidden border border-border">
                {images.length === 1 ? (
                  /* Contain, per the media spec: a single photo is never
                     cropped to the height cap. The 2+ grid below keeps cover
                     because equal mosaic cells can't honour each file's ratio. */
                  <img src={images[0]} alt="Post image" className="w-full max-h-[500px] bg-black object-contain" />
                ) : (
                  <div className="grid gap-2 grid-cols-2">
                    {images.map((image, index) => (
                      <img
                        key={index}
                        src={image}
                        alt={`Post image ${index + 1}`}
                        className={`w-full object-cover ${images.length === 3 && index === 0 ? 'row-span-2 h-full' : 'h-64'}`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Video — feed behaviour: autoplay in view, mute toggle
              lower-right, tap opens the Videos surface, back returns here. */}
          {video && (
            <div className="px-6 pb-4">
              <FeedVideo src={video} postId={post.id} className="rounded-xl" />
            </div>
          )}

          {/* Timestamp and Stats */}
          <div className="px-6 pb-4 flex items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Calendar className="w-4 h-4" />
              <span>
                {new Date(post.timestamp).toLocaleDateString('en-US', {
                  month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
                })}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Eye className="w-4 h-4" />
              <span>{(post.impressions ?? 0).toLocaleString()} views</span>
            </div>
          </div>

          {/* Engagement Stats */}
          <div className="px-6 pb-4 flex items-center gap-6 text-sm border-t border-b border-border py-3">
            <div>
              <span className="font-bold">{post.reposts}</span>{' '}
              <span className="text-muted-foreground">Reposts</span>
            </div>
            <div>
              <span className="font-bold">{post.likes}</span>{' '}
              <span className="text-muted-foreground">Likes</span>
            </div>
            <div>
              <span className="font-bold">{replyCount}</span>{' '}
              <span className="text-muted-foreground">{replyCount === 1 ? 'Reply' : 'Replies'}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="px-6 py-3 border-b border-border">
            <UniversalPostActions post={post} size="md" variant="default" className="w-full" />
          </div>

          {/* Comments Section */}
          <div className="px-6 py-6">
            {replyId && (
              <button
                className="mb-3 text-sm text-primary hover:underline"
                onClick={() => navigate(`/post/${post.id}`)}
              >
                ← Viewing one reply's thread — show all replies
              </button>
            )}
            <PostReplyThread
              key={replyId ?? 'all'}
              postId={post.id}
              postOwnerId={post.userId}
              postAuthorHandle={post.authorHandle}
              defaultExpanded={true}
              focusReplyId={replyId}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
