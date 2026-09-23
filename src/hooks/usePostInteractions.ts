import { useState, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { Post } from '@/lib/index';

export interface PostInteractionHandlers {
  handleLike: (postId: string) => void;
  handleRepost: (postId: string) => void;
  handleSave: (postId: string) => void;
  handleShare: (post: Post) => void;
  isLiked: (postId: string) => boolean;
  isReposted: (postId: string) => boolean;
  isSaved: (postId: string) => boolean;
}

export function usePostInteractions(): PostInteractionHandlers {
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

  const [shareModal, setShareModal] = useState<{ isOpen: boolean; post: Post | null }>({
    isOpen: false,
    post: null
  });

  const handleLike = useCallback((postId: string) => {
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    try {
      if (isPostLiked(postId)) {
        unlikePost(postId);
        console.log('💔 Unliked post:', postId);
      } else {
        likePost(postId);
        console.log('❤️ Liked post:', postId);
      }
    } catch (error) {
      console.error('Error handling like:', error);
    }
  }, [user, isPostLiked, likePost, unlikePost]);

  const handleRepost = useCallback((postId: string) => {
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    try {
      if (isPostReposted(postId)) {
        unrepostPost(postId);
        console.log('🔄 Unreposted post:', postId);
      } else {
        repostPost(postId);
        console.log('🔄 Reposted post:', postId);
      }
    } catch (error) {
      console.error('Error handling repost:', error);
    }
  }, [user, isPostReposted, repostPost, unrepostPost]);

  const handleSave = useCallback((postId: string) => {
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    try {
      if (isPostSaved(postId)) {
        unsavePost(postId);
        console.log('🔖 Unsaved post:', postId);
      } else {
        savePost(postId);
        console.log('🔖 Saved post:', postId);
      }
    } catch (error) {
      console.error('Error handling save:', error);
    }
  }, [user, isPostSaved, savePost, unsavePost]);

  const handleShare = useCallback((post: Post) => {
    try {
      // Create share URL
      const shareUrl = `${window.location.origin}/post/${post.id}`;
      const shareText = `Check out this post: ${post.content.substring(0, 100)}${post.content.length > 100 ? '...' : ''}`;

      // Try native sharing first (mobile)
      if (navigator.share) {
        navigator.share({
          title: 'Share Post',
          text: shareText,
          url: shareUrl,
        }).then(() => {
          console.log('📤 Shared successfully');
        }).catch((error) => {
          console.log('Share cancelled or failed:', error);
          fallbackShare(shareUrl, shareText);
        });
      } else {
        fallbackShare(shareUrl, shareText);
      }
    } catch (error) {
      console.error('Error handling share:', error);
    }
  }, []);

  const fallbackShare = (url: string, text: string) => {
    // Copy to clipboard as fallback
    navigator.clipboard.writeText(`${text}\n${url}`).then(() => {
      console.log('📋 Link copied to clipboard');
      // You could show a toast notification here
    }).catch(() => {
      console.log('📋 Fallback: Manual copy required');
      // Fallback: show modal with shareable link
    });
  };

  const isLiked = useCallback((postId: string) => isPostLiked(postId), [isPostLiked]);
  const isReposted = useCallback((postId: string) => isPostReposted(postId), [isPostReposted]);
  const isSaved = useCallback((postId: string) => isPostSaved(postId), [isPostSaved]);

  return {
    handleLike,
    handleRepost,
    handleSave,
    handleShare,
    isLiked,
    isReposted,
    isSaved
  };
}