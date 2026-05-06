import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { SEO } from '@/components/SEO';
import { PostReplyThread } from '@/components/PostReplyThread';
import { UniversalPostActions } from '@/components/UniversalPostActions';
import { VideoPlayer } from '@/components/VideoPlayer';
import { Post } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { fetchPost, logImpression } from '@/lib/api/posts';
import { useUniversalPostActions } from '@/contexts/UniversalPostActionsContext';
import { ApiError } from '@/lib/apiClient';
import { PostSkeleton, FeedErrorState } from '@/components/feed/FeedStates';

export default function SinglePostPage() {
  const { postId } = useParams<{ postId: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuth();
  const { hydratePost } = useUniversalPostActions();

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
      setError(err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load post'));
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
              message={error?.message || 'Failed to load post.'}
              onRetry={() => { void load(); }}
              isRetrying={isLoading}
            />
          )}
        </div>
      </div>
    );
  }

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
              <Avatar className="w-12 h-12">
                {post.authorAvatar && <AvatarImage src={post.authorAvatar} />}
                <AvatarFallback>{post.authorName?.[0] || 'U'}</AvatarFallback>
              </Avatar>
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
                  <img src={images[0]} alt="Post image" className="w-full object-cover max-h-[500px]" />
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

          {/* Video */}
          {video && (
            <div className="px-6 pb-4">
              <VideoPlayer src={video} />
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
              <span className="font-bold">{post.comments}</span>{' '}
              <span className="text-muted-foreground">Comments</span>
            </div>
          </div>

          {/* Actions */}
          <div className="px-6 py-3 border-b border-border">
            <UniversalPostActions post={post} size="md" variant="default" className="w-full" />
          </div>

          {/* Comments Section */}
          <div className="px-6 py-6">
            <PostReplyThread
              postId={post.id}
              postOwnerId={post.userId}
              defaultExpanded={true}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
