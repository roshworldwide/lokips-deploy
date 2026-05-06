import React, { useState, useEffect } from 'react';
import { Heart, MessageSquare, Repeat2, Share2, Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Post } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { useReplies } from '@/contexts/ReplyContext';
import { formatCompactNumber } from '@/lib/index';
import { cn } from '@/lib/utils';
import { UniversalShareModal } from './UniversalShareModal';
import { XReplyModal } from './XReplyModal';

interface PostActionsProps {
  post: Post;
  onComment?: (content?: string) => void;
  showCounts?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'default' | 'minimal';
  className?: string;
  onPostUpdate?: (updatedPost: Post) => void; // Callback to update parent state
}

export function PostActions({ 
  post, 
  onComment, 
  showCounts = true, 
  size = 'md',
  variant = 'default',
  className,
  onPostUpdate
}: PostActionsProps) {
  const { user } = useAuth();
  const {
    isPostLiked,
    isPostSaved,
    isPostReposted,
    likePost,
    unlikePost,
    savePost,
    unsavePost,
    repostPost,
    unrepostPost
  } = useUserInteractions();
  const { getReplyCount } = useReplies();

  // Local state for immediate UI updates
  const [localLikes, setLocalLikes] = useState(post.likes);
  const [localReposts, setLocalReposts] = useState(post.reposts || 0);
  const [localShares, setLocalShares] = useState(post.shares || 0);
  const [isLiked, setIsLiked] = useState(false);
  const [isReposted, setIsReposted] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showReplyModal, setShowReplyModal] = useState(false);

  // Initialize states
  useEffect(() => {
    const liked = isPostLiked(post.id);
    const reposted = isPostReposted(post.id);
    const saved = isPostSaved(post.id);
    
    setIsLiked(liked);
    setIsReposted(reposted);
    setIsSaved(saved);
    setLocalLikes(post.likes);
    setLocalReposts(post.reposts || 0);
    setLocalShares(post.shares || 0);
    
    console.log('PostActions initialized for post:', post.id, { liked, reposted, saved });
  }, [post.id, post.likes, post.reposts, post.shares, isPostLiked, isPostReposted, isPostSaved]);

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    try {
      const wasLiked = isLiked;
      console.log('handleLike clicked:', { postId: post.id, wasLiked, currentLikes: localLikes });
      
      // Optimistic UI update
      setIsLiked(!wasLiked);
      setLocalLikes(prev => {
        const newCount = wasLiked ? Math.max(0, prev - 1) : prev + 1;
        console.log('Updating likes count:', prev, '->', newCount);
        return newCount;
      });
      
      // Update backend
      if (wasLiked) {
        unlikePost(post.id);
        console.log('💔 Unliked post:', post.id);
      } else {
        likePost(post.id);
        console.log('❤️ Liked post:', post.id);
      }

      // Notify parent component of update
      if (onPostUpdate) {
        const updatedPost = {
          ...post,
          likes: wasLiked ? Math.max(0, post.likes - 1) : post.likes + 1
        };
        onPostUpdate(updatedPost);
      }
    } catch (error) {
      console.error('Error handling like:', error);
      // Revert optimistic update on error
      setIsLiked(isPostLiked(post.id));
      setLocalLikes(post.likes);
    }
  };

  const handleRepost = async (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    try {
      const wasReposted = isReposted;
      
      // Optimistic UI update
      setIsReposted(!wasReposted);
      setLocalReposts(prev => wasReposted ? Math.max(0, prev - 1) : prev + 1);
      
      // Update backend
      if (wasReposted) {
        unrepostPost(post.id);
        console.log('🔄 Unreposted post:', post.id);
      } else {
        repostPost(post.id);
        console.log('🔄 Reposted post:', post.id);
      }

      // Notify parent component of update
      if (onPostUpdate) {
        const updatedPost = {
          ...post,
          reposts: wasReposted ? Math.max(0, (post.reposts || 0) - 1) : (post.reposts || 0) + 1
        };
        onPostUpdate(updatedPost);
      }
    } catch (error) {
      console.error('Error handling repost:', error);
      // Revert optimistic update on error
      setIsReposted(isPostReposted(post.id));
      setLocalReposts(post.reposts || 0);
    }
  };

  const handleSave = async (e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    try {
      const wasSaved = isSaved;
      
      // Optimistic UI update
      setIsSaved(!wasSaved);
      
      // Update backend
      if (wasSaved) {
        unsavePost(post.id);
        console.log('🔖 Unsaved post:', post.id);
      } else {
        savePost(post.id);
        console.log('🔖 Saved post:', post.id);
      }
    } catch (error) {
      console.error('Error handling save:', error);
      // Revert optimistic update on error
      setIsSaved(isPostSaved(post.id));
    }
  };

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowShareModal(true);
    console.log('📤 Opening share modal');
  };
  
  const handleShareComplete = () => {
    // Update share count when sharing is completed
    setLocalShares(prev => prev + 1);
    
    // Notify parent component of update
    if (onPostUpdate) {
      const updatedPost = {
        ...post,
        shares: (post.shares || 0) + 1
      };
      onPostUpdate(updatedPost);
    }
  };

  const sizeClasses = {
    sm: 'h-6 px-2',
    md: 'h-8 px-3',
    lg: 'h-10 px-4'
  };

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

  const buttonClass = cn(
    'gap-2 transition-colors',
    sizeClasses[size],
    variant === 'minimal' ? 'hover:bg-transparent' : '',
    className
  );

  return (
    <>
      <div className={cn(
        'flex items-center',
        variant === 'default' ? 'justify-around' : 'gap-4'
      )}>
      {/* Comment Button */}
      <Button
        variant="ghost"
        size="sm"
        className={cn(buttonClass, 'hover:text-blue-500 hover:bg-blue-500/10')}
        onClick={(e) => {
          e.stopPropagation();
          setShowReplyModal(true);
        }}
      >
        <MessageSquare className={iconSizes[size]} />
        {showCounts && (
          <span className={textSizes[size]}>
            {formatCompactNumber(getReplyCount(post.id))}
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
          isReposted ? 'text-pink-500' : ''
        )}
        onClick={handleRepost}
      >
        <Repeat2 className={cn(iconSizes[size], isReposted ? 'text-pink-500' : '')} />
        {showCounts && (
          <span className={cn(textSizes[size], isReposted ? 'text-pink-500' : '')}>
            {formatCompactNumber(localReposts)}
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
          isLiked ? 'text-red-500' : ''
        )}
        onClick={handleLike}
      >
        <Heart className={cn(
          iconSizes[size], 
          isLiked ? 'text-red-500 fill-current' : ''
        )} />
        {showCounts && (
          <span className={cn(textSizes[size], isLiked ? 'text-red-500' : '')}>
            {formatCompactNumber(localLikes)}
          </span>
        )}
      </Button>

      {/* Share Button */}
      <Button
        variant="ghost"
        size="sm"
        className={cn(buttonClass, 'hover:text-blue-500 hover:bg-blue-500/10')}
        onClick={handleShare}
      >
        <Share2 className={iconSizes[size]} />
        {showCounts && variant === 'default' && (
          <span className={textSizes[size]}>
            {formatCompactNumber(localShares)}
          </span>
        )}
      </Button>

      {/* Save Button - Only show in detailed views */}
      {variant === 'default' && (
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            buttonClass,
            'hover:text-blue-500 hover:bg-blue-500/10',
            isSaved ? 'text-blue-500' : ''
          )}
          onClick={handleSave}
        >
          <Bookmark className={cn(
            iconSizes[size], 
            isSaved ? 'text-blue-500 fill-current' : ''
          )} />
        </Button>
      )}
      </div>
    
      {/* Universal Share Modal */}
      {showShareModal && (
        <UniversalShareModal 
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          item={post}
          itemType="post"
          title={`Post by ${post.userId}`}
        />
      )}
      
      {/* Reply Modal */}
      <XReplyModal
        isOpen={showReplyModal}
        onClose={() => setShowReplyModal(false)}
        post={post}
        onReplySubmit={(content) => {
          // Handle reply submission
          console.log('Reply submitted:', content);
          onComment?.(content);
          setShowReplyModal(false);
        }}
      />
    </>
  );
}