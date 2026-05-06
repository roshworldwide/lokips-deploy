import { useState, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';

export interface CommentInteractionHandlers {
  handleLike: (commentId: string) => void;
  handleRepost: (commentId: string) => void;
  handleShare: (comment: any) => void;
  isLiked: (commentId: string) => boolean;
  isReposted: (commentId: string) => boolean;
  getLikes: (commentId: string) => number;
  getReposts: (commentId: string) => number;
}

export function useCommentInteractions(
  comments: any[], 
  setComments: (updater: (prev: any[]) => any[]) => void
): CommentInteractionHandlers {
  const { user } = useAuth();
  const [likedComments, setLikedComments] = useState<Set<string>>(new Set());
  const [repostedComments, setRepostedComments] = useState<Set<string>>(new Set());

  const handleLike = useCallback((commentId: string) => {
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    const wasLiked = likedComments.has(commentId);
    
    // Update local liked state
    setLikedComments(prev => {
      const newSet = new Set(prev);
      if (wasLiked) {
        newSet.delete(commentId);
      } else {
        newSet.add(commentId);
      }
      return newSet;
    });

    // Update comment likes in the comments array
    const toggleLike = (comments: any[]): any[] => {
      return comments.map(c => {
        if (c.id === commentId) {
          const currentLikes = c.likes || 0;
          return { 
            ...c, 
            likes: wasLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1
          };
        }
        if (c.replies && c.replies.length > 0) {
          return { ...c, replies: toggleLike(c.replies) };
        }
        return c;
      });
    };
    
    setComments(prev => toggleLike(prev));
    console.log(wasLiked ? '💔 Unliked comment:' : '❤️ Liked comment:', commentId);
  }, [user, likedComments, setComments]);

  const handleRepost = useCallback((commentId: string) => {
    if (!user) {
      console.log('❌ User not logged in');
      return;
    }

    const wasReposted = repostedComments.has(commentId);
    
    // Update local reposted state
    setRepostedComments(prev => {
      const newSet = new Set(prev);
      if (wasReposted) {
        newSet.delete(commentId);
      } else {
        newSet.add(commentId);
      }
      return newSet;
    });

    // Update comment reposts in the comments array
    const toggleRepost = (comments: any[]): any[] => {
      return comments.map(c => {
        if (c.id === commentId) {
          const currentReposts = c.reposts || 0;
          return { 
            ...c, 
            reposts: wasReposted ? Math.max(0, currentReposts - 1) : currentReposts + 1
          };
        }
        if (c.replies && c.replies.length > 0) {
          return { ...c, replies: toggleRepost(c.replies) };
        }
        return c;
      });
    };
    
    setComments(prev => toggleRepost(prev));
    console.log(wasReposted ? '🔄 Unreposted comment:' : '🔄 Reposted comment:', commentId);
  }, [user, repostedComments, setComments]);

  const handleShare = useCallback((comment: any) => {
    console.log('📤 Share comment:', comment.id);
    // This will be handled by the parent component
  }, []);

  const isLiked = useCallback((commentId: string) => likedComments.has(commentId), [likedComments]);
  const isReposted = useCallback((commentId: string) => repostedComments.has(commentId), [repostedComments]);
  
  const getLikes = useCallback((commentId: string) => {
    const findComment = (comments: any[]): any => {
      for (const comment of comments) {
        if (comment.id === commentId) return comment;
        if (comment.replies) {
          const found = findComment(comment.replies);
          if (found) return found;
        }
      }
      return null;
    };
    const comment = findComment(comments);
    return comment?.likes || 0;
  }, [comments]);

  const getReposts = useCallback((commentId: string) => {
    const findComment = (comments: any[]): any => {
      for (const comment of comments) {
        if (comment.id === commentId) return comment;
        if (comment.replies) {
          const found = findComment(comment.replies);
          if (found) return found;
        }
      }
      return null;
    };
    const comment = findComment(comments);
    return comment?.reposts || 0;
  }, [comments]);

  return {
    handleLike,
    handleRepost,
    handleShare,
    isLiked,
    isReposted,
    getLikes,
    getReposts
  };
}