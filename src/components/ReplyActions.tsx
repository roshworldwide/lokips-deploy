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
  const counts = getReplyCounts(reply);

  const [showReplyModal, setShowReplyModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);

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

  const handleReplyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('💬 Opening reply modal for reply:', reply.id);
    setShowReplyModal(true);
  };

  const handleLikeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('❤️ Liking reply:', reply.id);
    toggleReplyLike(postId, reply.id);
  };

  const handleRepostClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('🔄 Reposting reply:', reply.id);
    toggleReplyRepost(postId, reply.id);
  };

  const handleShareClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    console.log('📤 Sharing reply:', reply.id);
    setShowShareModal(true);
  };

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

        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0 hover:text-blue-500')}
          onClick={handleShareClick}
        >
          <Share2 className={cn(iconSizes[size], 'flex-shrink-0')} />
        </Button>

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

      <XReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        post={replyAsPost}
        onReplySubmit={(content, _media, _gif, _poll, _scheduledFor, _location, threadParts?: ReplyThreadPart[]) => {
          if (onReplySubmit) onReplySubmit(content, reply.id);
          else if (content.trim()) void addReply(postId, content, reply.id);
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