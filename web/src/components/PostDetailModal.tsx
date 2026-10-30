import React, { useState } from 'react';
import { CodeSnippetBlock } from '@/components/CodeSnippet';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { X, ArrowLeft, Repeat2, Heart, Share, Bookmark, MoreHorizontal } from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';
import { formatCompactNumber, getRelativeTime } from '@/lib/index';
import { ReplyBody } from '@/components/composer/ReplyBody';
import { demoUsers } from '@/data/index';
import { VerifiedBadge, isUserVerified, SubscriptionBadge, getUserSubscriptionTier, normalizeTier } from '@/components/VerifiedBadge';
import { useReplies } from '@/contexts/ReplyContext';
import { useLanguage } from '@/contexts/LanguageContext';

interface PostDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  post: Post;
  onLike: () => void;
  onRepost: () => void;
  onShare: () => void;
  onComment: (content: string) => void;
}

export function PostDetailModal({
  isOpen,
  onClose,
  post,
  onLike,
  onRepost,
  onShare,
  onComment
}: PostDetailModalProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [comment, setComment] = useState('');
  const [showComments, setShowComments] = useState(true);
  const { getRepliesForPost, addReply, getReplyCount } = useReplies();

  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
  // Find author from all sources including embedded post data
  const author = demoUsers.find(u => u.id === post.userId) ||
                 allUsers.find((u: any) => u.id === post.userId) ||
                 (user?.id === post.userId ? user : null) ||
                 (post.authorName ? {
                   id: post.userId,
                   name: post.authorName,
                   username: post.authorHandle || 'user',
                   avatar: post.authorAvatar || null,
                 } : null);

  // Get real replies from context
  const replies = getRepliesForPost(post.id);
  const totalReplyCount = getReplyCount(post.id);

  const handleSubmit = () => {
    if (comment.trim()) {
      addReply(post.id, comment.trim());
      onComment(comment.trim());
      setComment('');
    }
  };

  // Resolve media URL: check post.media first, then post.videos[]
  const resolveMediaUrl = (): { url: string; isVideo: boolean } | null => {
    // Try post.media
    if (post.media) {
      const url = Array.isArray(post.media) ? post.media[0] : post.media as string;
      if (url && url.length > 0) {
        const isVid = !!(url.match(/\.(mp4|webm|ogg|mov)$/i)) ||
                      url.includes('video') ||
                      url.startsWith('data:video/') ||
                      (post as any).mediaType === 'video';
        return { url, isVideo: isVid };
      }
    }
    // Try post.videos[]
    const videos = (post as any).videos;
    if (Array.isArray(videos) && videos.length > 0 && videos[0]) {
      return { url: videos[0], isVideo: true };
    }
    return null;
  };

  const mediaResolved = resolveMediaUrl();
  const isVideoPost = (post as any).mediaType === 'video';

  const tier = normalizeTier((post as any).authorSubscriptionTier) ?? getUserSubscriptionTier(post.userId || '');

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10001] bg-background backdrop-blur-sm">
      <div className="flex h-full">
        {/* Main Content */}
        <div className="flex-1 flex flex-col max-w-2xl mx-auto border-x border-border">
          {/* Header */}
          <div className="flex items-center gap-4 p-4 border-b border-border">
            <button
              onClick={onClose}
              className="p-2 hover:bg-accent rounded-full transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-xl font-bold">{t('feed.post', 'Post')}</h1>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {/* Post Detail */}
            <div className="p-4 border-b border-border">
              <div className="flex gap-3 mb-4">
                <Avatar className="w-12 h-12 flex-shrink-0">
                  <AvatarImage src={author?.avatar} />
                  <AvatarFallback>{author?.name?.charAt(0) || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  {/* Name + badge inline, tight */}
                  <div className="flex items-center gap-0.5 flex-wrap mb-0.5">
                    <span className="font-bold text-base leading-tight">{author?.name}</span>
                    {tier && <SubscriptionBadge tier={tier} size={13} />}
                    {isUserVerified(post.userId) && <VerifiedBadge size={14} />}
                    <span className="text-muted-foreground text-sm ml-1">@{author?.username}</span>
                  </div>
                  <Button variant="outline" size="sm" className="rounded-full h-7 text-xs px-3 mt-1">
                    {t('feed.subscribe', 'Subscribe')}
                  </Button>
                </div>
                <button className="p-2 hover:bg-accent rounded-full transition-colors flex-shrink-0">
                  <MoreHorizontal className="w-5 h-5" />
                </button>
              </div>

              <div className="mb-4">
                <p className="text-xl leading-relaxed mb-4">{post.content}</p>
                {/* Code snippets in post detail */}
                {(post as any).codeSnippets && (post as any).codeSnippets.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    {(post as any).codeSnippets.map((snippet: any, i: number) => (
                      <CodeSnippetBlock key={snippet.id || i} snippet={snippet} />
                    ))}
                  </div>
                )}
                {/* Media (video or image) */}
                {mediaResolved ? (
                  <div className="rounded-2xl overflow-hidden mb-4">
                    {/* Both contain, per the media spec: this box is capped at
                        max-h-96 regardless of the file, so cropping to fill it
                        would cut a tall photo or a wide clip. Bars on the black
                        background are the intended result. */}
                    {mediaResolved.isVideo ? (
                      <video
                        src={mediaResolved.url}
                        controls
                        className="w-full max-h-96 bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={mediaResolved.url}
                        alt=""
                        className="w-full max-h-96 bg-black object-contain"
                      />
                    )}
                  </div>
                ) : isVideoPost ? (
                  /* Video was uploaded but got stripped due to storage limit */
                  <div className="rounded-2xl overflow-hidden mb-4 bg-black/80 flex items-center justify-center" style={{ minHeight: 140 }}>
                    <span className="text-white/60 text-sm">📹 Video unavailable (storage limit)</span>
                  </div>
                ) : null}
              </div>

              {/* Timestamp and Views */}
              <div className="flex items-center gap-4 text-muted-foreground text-sm mb-4 pb-4 border-b border-border">
                <span>{new Date(post.timestamp).toLocaleString()}</span>
                <span>•</span>
                <span>{formatCompactNumber(Math.floor(Math.random() * 100000 + 10000))} Views</span>
              </div>

              {/* Engagement Stats */}
              <div className="flex items-center gap-6 text-sm mb-4 pb-4 border-b border-border">
                <span><strong>{formatCompactNumber(Math.max(totalReplyCount, post.comments ?? 0))}</strong> {t('feed.replies', 'Replies')}</span>
                <span><strong>{formatCompactNumber(post.reposts)}</strong> {t('feed.reposts', 'Reposts')}</span>
                <span><strong>{formatCompactNumber(post.likes)}</strong> {t('feed.likes', 'Likes')}</span>
                <span><strong>{formatCompactNumber(Math.floor(Math.random() * 1000))}</strong> {t('feed.bookmarks', 'Bookmarks')}</span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-around py-2 mb-4 border-b border-border">
                <button
                  onClick={() => setShowComments(!showComments)}
                  className="flex items-center gap-2 p-3 hover:bg-accent rounded-full transition-colors text-muted-foreground hover:text-blue-500"
                >
                  <ReplyIcon className="w-5 h-5" />
                </button>
                <button
                  onClick={onRepost}
                  className={`flex items-center gap-2 p-3 hover:bg-accent rounded-full transition-colors ${
                    post.isReposted ? 'text-pink-500' : 'text-muted-foreground hover:text-green-500'
                  }`}
                >
                  <Repeat2 className="w-5 h-5" />
                </button>
                <button
                  onClick={onLike}
                  className={`flex items-center gap-2 p-3 hover:bg-accent rounded-full transition-colors ${
                    post.isLiked ? 'text-red-500' : 'text-muted-foreground hover:text-red-500'
                  }`}
                >
                  <Heart className={`w-5 h-5 ${post.isLiked ? 'fill-current' : ''}`} />
                </button>
                <button className="flex items-center gap-2 p-3 hover:bg-accent rounded-full transition-colors text-muted-foreground hover:text-blue-500">
                  <Bookmark className="w-5 h-5" />
                </button>
                <button
                  onClick={onShare}
                  className="flex items-center gap-2 p-3 hover:bg-accent rounded-full transition-colors text-muted-foreground hover:text-blue-500"
                >
                  <Share className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Reply Section */}
            <div className="p-4 border-b border-border">
              <div className="flex gap-3">
                <Avatar className="w-10 h-10">
                  <AvatarImage src={user?.avatar} />
                  <AvatarFallback>{user?.name?.charAt(0) || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <Textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t('reply.placeholder', 'Post your reply')}
                    className="min-h-[60px] border-none p-0 text-lg placeholder:text-muted-foreground resize-none focus-visible:ring-0"
                  />
                  <div className="flex justify-end mt-2">
                    <Button
                      onClick={handleSubmit}
                      disabled={!comment.trim()}
                      className="px-6 rounded-full"
                    >
                      {t('feed.reply', 'Reply')}
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {/* Comments - real from ReplyContext */}
            {showComments && (
              <div id="post-detail-comments" className="divide-y divide-border">
                {replies.length === 0 && (
                  <div className="p-6 text-center text-muted-foreground text-sm">
                    {t('reply.no_replies_be_first', 'No replies yet. Be the first to reply!')}
                  </div>
                )}
                {replies.map((reply) => {
                  const replyAuthor = reply.authorName ? {
                    name: reply.authorName,
                    username: reply.authorHandle || 'user',
                    avatar: reply.authorAvatar || null,
                  } : (
                    demoUsers.find(u => u.id === reply.userId) ||
                    allUsers.find((u: any) => u.id === reply.userId) ||
                    (user?.id === reply.userId ? { name: user.name, username: user.username, avatar: user.avatar } : null)
                  );
                  return (
                    <div key={reply.id} className="p-4 hover:bg-accent/50 transition-colors">
                      <div className="flex gap-3">
                        <Avatar className="w-10 h-10">
                          <AvatarImage src={replyAuthor?.avatar} />
                          <AvatarFallback>{replyAuthor?.name?.[0] || 'U'}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1">
                          <div className="flex items-center gap-1 mb-1 flex-wrap">
                            <span className="font-semibold text-sm">{replyAuthor?.name || 'User'}</span>
                            {isUserVerified(reply.userId) && <VerifiedBadge size={13} />}
                            <span className="text-muted-foreground text-sm">@{replyAuthor?.username || 'user'}</span>
                            <span className="text-muted-foreground text-xs">• {getRelativeTime(reply.timestamp)}</span>
                          </div>
                          <ReplyBody content={reply.content} className="mb-2 text-sm" />
                          <div className="flex items-center gap-6 text-muted-foreground">
                            <button className="flex items-center gap-1 hover:text-blue-500 transition-colors">
                              <ReplyIcon className="w-4 h-4" />
                              <span className="text-xs">{reply.replies?.length || 0}</span>
                            </button>
                            <button className="flex items-center gap-1 hover:text-red-500 transition-colors">
                              <Heart className="w-4 h-4" />
                              <span className="text-xs">{reply.likes || 0}</span>
                            </button>
                            <button className="flex items-center gap-1 hover:text-blue-500 transition-colors">
                              <Share className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
