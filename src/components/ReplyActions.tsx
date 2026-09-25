import React, { useState } from 'react';
import { Heart, MessageSquare, Repeat2, Share2 } from 'lucide-react';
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
    isReplyLiked,
    isReplyReposted,
    addReply,
  } = useReplies();

  const [showReplyModal, setShowReplyModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

  // Size configurations
  const iconSizes = {
    sm: 'w-3 h-3',
    md: 'w-4 h-4',
    lg: 'w-5 h-5'
  };

  const textSizes = {
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base'
  };

  const buttonClass = 'h-7 px-2 hover:bg-muted/50 text-muted-foreground hover:text-foreground';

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
    authorIsBot: reply.authorIsBot,
    authorBotLabel: reply.authorBotLabel,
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
      <div className={cn('flex items-center gap-4 text-muted-foreground', className)}>
        {/* Reply Button - Opens modal for quick reply */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'hover:text-blue-500 hover:bg-blue-500/10')}
          onClick={handleReplyClick}
        >
          <MessageSquare className={iconSizes[size]} />
          {reply.replies && reply.replies.length > 0 && (
            <span className={textSizes[size]}>
              {formatCompactNumber(reply.replies.length)}
            </span>
          )}
        </Button>

        {/* Repost Button */}
        <Button 
          variant="ghost" 
          size="sm" 
          className={cn(
            buttonClass,
            'hover:text-pink-500 hover:bg-pink-500/10',
            isReplyReposted(reply.id) ? 'text-pink-500' : ''
          )}
          onClick={handleRepostClick}
        >
          <Repeat2 className={cn(
            iconSizes[size], 
            isReplyReposted(reply.id) ? 'text-pink-500' : ''
          )} />
          {reply.reposts && reply.reposts > 0 && (
            <span className={cn(textSizes[size], isReplyReposted(reply.id) ? 'text-pink-500' : '')}>
              {formatCompactNumber(reply.reposts)}
            </span>
          )}
        </Button>

        {/* Like Button */}
        <Button 
          variant="ghost" 
          size="sm" 
          className={cn(
            buttonClass,
            'hover:text-red-500 hover:bg-red-500/10',
            isReplyLiked(reply.id) ? 'text-red-500' : ''
          )}
          onClick={handleLikeClick}
        >
          <Heart className={cn(
            iconSizes[size], 
            isReplyLiked(reply.id) ? 'text-red-500 fill-current' : ''
          )} />
          {reply.likes > 0 && (
            <span className={cn(textSizes[size], isReplyLiked(reply.id) ? 'text-red-500' : '')}>
              {formatCompactNumber(reply.likes)}
            </span>
          )}
        </Button>

        {/* Share Button */}
        <Button 
          variant="ghost" 
          size="sm" 
          className={cn(buttonClass, 'hover:text-blue-500 hover:bg-blue-500/10')}
          onClick={handleShareClick}
        >
          <Share2 className={iconSizes[size]} />
          {reply.shares && reply.shares > 0 && (
            <span className={textSizes[size]}>
              {formatCompactNumber(reply.shares)}
            </span>
          )}
        </Button>
      </div>

      {/* Reply Modal - X.com style for replying to this specific reply */}
      <XReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        post={replyAsPost}
        onReplySubmit={(content, _media, _gif, _poll, _scheduledFor, _location, threadParts?: ReplyThreadPart[]) => {
          onReplySubmit?.(content, reply.id);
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