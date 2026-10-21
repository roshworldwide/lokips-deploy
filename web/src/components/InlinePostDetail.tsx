import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Eye } from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { Post } from '@/lib/index';
import { formatCompactNumber, getRelativeTime } from '@/lib/index';
import { demoUsers } from '@/data/index';
import { UniversalPostActions } from './UniversalPostActions';
import { ReplyPermissionIndicator } from './ReplySettings';
import { useReplies, Reply } from '@/contexts/ReplyContext';
import { ReplyActions } from './ReplyActions';
import { ShareModal } from './ShareModal';
import { cn } from '@/lib/utils';
import { ReplyBody } from '@/components/composer/ReplyBody';
import { FeedVideo } from '@/components/feed/FeedVideo';
import { useComposerMedia } from '@/components/composer/useComposerMedia';
import { ComposerAttachments, ComposerToolbar } from '@/components/composer/ComposerMedia';
import { buildReplyContent } from '@/lib/composer/attachments';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { VerifiedBadge, isUserVerified, SubscriptionBadge, getUserSubscriptionTier, normalizeTier } from '@/components/VerifiedBadge';

interface InlinePostDetailProps {
  post: Post;
  onBack: () => void;
  onLike: () => void;
  onRepost: () => void;
  onShare: () => void;
  onComment: (content: string) => void;
}

export function InlinePostDetail({
  post, 
  onBack, 
  onLike, 
  onRepost, 
  onShare, 
  onComment 
}: InlinePostDetailProps) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { getRepliesForPost, addReply, getReplyCount, loadReplies } = useReplies();
  const navigate = useNavigate();
  const { posts } = usePostDistribution();
  // Scroll container ref — padded by the keyboard height on mobile so the reply
  // composer at the bottom isn't hidden behind the on-screen keyboard.
  const scrollRef = useRef<HTMLDivElement>(null);
  useKeyboardInset(scrollRef);

  // Lazy-load replies for this post the first time the detail view mounts.
  React.useEffect(() => {
    void loadReplies(post.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);
  
  // Get thread posts if this is part of a thread
  const threadPosts = post.threadId 
    ? posts
        .filter(p => p.threadId === post.threadId)
        .sort((a, b) => (a.threadPosition || 0) - (b.threadPosition || 0))
    : [post];
  
  // Local state
  const [newReply, setNewReply] = useState('');
  // Same media/code state the post composer uses, so a reply can carry
  // everything a post can.
  const replyMedia = useComposerMedia();
  const [isReplyOpen, setIsReplyOpen] = useState(false);
  const [expandedReplies, setExpandedReplies] = useState<Set<string>>(new Set());
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [shareModal, setShareModal] = useState<{
    isOpen: boolean;
    reply?: Reply;
  }>({ isOpen: false });

  // Find author from multiple sources
  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
  const author = demoUsers.find(u => u.id === post.userId) ||
                 allUsers.find((u: any) => u.id === post.userId) ||
                 (user?.id === post.userId ? user : null) ||
                 // Fallback: create user object from post's embedded author data
                 (post.authorName ? {
                   id: post.userId,
                   name: post.authorName,
                   username: post.authorHandle || 'user',
                   avatar: post.authorAvatar || null,
                 } : null);
  const replies = getRepliesForPost(post.id);
  const totalReplyCount = getReplyCount(post.id);
  
  // Debug logging
  console.log('🔍 InlinePostDetail Debug:', {
    postId: post.id,
    threadId: post.threadId,
    threadPostsCount: threadPosts.length,
    repliesCount: replies.length,
    totalReplyCount,
    replies: replies.map(r => ({ id: r.id, content: r.content.substring(0, 50), hasSubReplies: r.replies?.length || 0 }))
  });

  // Handle main reply submission. addReply is now async — clear the input
  // immediately (optimistic) and let ReplyContext drive insert + revert.
  // Attachments (images/video uploaded to /uploads, code snippets) are folded
  // into the reply's `content` — see lib/composer/attachments.ts.
  const handleReplySubmit = async () => {
    const text = newReply.trim();
    if (!text && !replyMedia.hasAny) return;
    if (replyMedia.uploading > 0) return;
    const content = buildReplyContent(text, {
      images: replyMedia.images,
      videos: replyMedia.videos,
      codeSnippets: replyMedia.codeSnippets,
    });
    setNewReply('');
    replyMedia.reset();
    onComment(content);
    await addReply(post.id, content);
  };

  // A reply is postable with attachments alone (an image or code snippet is a
  // complete reply), matching the post composer.
  const canSubmitReply = (!!newReply.trim() || replyMedia.hasAny) && replyMedia.uploading === 0;

  // Handle nested reply submission from modal (X.com style)
  const handleNestedReplySubmit = async (content: string, parentId: string) => {
    if (!content?.trim()) return;
    const reply = await addReply(post.id, content, parentId);
    if (reply) console.log('✅ Nested reply added:', reply.id, 'to parent:', parentId);
  };

  // Handle inline reply submit (for the old inline system)
  const handleInlineReplySubmit = async (parentId: string) => {
    const replyContent = replyTexts[parentId];
    if (!replyContent?.trim()) return;
    setReplyTexts((prev) => {
      const next = { ...prev };
      delete next[parentId];
      return next;
    });
    setReplyingTo(null);
    const reply = await addReply(post.id, replyContent, parentId);
    if (reply) console.log('✅ Inline reply submitted:', reply.id);
  };

  // Toggle reply expansion - X.com style: click on reply text to expand
  const toggleReplyExpansion = (replyId: string) => {
    setExpandedReplies(prev => {
      const newSet = new Set(prev);
      if (newSet.has(replyId)) {
        newSet.delete(replyId);
      } else {
        newSet.add(replyId);
      }
      return newSet;
    });
  };

  // Handle reply actions
  const handleReplyToReply = (replyId: string) => {
    setReplyingTo(replyingTo === replyId ? null : replyId);
  };

  const handleShareReply = (reply: Reply) => {
    setShareModal({ isOpen: true, reply });
  };

  // Render a single reply
  const renderReply = (reply: Reply, level: number = 0) => {
    // Use author info from reply object first, then fallback to user lookup
    const replyAuthor = reply.authorName ? {
      id: reply.userId,
      name: reply.authorName,
      username: reply.authorHandle || 'user',
      avatar: reply.authorAvatar || null,
    } : (
      demoUsers.find(u => u.id === reply.userId) ||
      allUsers.find((u: any) => u.id === reply.userId) ||
      (user?.id === reply.userId ? user : null) ||
      // Fallback: create basic user object
      {
        id: reply.userId,
        name: 'User',
        username: 'user',
        avatar: null,
      }
    );
    const isExpanded = expandedReplies.has(reply.id);
    const hasReplies = reply.replies && reply.replies.length > 0;
    const isAuthorReply = reply.userId === post.userId;
    const isReplying = replyingTo === reply.id;
    
    // Debug nested replies
    if (hasReplies) {
      console.log('🔍 Reply with sub-replies:', {
        replyId: reply.id,
        content: reply.content.substring(0, 30),
        subRepliesCount: reply.replies.length,
        isExpanded,
        level
      });
    }

    return (
      <div 
        key={reply.id} 
        className="border-t border-border/50"
      >
        <div className={cn("py-3 px-4", level > 0 && "ml-6")}>
          <div className="flex gap-3">
            <Avatar className="w-10 h-10 flex-shrink-0">
              <AvatarImage src={replyAuthor?.avatar} />
              <AvatarFallback>{replyAuthor?.name?.[0] || 'U'}</AvatarFallback>
            </Avatar>
            
            <div className="flex-1 min-w-0">
              {/* Reply Header */}
              <div className="flex items-center gap-1 mb-1 min-w-0">
                <span className="font-medium text-xs sm:text-sm truncate flex-shrink-0">{replyAuthor?.name || 'User'}</span>
                <span className="text-xs text-muted-foreground truncate flex-1 min-w-0">@{replyAuthor?.username || 'user'}</span>
                {isAuthorReply && (
                  <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                    Author
                  </span>
                )}
                <span className="text-xs text-muted-foreground">·</span>
                <span className="text-xs text-muted-foreground">
                  {getRelativeTime(reply.timestamp)}
                </span>
              </div>
              
              {/* "Replying to @handles" */}
              {post.authorHandle && (
                <div className="text-sm text-muted-foreground mb-1">
                  Replying to{' '}
                  <span className="text-primary hover:underline cursor-pointer">
                    @{post.authorHandle}
                  </span>
                </div>
              )}
              
              {/* Reply Content */}
              <div className="text-sm text-foreground mb-2">
                <ReplyBody content={reply.content} />
              </div>
              
              {/* X.com Style Reply Actions */}
              <ReplyActions
                reply={reply}
                postId={post.id}
                onReplySubmit={handleNestedReplySubmit}
                size="sm"
              />
              
              {/* No "View N replies" button: tapping the reply itself already
                  opens its thread, so the extra affordance was redundant
                  (client 2026-07-29, issue 5). The reply's own count lives in
                  ReplyActions above. */}
              
              {/* Inline Reply Input */}
              <AnimatePresence>
              {isReplying && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: -10 }}
                  animate={{ 
                    opacity: 1, 
                    height: 'auto', 
                    y: 0,
                    transition: {
                      duration: 0.3,
                      ease: [0.4, 0.0, 0.2, 1],
                      height: { duration: 0.4 }
                    }
                  }}
                  exit={{ 
                    opacity: 0, 
                    height: 0, 
                    y: -10,
                    transition: {
                      duration: 0.2,
                      ease: [0.4, 0.0, 1, 1]
                    }
                  }}
                  className="mt-3 space-y-2"
                >
                  <div className="flex gap-3 py-2">
                    <Avatar className="w-8 h-8 flex-shrink-0">
                      <AvatarImage src={user?.avatar} />
                      <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 space-y-3">
                      <Textarea
                        value={replyTexts[reply.id] || ''}
                        onChange={(e) => setReplyTexts(prev => ({
                          ...prev,
                          [reply.id]: e.target.value
                        }))}
                        placeholder={`Replying to @${replyAuthor?.username || 'user'}`}
                        className="min-h-[80px] text-base resize-none border-none p-0 focus-visible:ring-0 bg-transparent"
                        autoFocus
                      />
                      <div className="flex justify-between items-center">
                        <div className="text-xs text-muted-foreground">
                          Replying to @{replyAuthor?.username || 'user'}
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setReplyingTo(null)}
                            className="h-8"
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleInlineReplySubmit(reply.id)}
                            disabled={!(replyTexts[reply.id] || '').trim()}
                            className="h-8"
                          >
                            Reply
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            
          </div>
        </div>
        </div>
      </div>
    );
  };

  return (
    <motion.div
      ref={scrollRef}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="w-full flex-1 overflow-y-auto bg-background"
      style={{ height: '100dvh' }}
    >
      <div className="max-w-2xl mx-auto">
        {/* Header - Single header only */}
        <div className="sticky top-0 z-50 bg-background border-b px-4 py-3 shadow-md">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="h-10 w-10 p-0 hover:bg-muted rounded-full flex items-center justify-center bg-muted/50 border border-border"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <div>
              <h1 className="font-semibold text-lg">{t('compose.post', 'Post')}</h1>
            </div>
          </div>
        </div>

        {/* Thread Posts (if this is a thread) or Original Post */}
        <div className="border-b">
          {threadPosts.map((threadPost, index) => {
            const threadAuthor =
              demoUsers.find(u => u.id === threadPost.userId) ||
              allUsers.find((u: any) => u.id === threadPost.userId) ||
              (user?.id === threadPost.userId ? user : null) ||
              (threadPost.authorName ? {
                id: threadPost.userId,
                name: threadPost.authorName,
                username: threadPost.authorHandle || 'user',
                avatar: threadPost.authorAvatar || null,
              } : null);
            const isLastInThread = index === threadPosts.length - 1;
            
            return (
              <div key={threadPost.id}>
                <div className="p-4 sm:p-6">
                  <div className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <Avatar className="w-12 h-12 flex-shrink-0">
                        <AvatarImage src={threadAuthor?.avatar} />
                        <AvatarFallback>{threadAuthor?.name?.[0] || 'U'}</AvatarFallback>
                      </Avatar>
                      {/* Thread connector line */}
                      {!isLastInThread && (
                        <div className="w-0.5 flex-1 bg-border mt-2" style={{ minHeight: '32px' }} />
                      )}
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-0.5 mb-2 min-w-0 flex-wrap">
                        <span className="font-semibold text-sm sm:text-base flex-shrink-0">{threadAuthor?.name || 'User'}</span>
                        {(() => { const t = normalizeTier((threadPost as any).authorSubscriptionTier) ?? getUserSubscriptionTier(threadPost.userId || ''); return t ? <SubscriptionBadge tier={t} size={13} /> : null; })()}
                        {isUserVerified(threadPost.userId) && <VerifiedBadge size={14} />}
                        <span className="text-muted-foreground text-sm ml-1 flex-shrink-0">@{threadAuthor?.username || 'user'}</span>
                      </div>
                      
                      <p className="text-lg mb-4 leading-relaxed">{threadPost.content}</p>
                      
                      {/* ✅ Render media (handles both images and videos) */}
                      {threadPost.media && (() => {
                        const mediaUrl = Array.isArray(threadPost.media) ? threadPost.media[0] : threadPost.media;
                        const isVideo = mediaUrl.match(/\.(mp4|webm|ogg|mov)$/i) || 
                                       mediaUrl.includes('video') || 
                                       mediaUrl.startsWith('data:video/');
                        
                        return isVideo ? (
                          // Same behaviour as the feed: autoplays in view,
                          // mute toggle lower-right, tap opens the Videos
                          // surface, back returns HERE (feedReturn).
                          <FeedVideo
                            src={mediaUrl}
                            postId={threadPost.id}
                            className="w-full rounded-xl mb-4"
                          />
                        ) : (
                          <img 
                            src={mediaUrl} 
                            alt="" 
                            className="rounded-xl max-w-full h-auto mb-4" 
                          />
                        );
                      })()}
                      
                      {/* Images - Only render if media is not already showing */}
                      {!threadPost.media && (threadPost as any).images && (threadPost as any).images.length > 0 && (
                        <div className="mb-4 grid gap-2 rounded-xl overflow-hidden">
                          {(threadPost as any).images.map((image: string, imgIndex: number) => (
                            <img 
                              key={imgIndex}
                              src={image} 
                              alt="" 
                              // Contain, per the media spec. These stack full
                              // width, so each is a single piece of media and
                              // must not be cropped to the height cap.
                              className="w-full max-h-[400px] bg-black object-contain"
                            />
                          ))}
                        </div>
                      )}
                      
                      {/* Videos - Only render if media is not already showing */}
                      {!threadPost.media && (threadPost as any).videos && (threadPost as any).videos.length > 0 && (
                        <div className="mb-4 space-y-3">
                          {(threadPost as any).videos.map((video: string, vidIndex: number) => (
                            <FeedVideo
                              key={vidIndex}
                              src={video}
                              postId={threadPost.id}
                              className="w-full rounded-xl"
                            />
                          ))}
                        </div>
                      )}
                      
                      <div className="text-muted-foreground text-sm flex items-center gap-4">
                        <span>
                          {new Date(threadPost.timestamp).toLocaleTimeString('en-US', { 
                            hour: 'numeric', 
                            minute: '2-digit',
                            hour12: true 
                          })} · {new Date(threadPost.timestamp).toLocaleDateString('en-US', { 
                            month: 'short', 
                            day: 'numeric', 
                            year: 'numeric' 
                          })}
                        </span>
                        {/* Views — same row as Android/iOS post detail */}
                        <span className="flex items-center gap-1">
                          <Eye className="w-4 h-4" />
                          {formatCompactNumber(threadPost.impressions ?? 0)} views
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Show stats and actions only on the last thread post */}
                {isLastInThread && (
                  <div className="px-6 pb-6">
                    {/* Reply Permission Indicator */}
                    <div className="mb-4">
                      <ReplyPermissionIndicator 
                        permission="everyone" // Default for demo
                        size="sm"
                      />
                    </div>
                    
                    {/* Post Stats */}
                    <div className="flex items-center gap-6 py-3 text-sm text-muted-foreground border-y">
                      <span>
                        <span className="font-semibold text-foreground">
                          {formatCompactNumber(totalReplyCount)}
                        </span> Replies
                      </span>
                      <span>
                        <span className="font-semibold text-foreground">
                          {formatCompactNumber(post.reposts || 0)}
                        </span> Reposts
                      </span>
                      <span>
                        <span className="font-semibold text-foreground">
                          {formatCompactNumber(post.likes)}
                        </span> Likes
                      </span>
                    </div>
                    
                    {/* Post Actions */}
                    <div className="py-3">
                      <UniversalPostActions 
                        post={post}
                        onComment={() => {
                          // Focus on reply input
                          const replyInput = document.querySelector('textarea[placeholder*="Post your reply"]') as HTMLTextAreaElement;
                          replyInput?.focus();
                        }}
                        size="lg"
                        variant="default"
                        impressionsCount={post.impressions ?? 0}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Main Reply Input - X.com Style with Collapsed/Expanded States */}
        <div className="border-t border-border">
          {!isReplyOpen && (
            /* STATE 1: COLLAPSED - Pill-shaped clickable area */
            <div 
              onClick={() => setIsReplyOpen(true)}
              className="p-4 cursor-text"
            >
              <div 
                className="flex items-center gap-3 px-4 py-3 border border-border rounded-full hover:bg-muted/30 transition-colors"
              >
                <Avatar className="w-10 h-10 flex-shrink-0">
                  <AvatarImage src={user?.avatar} />
                  <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
                </Avatar>
                <span className="text-muted-foreground text-base">Post your reply</span>
              </div>
            </div>
          )}
          
          {/* STATE 2: EXPANDED - Full reply composer */}
          {isReplyOpen && (
            <div className="p-4">
              {/* "Replying to @handles" line */}
              <div className="mb-2 text-sm text-muted-foreground">
                Replying to{' '}
                <span className="text-primary hover:underline cursor-pointer">
                  @{post.authorHandle || author?.username || 'user'}
                </span>
              </div>
              
              {/* Avatar + Textarea */}
              <div className="flex gap-3">
                <Avatar className="w-10 h-10 flex-shrink-0">
                  <AvatarImage src={user?.avatar} />
                  <AvatarFallback>{user?.name?.[0] || 'U'}</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <Textarea
                    value={newReply}
                    onChange={(e) => setNewReply(e.target.value)}
                    onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'center' })}
                    placeholder={t('reply.placeholder', 'Post your reply')}
                    className="min-h-[52px] text-xl resize-none border-none shadow-none p-0 focus-visible:ring-0 focus-visible:ring-offset-0 bg-transparent"
                    style={{ outline: 'none', boxShadow: 'none', fontSize: '20px', lineHeight: '1.4' }}
                    autoFocus
                  />
                </div>
              </div>
              
              {/* Attachment previews (images / video / code snippets) */}
              <div className="pl-[52px]">
                <ComposerAttachments media={replyMedia} />
              </div>

              {/* Toolbar + Reply Button — the toolbar is the same component the
                  post composer uses, so a reply supports media, code snippets
                  and emoji exactly like a post does. */}
              <div className="flex items-center justify-between mt-3 pl-[52px]">
                <ComposerToolbar
                  media={replyMedia}
                  onEmoji={(emoji) => setNewReply((prev) => prev + emoji)}
                />

                {/* Reply Button */}
                <Button
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleReplySubmit();
                    setIsReplyOpen(false);
                  }}
                  disabled={canSubmitReply === false}
                  className="rounded-full px-5 h-9"
                  style={{
                    background: canSubmitReply ? '#1D9BF0' : 'rgba(29,155,240,0.5)',
                    color: '#FFFFFF',
                    cursor: canSubmitReply ? 'pointer' : 'not-allowed',
                    fontWeight: 700,
                    opacity: canSubmitReply ? 1 : 0.5
                  }}
                >
                  {replyMedia.uploading > 0 ? 'Uploading…' : 'Reply'}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Replies List */}
        <motion.div
          id="post-detail-comments"
          initial="hidden"
          animate="visible"
          variants={{
            hidden: { opacity: 0 },
            visible: {
              opacity: 1,
              transition: {
                staggerChildren: 0.1,
                delayChildren: 0.2
              }
            }
          }}
        >
          {replies.map((reply, index) => (
            <motion.div
              key={reply.id}
              variants={{
                hidden: { opacity: 0, y: 20 },
                visible: { 
                  opacity: 1, 
                  y: 0,
                  transition: {
                    duration: 0.4,
                    ease: [0.4, 0.0, 0.2, 1]
                  }
                }
              }}
            >
              {renderReply(reply)}
            </motion.div>
          ))}
        </motion.div>

        {/* Empty State */}
        {replies.length === 0 && (
          <div className="p-12 text-center text-muted-foreground">
            <ReplyIcon className="w-16 h-16 mx-auto mb-4 opacity-30" />
            <p className="text-lg mb-2">{t('reply.no_replies', 'No replies yet')}</p>
            <p className="text-sm">{t('reply.be_first', 'Be the first to reply.')}</p>
          </div>
        )}
      </div>

      {/* Share Modal for Replies */}
      {shareModal.reply && (
        <ShareModal
          isOpen={shareModal.isOpen}
          onClose={() => setShareModal({ isOpen: false })}
          post={{
            ...shareModal.reply,
            userId: shareModal.reply.userId,
            comments: shareModal.reply.replies?.length || 0,
            reposts: shareModal.reply.reposts,
            shares: shareModal.reply.shares || 0
          } as any}
        />
      )}
    </motion.div>
  );
}