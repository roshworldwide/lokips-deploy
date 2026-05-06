import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';

export type ReplyPermission = 'everyone' | 'following' | 'mentioned' | 'verified';

export interface ReplySettings {
  permission: ReplyPermission;
  canChange: boolean;
}

export interface Reply {
  id: string;
  postId: string;
  parentReplyId?: string; // For nested replies
  userId: string;
  content: string;
  media?: string[];
  timestamp: string;
  likes: number;
  reposts: number;
  shares: number;
  replies: Reply[];
  isHidden: boolean;
  hiddenBy?: string; // User ID who hid this reply
  mentionedUsers: string[];
  isVerified?: boolean;
  isPremium?: boolean;
}

export interface PostWithReplies {
  id: string;
  userId: string;
  content: string;
  media?: string | string[]; // Support both single string and array
  timestamp: string;
  likes: number;
  reposts: number;
  shares: number;
  replyCount: number;
  replySettings: ReplySettings;
  replies: Reply[];
  isVerified?: boolean;
  isPremium?: boolean;
}

export function useReplySystem() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<Map<string, PostWithReplies>>(new Map());
  const [userFollowing, setUserFollowing] = useState<Set<string>>(new Set());

  // Check if user can reply to a post
  const canReply = (post: PostWithReplies): { canReply: boolean; reason?: string } => {
    if (!user) {
      return { canReply: false, reason: 'Please log in to reply' };
    }

    const { permission } = post.replySettings;
    const postAuthor = post.userId;

    switch (permission) {
      case 'everyone':
        return { canReply: true };
      
      case 'following':
        if (userFollowing.has(postAuthor) || postAuthor === user.id) {
          return { canReply: true };
        }
        return { canReply: false, reason: 'Only people the author follows can reply' };
      
      case 'mentioned':
        // Check if user is mentioned in the post
        const mentionPattern = /@(\w+)/g;
        const mentions = post.content.match(mentionPattern)?.map(m => m.slice(1)) || [];
        if (mentions.includes(user.username || '') || postAuthor === user.id) {
          return { canReply: true };
        }
        return { canReply: false, reason: 'Only mentioned users can reply' };
      
      case 'verified':
        if (user.isVerified || (user.isPremium || false) || postAuthor === user.id) {
          return { canReply: true };
        }
        return { canReply: false, reason: 'Only verified accounts can reply' };
      
      default:
        return { canReply: false, reason: 'Replies are restricted' };
    }
  };

  // Sort replies intelligently
  const sortReplies = (replies: Reply[], postAuthorId: string, viewerId?: string): Reply[] => {
    return replies
      .filter(reply => !reply.isHidden) // Filter out hidden replies
      .sort((a, b) => {
        // 1. Original author's replies first
        if (a.userId === postAuthorId && b.userId !== postAuthorId) return -1;
        if (b.userId === postAuthorId && a.userId !== postAuthorId) return 1;

        // 2. Replies from accounts the viewer follows
        if (viewerId && userFollowing.has(a.userId) && !userFollowing.has(b.userId)) return -1;
        if (viewerId && userFollowing.has(b.userId) && !userFollowing.has(a.userId)) return 1;

        // 3. Verified/premium accounts
        const aVerified = a.isVerified || a.isPremium;
        const bVerified = b.isVerified || b.isPremium;
        if (aVerified && !bVerified) return -1;
        if (bVerified && !aVerified) return 1;

        // 4. By engagement (likes + reposts)
        const aEngagement = a.likes + a.reposts;
        const bEngagement = b.likes + b.reposts;
        if (aEngagement !== bEngagement) return bEngagement - aEngagement;

        // 5. Finally by timestamp (newest first)
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      })
      .map(reply => ({
        ...reply,
        replies: sortReplies(reply.replies, postAuthorId, viewerId)
      }));
  };

  // Get hidden replies
  const getHiddenReplies = (replies: Reply[]): Reply[] => {
    const hidden: Reply[] = [];
    
    const collectHidden = (replyList: Reply[]) => {
      replyList.forEach(reply => {
        if (reply.isHidden) {
          hidden.push(reply);
        }
        if (reply.replies.length > 0) {
          collectHidden(reply.replies);
        }
      });
    };
    
    collectHidden(replies);
    return hidden;
  };

  // Add a reply
  const addReply = (
    postId: string, 
    content: string, 
    parentReplyId?: string,
    media?: string[],
    mentionedUsers: string[] = []
  ): Reply | null => {
    if (!user) return null;

    const post = posts.get(postId);
    if (!post) return null;

    const { canReply: canReplyToPost, reason } = canReply(post);
    if (!canReplyToPost) {
      console.error('Cannot reply:', reason);
      return null;
    }

    const newReply: Reply = {
      id: `reply-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      postId,
      parentReplyId,
      userId: user.id || 'current_user',
      content,
      media: media || [],
      timestamp: new Date().toISOString(),
      likes: 0,
      reposts: 0,
      shares: 0,
      replies: [],
      isHidden: false,
      mentionedUsers,
      isVerified: user.isVerified,
      isPremium: user.isPremium || false
    };

    setPosts(prev => {
      const newPosts = new Map(prev);
      const updatedPost = { ...post };

      if (parentReplyId) {
        // Add to nested reply
        const addToNestedReply = (replies: Reply[]): Reply[] => {
          return replies.map(reply => {
            if (reply.id === parentReplyId) {
              return {
                ...reply,
                replies: [...reply.replies, newReply]
              };
            }
            if (reply.replies.length > 0) {
              return {
                ...reply,
                replies: addToNestedReply(reply.replies)
              };
            }
            return reply;
          });
        };
        updatedPost.replies = addToNestedReply(updatedPost.replies);
      } else {
        // Add to top-level replies
        updatedPost.replies = [...updatedPost.replies, newReply];
      }

      updatedPost.replyCount = updatedPost.replyCount + 1;
      newPosts.set(postId, updatedPost);
      return newPosts;
    });

    return newReply;
  };

  // Hide a reply (only post author can do this)
  const hideReply = (postId: string, replyId: string): boolean => {
    if (!user) return false;

    const post = posts.get(postId);
    if (!post || post.userId !== user.id) return false;

    setPosts(prev => {
      const newPosts = new Map(prev);
      const updatedPost = { ...post };

      const hideInReplies = (replies: Reply[]): Reply[] => {
        return replies.map(reply => {
          if (reply.id === replyId) {
            return { ...reply, isHidden: true, hiddenBy: user.id };
          }
          if (reply.replies.length > 0) {
            return { ...reply, replies: hideInReplies(reply.replies) };
          }
          return reply;
        });
      };

      updatedPost.replies = hideInReplies(updatedPost.replies);
      newPosts.set(postId, updatedPost);
      return newPosts;
    });

    return true;
  };

  // Update reply settings
  const updateReplySettings = (postId: string, newSettings: ReplySettings): boolean => {
    if (!user) return false;

    const post = posts.get(postId);
    if (!post || post.userId !== user.id) return false;

    setPosts(prev => {
      const newPosts = new Map(prev);
      const updatedPost = { ...post, replySettings: newSettings };
      newPosts.set(postId, updatedPost);
      return newPosts;
    });

    return true;
  };

  // Get reply permission text
  const getReplyPermissionText = (permission: ReplyPermission): string => {
    switch (permission) {
      case 'everyone':
        return 'Everyone can reply';
      case 'following':
        return 'People you follow can reply';
      case 'mentioned':
        return 'Only mentioned people can reply';
      case 'verified':
        return 'Only verified accounts can reply';
      default:
        return 'Replies restricted';
    }
  };

  // Get reply permission icon
  const getReplyPermissionIcon = (permission: ReplyPermission): string => {
    switch (permission) {
      case 'everyone':
        return '🌍';
      case 'following':
        return '👥';
      case 'mentioned':
        return '@';
      case 'verified':
        return '✓';
      default:
        return '🔒';
    }
  };

  return {
    posts,
    setPosts,
    canReply,
    sortReplies,
    getHiddenReplies,
    addReply,
    hideReply,
    updateReplySettings,
    getReplyPermissionText,
    getReplyPermissionIcon,
    userFollowing,
    setUserFollowing
  };
}