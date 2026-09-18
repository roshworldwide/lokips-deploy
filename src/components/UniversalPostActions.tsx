import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Heart, MessageSquare, Repeat2, Share2, Bookmark, BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Post } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { useUniversalPostActions } from '@/contexts/UniversalPostActionsContext';
import { useReplies } from '@/contexts/ReplyContext';
import { formatCompactNumber, formatImpressions, generateImpressions } from '@/lib/index';
import { cn } from '@/lib/utils';
import { ShareDropdown } from './ShareDropdown';
import { XReplyModal, type ReplyThreadPart } from './XReplyModal';

interface UniversalPostActionsProps {
  post: Post;
  onComment?: (content?: string) => void;
  showCounts?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'minimal';
  className?: string;
  showRepost?: boolean;
  impressionsCount?: number;
}

export function UniversalPostActions({ 
  post, 
  onComment, 
  showCounts = true, 
  size = 'md',
  variant = 'default',
  className,
  showRepost = true,
  impressionsCount
}: UniversalPostActionsProps) {
  const { user } = useAuth();
  const {
    getPostInteraction,
    hydratePost,
    toggleLike,
    toggleRepost,
    toggleSave,
    isPostLiked,
    isPostReposted,
    isPostSaved
  } = useUniversalPostActions();

  useEffect(() => {
    hydratePost(post);
  }, [post, hydratePost]);
  const { getReplyCount, addReply } = useReplies();

  const [interaction, setInteraction] = useState(() => getPostInteraction(post.id));
  const [showShareDropdown, setShowShareDropdown] = useState(false);
  const [showReplyModal, setShowReplyModal] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const updateInteraction = () => {
      setInteraction(getPostInteraction(post.id));
    };

    updateInteraction();

    window.addEventListener('userInteractionsChanged', updateInteraction);
    return () => {
      window.removeEventListener('userInteractionsChanged', updateInteraction);
    };
  }, [post.id, getPostInteraction]);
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

  const buttonClass = variant === 'minimal' 
    ? 'h-8 px-2 hover:bg-muted/50' 
    : 'h-10 px-3 hover:bg-muted/50';

  const handleLike = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('🔄 Universal handleLike clicked:', { 
      postId: post.id, 
      currentState: interaction.isLiked, 
      currentCount: interaction.likesCount 
    });
    
    toggleLike(post.id, interaction.likesCount, post);
  };

  const handleRepost = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('🔄 Universal handleRepost clicked:', { 
      postId: post.id, 
      currentState: interaction.isReposted, 
      currentCount: interaction.repostsCount 
    });
    
    toggleRepost(post.id, interaction.repostsCount);
  };

  const handleSave = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('🔄 handleSave → about to call toggleSave for:', post.id);
    console.log('🔄 Post data:', { id: post.id, authorName: post.authorName, content: post.content?.substring(0, 50) });
    
    toggleSave(post.id, post);
    
    console.log('🔄 handleSave → toggleSave called');
  };

  const handleShare = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setShowShareDropdown(prev => !prev);
  };

  const handleComment = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setShowReplyModal(true);
  };

  const handleReplySubmit = useCallback((
    content: string,
    media?: File[],
    gif?: string,
    poll?: any,
    scheduledFor?: Date,
    location?: string,
    threadParts?: ReplyThreadPart[]
  ) => {
    try {
      onComment?.(content);
      void (async () => {
        const first = await addReply(post.id, content);
        let parentId = first?.id;
        for (const part of threadParts ?? []) {
          if (!parentId) break;
          const next = await addReply(post.id, part.content, parentId);
          parentId = next?.id;
        }
      })();
    } catch (error) {
      console.error('Error in handleReplySubmit:', error);
    }

    setShowReplyModal(false);
  }, [post.id, addReply, onComment]);

  return (
    <>
      <div className={cn(
        'flex items-center justify-between w-full gap-1',
        className
      )}>
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start gap-1 px-0')}
          onClick={handleComment}
          onTouchEnd={handleComment}
        >
          <MessageSquare className={cn(iconSizes[size], 'stroke-2 flex-shrink-0')} />
          {showCounts && (
            <span className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}>
              {formatCompactNumber(Math.max(getReplyCount(post.id), interaction.repliesCount))}
            </span>
          )}
        </Button>

        {showRepost && (
          <Button 
            variant="ghost" 
            size="sm" 
            className={cn(
              buttonClass,
              'justify-start gap-1 px-0'
            )}
            style={{
              color: interaction.isReposted ? '#00BA7C' : undefined
            }}
            onClick={handleRepost}
            onTouchEnd={handleRepost}
          >
            <Repeat2 
              className={cn(iconSizes[size], 'flex-shrink-0')} 
              style={{ color: interaction.isReposted ? '#00BA7C' : undefined }}
            />
            {showCounts && (
              <span 
                className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}
                style={{ color: interaction.isReposted ? '#00BA7C' : undefined }}
              >
                {formatCompactNumber(interaction.repostsCount)}
              </span>
            )}
          </Button>
        )}

        <Button 
          variant="ghost" 
          size="sm" 
          className={cn(
            buttonClass,
            'justify-start gap-1 px-0'
          )}
          style={{
            color: interaction.isLiked ? '#F91880' : undefined
          }}
          onClick={handleLike}
          onTouchEnd={handleLike}
        >
          <Heart 
            className={cn(iconSizes[size], 'flex-shrink-0')} 
            style={{ 
              color: interaction.isLiked ? '#F91880' : undefined,
              fill: interaction.isLiked ? '#F91880' : 'none'
            }}
          />
          {showCounts && (
            <span 
              className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}
              style={{ color: interaction.isLiked ? '#F91880' : undefined }}
            >
              {formatCompactNumber(interaction.likesCount)}
            </span>
          )}
        </Button>

        <div className="relative">
          <Button 
            ref={shareButtonRef}
            variant="ghost" 
            size="sm" 
            className={cn(buttonClass, 'justify-start gap-1 px-0')}
            onClick={handleShare}
            onTouchEnd={handleShare}
          >
            <Share2 className={cn(iconSizes[size], 'flex-shrink-0')} />
          </Button>
          
          <ShareDropdown
            isOpen={showShareDropdown}
            onClose={() => setShowShareDropdown(false)}
            itemUrl={`${window.location.origin}/post/${post.id}`}
            buttonRef={shareButtonRef}
          />
        </div>

        {impressionsCount !== undefined && (
          <div className="flex items-center gap-1 text-muted-foreground text-xs flex-shrink-0">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{formatImpressions(impressionsCount)}</span>
          </div>
        )}

        {variant === 'default' && (
          <Button 
            variant="ghost" 
            size="sm" 
            className={cn(
              buttonClass,
              'justify-center px-0',
              interaction.isSaved ? 'text-blue-500' : ''
            )}
            onClick={handleSave}
            onTouchEnd={handleSave}
          >
            <Bookmark className={cn(
              iconSizes[size], 
              'flex-shrink-0',
              interaction.isSaved ? 'text-blue-500 fill-current' : ''
            )} />
          </Button>
        )}
      </div>
    
      <XReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        post={post}
        onReplySubmit={handleReplySubmit}
      />
    </>
  );
}