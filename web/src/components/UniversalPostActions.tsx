import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Heart, Repeat2, Share2, Bookmark, BarChart3 } from 'lucide-react';
import { ReplyIcon } from '@/components/icons/ReplyIcon';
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
  impressionsCount?: number; // NEW: Impressions count
}


/** The round hover state of one action icon, centred on the icon (X-style). */
export function Halo({ tone, small, children }: { tone: string; small: boolean; children: React.ReactNode }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-full transition-colors', small ? 'size-8' : 'size-9', tone)}>
      {children}
    </span>
  );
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

  // Prime the counts map with the post's API-supplied counts on mount so the
  // first paint shows real numbers instead of zeros. The context dedupes by id.
  useEffect(() => {
    hydratePost(post);
  }, [post, hydratePost]);
  const { getReplyCount, addReply } = useReplies();

  // Get current interaction state - use state to force re-renders
  const [interaction, setInteraction] = useState(() => getPostInteraction(post.id));
  const [showShareDropdown, setShowShareDropdown] = useState(false);
  const [showReplyModal, setShowReplyModal] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  // Update interaction state when context changes
  useEffect(() => {
    const updateInteraction = () => {
      setInteraction(getPostInteraction(post.id));
    };

    // Update immediately
    updateInteraction();

    // Listen for interaction changes
    window.addEventListener('userInteractionsChanged', updateInteraction);
    return () => {
      window.removeEventListener('userInteractionsChanged', updateInteraction);
    };
  }, [post.id, getPostInteraction]);
  // Size configurations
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

  // The button itself has no hover fill: the round halo around the icon is the
  // hover state, centred on the icon, and the count sits beside it.
  const buttonClass = 'group h-auto min-w-0 gap-0.5 px-0 py-0 hover:bg-transparent';


  // Handle like - support both mouse and touch events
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

    toggleLike(post.id, interaction.likesCount, post); // Pass post data
  };

  // Handle repost - support both mouse and touch events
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

  // Handle save - support both mouse and touch events
  const handleSave = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    console.log('🔄 handleSave → about to call toggleSave for:', post.id);
    console.log('🔄 Post data:', { id: post.id, authorName: post.authorName, content: post.content?.substring(0, 50) });

    toggleSave(post.id, post); // Pass complete post data

    console.log('🔄 handleSave → toggleSave called');
  };

  // Handle share - support both mouse and touch events
  const handleShare = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setShowShareDropdown(prev => !prev);
  };

  // Handle comment/reply - support both mouse and touch events
  const handleComment = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setShowReplyModal(true);
  };

  // Handle reply submission - use useCallback to prevent stale closures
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
      // addReply is async (POST /posts/:id/replies); the ReplyContext drives
      // the optimistic insert / revert + toasts and the counter bump.
      onComment?.(content);
      void (async () => {
        const first = await addReply(post.id, content);
        // A threaded reply is posted as a chain: each subsequent part is a
        // reply to the previous one, so the tree renders as a thread.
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

    // Always close modal even if there's an error
    setShowReplyModal(false);
  }, [post.id, addReply, onComment]);

  return (
    <>
      <div className={cn(
        'flex items-center justify-between w-full gap-1',
        className
      )}>
        {/* Comment/Reply Button */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start hover:text-[#1D9BF0]')}
          onClick={handleComment}
          onTouchEnd={handleComment}
        >
          <Halo small={variant === 'minimal'} tone="group-hover:bg-[#1D9BF0]/10">
            <ReplyIcon className={cn(iconSizes[size], 'stroke-2 flex-shrink-0')} />
          </Halo>
          {showCounts && (
            <span className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}>
              {formatCompactNumber(Math.max(getReplyCount(post.id), interaction.repliesCount))}
            </span>
          )}
        </Button>

        {/* Repost Button - Only show if showRepost is true */}
        {showRepost && (
          <Button
            variant="ghost"
            size="sm"
            className={cn(buttonClass, 'justify-start hover:text-[#00BA7C]')}
            style={{
              color: interaction.isReposted ? '#00BA7C' : undefined
            }}
            onClick={handleRepost}
            onTouchEnd={handleRepost}
          >
            <Halo small={variant === 'minimal'} tone="group-hover:bg-[#00BA7C]/10">
              <Repeat2
                className={cn(iconSizes[size], 'flex-shrink-0')}
                style={{ color: interaction.isReposted ? '#00BA7C' : undefined }}
              />
            </Halo>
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

        {/* Like Button */}

        {/* Like Button */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(buttonClass, 'justify-start hover:text-[#F91880]')}
          style={{
            color: interaction.isLiked ? '#F91880' : undefined
          }}
          onClick={handleLike}
          onTouchEnd={handleLike}
        >
          <Halo small={variant === 'minimal'} tone="group-hover:bg-[#F91880]/10">
            <Heart
              className={cn(iconSizes[size], 'flex-shrink-0')}
              style={{
                color: interaction.isLiked ? '#F91880' : undefined,
                fill: interaction.isLiked ? '#F91880' : 'none'
              }}
            />
          </Halo>
          {showCounts && (
            <span
              className={cn(textSizes[size], 'min-w-[2ch] inline-block text-center')}
              style={{ color: interaction.isLiked ? '#F91880' : undefined }}
            >
              {formatCompactNumber(interaction.likesCount)}
            </span>
          )}
        </Button>

        {/* Share Button */}
        <div className="relative">
          <Button
            ref={shareButtonRef}
            variant="ghost"
            size="sm"
            className={cn(buttonClass, 'justify-center hover:text-[#1D9BF0]')}
            onClick={handleShare}
            onTouchEnd={handleShare}
          >
            <Halo small={variant === 'minimal'} tone="group-hover:bg-[#1D9BF0]/10">
              <Share2 className={cn(iconSizes[size], 'flex-shrink-0')} />
            </Halo>
          </Button>

          {/* Share Dropdown */}
          <ShareDropdown
            isOpen={showShareDropdown}
            onClose={() => setShowShareDropdown(false)}
            itemUrl={`${window.location.origin}/post/${post.id}`}
            buttonRef={shareButtonRef}
          />
        </div>

        {/* Impressions - Inline */}
        {impressionsCount !== undefined && (
          <div className="flex items-center gap-1 text-muted-foreground text-xs flex-shrink-0">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{formatImpressions(impressionsCount)}</span>
          </div>
        )}

        {/* Save Button */}
        {variant === 'default' && (
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              buttonClass,
              'justify-center hover:text-[#1D9BF0]',
              interaction.isSaved ? 'text-blue-500' : ''
            )}
            onClick={handleSave}
            onTouchEnd={handleSave}
          >
            <Halo small={false} tone="group-hover:bg-[#1D9BF0]/10">
              <Bookmark className={cn(
                iconSizes[size],
                'flex-shrink-0',
                interaction.isSaved ? 'text-blue-500 fill-current' : ''
              )} />
            </Halo>
          </Button>
        )}
      </div>

      {/* Reply Modal */}
      <XReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        post={post}
        onReplySubmit={handleReplySubmit}
      />
    </>
  );
}