import React, { useState } from 'react';
import { Bookmark, Heart, MessageSquare, Repeat2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Reply } from '@/contexts/ReplyContext';
import { useAuth } from '@/hooks/useAuth';
import { useReplies } from '@/contexts/ReplyContext';
import { formatCompactNumber } from '@/lib/index';
import { cn } from '@/lib/utils';
import { XReplyModal, type ReplyThreadPart } from './XReplyModal';
import { ShareModal } from './ShareModal';

interface ReplyActionsProps {
  reply: Reply;
  postId: string;
  onReplySubmit?: (content: string, parentReplyId: string) => void;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function ReplyActions({ 
  reply, 
  postId, 
  onReplySubmit, 
  size = 'sm',
  className 
}: ReplyActionsProps) {
  const { user } = useAuth();
  const {
    toggleReplyLike,
    toggleReplyRepost,
    toggleReplySave,
    isReplyLiked,
    isReplyReposted,
    isReplySaved,
    getReplyCounts,
    addReply,
  } = useReplies();
  // Live counts (survive the hero living outside any bucket).
  const counts = getReplyCounts(reply);

  const [showReplyModal, setShowReplyModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  // Sizing copied VERBATIM from UniversalPostActions so a reply's action bar is
  // pixel-identical to a post's — a reply IS a post (client 2026-08-05: "the
  // like button is not proper on the reply").
  const iconSizes = {
    sm: 'w-[18px] h-[18px]',
    md: 'w-5 h-5',
    lg: 'w-6 h-6'
  };

  const textSizes = {
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base'
  };

  const buttonClass = 'h-10 px-3 hover:bg-muted/50 text-muted-foreground hover:text-foreground';

  // Handle reply to this specific reply
  const handleReplyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('💬 Opening reply modal for reply:', reply.id);
    setShowReplyModal(true);
  };

  // Handle like
  const handleLikeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('❤️ Liking reply:', reply.id);
    toggleReplyLike(postId, reply.id);
  };

  // Handle repost
  const handleRepostClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('🔄 Reposting reply:', reply.id);
    toggleReplyRepost(postId, reply.id);
  };

  // Handle share
  const handleShareClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    console.log('📤 Sharing reply:', reply.id);
    setShowShareModal(true);
  };

  // Create a mock post object for the reply modal
  const replyAsPost = {
    id: reply.id,
    userId: reply.userId,
    authorName: reply.authorName,
    authorHandle: reply.authorHandle,
    authorAvatar: reply.authorAvatar,
    content: reply.content,
    timestamp: reply.timestamp,
    likes: reply.likes,
    reposts: reply.reposts || 0,
    shares: reply.shares || 0,
    comments: 0,
    media: undefined as string | undefined,
    isLiked: isReplyLiked(reply.id),
    isReposted: isReplyReposted(reply.id),
    replySettings: { permission: 'everyone' as const, canChange: false }
  };

  return (
    <>
      <div className={cn('flex items-center justify-between w-full gap-1', className)}>
        {/* Reply */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0 hover:text-blue-500')}
          onClick={handleReplyClick}
        >
          <MessageSquare className={cn(iconSizes[size], 'stroke-2 flex-shrink-0')} />
          <span className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}>
            {formatCompactNumber(reply.repliesCount ?? 0)}
          </span>
        </Button>

        {/* Repost */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0 hover:text-green-600')}
          style={{ color: isReplyReposted(reply.id) ? '#00BA7C' : undefined }}
          onClick={handleRepostClick}
        >
          <Repeat2 className={cn(iconSizes[size], 'flex-shrink-0')} />
          <span className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}>
            {formatCompactNumber(counts.reposts)}
          </span>
        </Button>

        {/* Like — same pink as a post's, and the count ALWAYS shows. */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0')}
          style={{ color: isReplyLiked(reply.id) ? '#F91880' : undefined }}
          onClick={handleLikeClick}
        >
          <Heart
            className={cn(iconSizes[size], 'flex-shrink-0')}
            style={{
              color: isReplyLiked(reply.id) ? '#F91880' : undefined,
              fill: isReplyLiked(reply.id) ? '#F91880' : 'none',
            }}
          />
          <span
            className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}
            style={{ color: isReplyLiked(reply.id) ? '#F91880' : undefined }}
          >
            {formatCompactNumber(counts.likes)}
          </span>
        </Button>

        {/* Share — icon only, like a post's. */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0 hover:text-blue-500')}
          onClick={handleShareClick}
        >
          <Share2 className={cn(iconSizes[size], 'flex-shrink-0')} />
        </Button>

        {/* Save */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0')}
          style={{ color: isReplySaved(reply.id) ? '#1D9BF0' : undefined }}
          onClick={(e) => {
            e.stopPropagation();
            if (!user) return;
            void toggleReplySave(reply.id);
          }}
          aria-label={isReplySaved(reply.id) ? 'Unsave reply' : 'Save reply'}
        >
          <Bookmark
            className={cn(iconSizes[size], 'flex-shrink-0')}
            style={{
              color: isReplySaved(reply.id) ? '#1D9BF0' : undefined,
              fill: isReplySaved(reply.id) ? '#1D9BF0' : 'none',
            }}
          />
        </Button>
      </div>

      {/* Reply Modal - X.com style for replying to this specific reply */}
      <XReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        post={replyAsPost}
        onReplySubmit={(content, _media, _gif, _poll, _scheduledFor, _location, threadParts?: ReplyThreadPart[]) => {
          // Self-sufficient by default: without a host-supplied handler this
          // used to call `onReplySubmit?.()` on nothing and DROP the reply the
          // user just typed (client 2026-08-05 — the modal closed, the reply
          // never existed). Hosts may still override to add their own
          // optimistic bookkeeping.
          if (onReplySubmit) onReplySubmit(content, reply.id);
          else if (content.trim()) void addReply(postId, content, reply.id);
          // Extra parts of a threaded reply are chained onto the first one, so
          // nothing the user typed is silently dropped.
          if (threadParts && threadParts.length > 0) {
            void (async () => {
              let parentId: string | undefined = reply.id;
              for (const part of threadParts) {
                if (!parentId) break;
                const created = await addReply(postId, part.content, parentId);
                parentId = created?.id;
              }
            })();
          }
          setShowReplyModal(false);
        }}
      />

      {/* Share Modal */}
      {showShareModal && (
        <ShareModal 
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          post={replyAsPost}
        />
      )}
    </>
  );
}