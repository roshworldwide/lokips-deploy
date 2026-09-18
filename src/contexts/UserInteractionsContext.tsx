import React, { createContext, useContext, useState, useEffect } from 'react';
import { Post, AITool, safeLocalStorageSet, stripMediaFromPost } from '@/lib/index';
import { demoPosts, demoAITools } from '@/data/index';
import { createToolNotification } from '@/components/NotificationSystem';

interface UserInteractions {
  likedPosts: string[];
  likedTools: string[];
  likedComments: string[];
  savedPosts: string[];
  savedTools: string[];
  savedComments: string[];
  repostedPosts: string[];
  repostedComments: string[];
  replyData: Record<string, any>;
}

interface UserInteractionsContextType {
  interactions: UserInteractions;
  likePost: (postId: string, postData?: any) => void;
  unlikePost: (postId: string) => void;
  savePost: (postId: string, postData?: any) => void;
  unsavePost: (postId: string) => void;
  repostPost: (postId: string, postData?: any) => void;
  unrepostPost: (postId: string) => void;
  likeTool: (toolId: string) => void;
  unlikeTool: (toolId: string) => void;
  saveTool: (toolId: string) => void;
  unsaveTool: (toolId: string) => void;
  likeComment: (commentId: string) => void;
  unlikeComment: (commentId: string) => void;
  saveComment: (commentId: string) => void;
  unsaveComment: (commentId: string) => void;
  repostComment: (commentId: string) => void;
  unrepostComment: (commentId: string) => void;
  isPostLiked: (postId: string) => boolean;
  isToolLiked: (toolId: string) => boolean;
  isCommentLiked: (commentId: string) => boolean;
  isPostSaved: (postId: string) => boolean;
  isToolSaved: (toolId: string) => boolean;
  isCommentSaved: (commentId: string) => boolean;
  isPostReposted: (postId: string) => boolean;
  isCommentReposted: (commentId: string) => boolean;
  getAllLikedItems: () => any[];
  getAllSavedItems: () => any[];
  getAllRepostedItems: () => any[];
  getLikedPosts: () => Post[];
  getLikedTools: () => AITool[];
  getSavedPosts: () => Post[];
  getSavedTools: () => AITool[];
  getRepostedPosts: () => Post[];
  getSavedCount: () => number;
  getLikedCount: () => number;
  getRepostedCount: () => number;
}

const UserInteractionsContext = createContext<UserInteractionsContextType | undefined>(undefined);

export function UserInteractionsProvider({ children }: { children: React.ReactNode }) {
  const [interactions, setInteractions] = useState<UserInteractions>({
    likedPosts: [],
    likedTools: [],
    likedComments: [],
    savedPosts: [],
    savedTools: [],
    savedComments: [],
    repostedPosts: [],
    repostedComments: [],
    replyData: {},
  });

  useEffect(() => {
    const currentUserJson = localStorage.getItem('lokips_current_user');
    if (!currentUserJson) return;
    
    try {
      const currentUser = JSON.parse(currentUserJson);
      const userId = currentUser.id;
      
      const saved = localStorage.getItem(`userInteractions_${userId}`);
      if (saved) {
        setInteractions(JSON.parse(saved));
      } else {
        setInteractions({
          likedPosts: [],
          likedTools: [],
          likedComments: [],
          savedPosts: [],
          savedTools: [],
          savedComments: [],
          repostedPosts: [],
          repostedComments: [],
          replyData: {},
        });
      }
    } catch (error) {
      console.error('Failed to load user interactions:', error);
    }
  }, []);

  useEffect(() => {
    const currentUserJson = localStorage.getItem('lokips_current_user');
    if (!currentUserJson) return;
    try {
      const currentUser = JSON.parse(currentUserJson);
      const userId = currentUser.id;
      const compact = {
        ...interactions,
        replyData: {}
      };
      safeLocalStorageSet(`userInteractions_${userId}`, compact);
      window.dispatchEvent(new CustomEvent('userInteractionsChanged', { detail: interactions }));
    } catch (error) {
      console.error('Failed to save user interactions:', error);
    }
  }, [interactions]);

  const likePost = (postId: string, postData?: any) => {
    setInteractions(prev => {
      const newInteractions = {
        ...prev,
        likedPosts: [...prev.likedPosts.filter(id => id !== postId), postId],
        replyData: postData ? { ...prev.replyData, [postId]: postData } : prev.replyData
      };
      console.log('❤️ Liked post:', postId, 'New liked count:', newInteractions.likedPosts.length);
      return newInteractions;
    });
  };

  const unlikePost = (postId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedPosts: prev.likedPosts.filter(id => id !== postId)
    }));
    console.log('💔 Unliked post:', postId);
  };

  const savePost = (postId: string, postData?: any) => {
    setInteractions(prev => {
      const newInteractions = {
        ...prev,
        savedPosts: [...prev.savedPosts.filter(id => id !== postId), postId],
        replyData: postData ? { ...prev.replyData, [postId]: postData } : prev.replyData
      };
      
      if (postData) {
        const savedPostsData = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
        const exists = savedPostsData.some((p: any) => p.id === postId);
        if (!exists) {
          const postToSave = stripMediaFromPost({
            id: postData.id,
            userId: postData.userId || postData.authorId,
            authorName: postData.authorName || postData.author?.name || 'Unknown',
            authorHandle: postData.authorHandle || postData.author?.username || postData.author?.handle || 'unknown',
            authorAvatar: postData.authorAvatar || postData.author?.avatar || null,
            content: postData.content || postData.text || '',
            media: postData.media || postData.image || undefined,
            images: postData.images,
            videos: postData.videos,
            timestamp: postData.timestamp || postData.createdAt || new Date().toISOString(),
            likes: postData.likes || 0,
            reposts: postData.reposts || 0,
            comments: postData.comments || 0,
            shares: postData.shares || 0,
            hashtags: postData.hashtags || [],
            isLiked: postData.isLiked || false,
            isReposted: postData.isReposted || false,
            savedAt: new Date().toISOString(),
          });
          savedPostsData.unshift(postToSave);
          safeLocalStorageSet('lokips_saved_posts', savedPostsData);
          console.log('💾 Saved post to localStorage:', postId);
        }
      } else {
        const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
        const foundPost = allPosts.find((p: any) => p.id === postId);
        if (foundPost) {
          const savedPostsData = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
          const exists = savedPostsData.some((p: any) => p.id === postId);
          if (!exists) {
            savedPostsData.unshift({ ...stripMediaFromPost(foundPost), savedAt: new Date().toISOString() });
            safeLocalStorageSet('lokips_saved_posts', savedPostsData);
            console.log('💾 Saved post from lokips_all_posts:', postId);
          }
        } else {
          console.warn('⚠️ Post not found in lokips_all_posts:', postId);
        }
      }
      
      console.log('💾 Saved post:', postId, 'New saved count:', newInteractions.savedPosts.length);
      
      window.dispatchEvent(new CustomEvent('lokips-interaction-change', { detail: { postId } }));
      
      return newInteractions;
    });
  };

  const unsavePost = (postId: string) => {
    setInteractions(prev => ({
      ...prev,
      savedPosts: prev.savedPosts.filter(id => id !== postId)
    }));
    
    const savedPostsData = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
    const updated = savedPostsData.filter((p: any) => p.id !== postId);
    safeLocalStorageSet('lokips_saved_posts', updated);
    
    console.log('🗑️ Unsaved post:', postId);
    
    window.dispatchEvent(new CustomEvent('lokips-interaction-change', { detail: { postId } }));
  };

  const repostPost = (postId: string, postData?: any) => {
    setInteractions(prev => {
      const newInteractions = {
        ...prev,
        repostedPosts: [...prev.repostedPosts.filter(id => id !== postId), postId],
        replyData: postData ? { ...prev.replyData, [postId]: postData } : prev.replyData
      };
      console.log('🔁 Reposted post:', postId, 'New repost count:', newInteractions.repostedPosts.length);
      return newInteractions;
    });
  };

  const unrepostPost = (postId: string) => {
    setInteractions(prev => ({
      ...prev,
      repostedPosts: prev.repostedPosts.filter(id => id !== postId)
    }));
    console.log('↩️ Unreposted post:', postId);
  };

  const likeTool = (toolId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedTools: [...prev.likedTools.filter(id => id !== toolId), toolId]
    }));
    
  };

  const unlikeTool = (toolId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedTools: prev.likedTools.filter(id => id !== toolId)
    }));
    
    window.dispatchEvent(new CustomEvent('tool-published'));
  };

  const saveTool = (toolId: string) => {
    setInteractions(prev => {
      const newInteractions = {
        ...prev,
        savedTools: [...prev.savedTools.filter(id => id !== toolId), toolId]
      };
      console.log('💾 Saved tool:', toolId, 'New saved count:', newInteractions.savedTools.length);
      return newInteractions;
    });
  };

  const unsaveTool = (toolId: string) => {
    setInteractions(prev => ({
      ...prev,
      savedTools: prev.savedTools.filter(id => id !== toolId)
    }));
    console.log('🗑️ Unsaved tool:', toolId);
  };

  const likeComment = (commentId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedComments: [...prev.likedComments.filter(id => id !== commentId), commentId]
    }));
    console.log('❤️ Liked comment:', commentId);
  };

  const unlikeComment = (commentId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedComments: prev.likedComments.filter(id => id !== commentId)
    }));
    console.log('💔 Unliked comment:', commentId);
  };

  const saveComment = (commentId: string) => {
    setInteractions(prev => ({
      ...prev,
      savedComments: [...prev.savedComments.filter(id => id !== commentId), commentId]
    }));
    console.log('💾 Saved comment:', commentId);
  };

  const unsaveComment = (commentId: string) => {
    setInteractions(prev => ({
      ...prev,
      savedComments: prev.savedComments.filter(id => id !== commentId)
    }));
    console.log('🗑️ Unsaved comment:', commentId);
  };

  const repostComment = (commentId: string) => {
    setInteractions(prev => ({
      ...prev,
      repostedComments: [...prev.repostedComments.filter(id => id !== commentId), commentId]
    }));
    console.log('🔁 Reposted comment:', commentId);
  };

  const unrepostComment = (commentId: string) => {
    setInteractions(prev => ({
      ...prev,
      repostedComments: prev.repostedComments.filter(id => id !== commentId)
    }));
    console.log('↩️ Unreposted comment:', commentId);
  };

  const isPostLiked = (postId: string) => interactions.likedPosts.includes(postId);
  const isToolLiked = (toolId: string) => interactions.likedTools.includes(toolId);
  const isCommentLiked = (commentId: string) => interactions.likedComments.includes(commentId);
  const isPostSaved = (postId: string) => interactions.savedPosts.includes(postId);
  const isToolSaved = (toolId: string) => interactions.savedTools.includes(toolId);
  const isCommentSaved = (commentId: string) => interactions.savedComments.includes(commentId);
  const isPostReposted = (postId: string) => interactions.repostedPosts.includes(postId);
  const isCommentReposted = (commentId: string) => interactions.repostedComments.includes(commentId);

  const getLikedPosts = (): Post[] => {
    const likedPostsData = JSON.parse(localStorage.getItem('lokips_liked_posts') || '[]');
    
    const demoLikedPosts = demoPosts.filter((post: Post) => interactions.likedPosts.includes(post.id));
    
    const allLikedPosts = [...likedPostsData, ...demoLikedPosts];
    const uniquePosts = allLikedPosts.filter((post, index, self) => 
      index === self.findIndex((p) => p.id === post.id)
    );
    
    return uniquePosts as Post[];
  };

  const getLikedTools = (): AITool[] => {
    return demoAITools.filter((tool: AITool) => interactions.likedTools.includes(tool.id));
  };

  const getSavedPosts = (): Post[] => {
    const savedPostsData = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
    
    const demoSavedPosts = demoPosts.filter((post: Post) => interactions.savedPosts.includes(post.id));
    
    const allSavedPosts = [...savedPostsData, ...demoSavedPosts];
    const uniquePosts = allSavedPosts.filter((post, index, self) => 
      index === self.findIndex((p) => p.id === post.id)
    );
    
    return uniquePosts as Post[];
  };

  const getSavedTools = (): AITool[] => {
    return demoAITools.filter((tool: AITool) => interactions.savedTools.includes(tool.id));
  };

  const getRepostedPosts = (): Post[] => {
    const actualPosts = demoPosts.filter((post: Post) => interactions.repostedPosts.includes(post.id));
    
    const virtualPosts = interactions.repostedPosts
      .filter(id => !demoPosts.some(post => post.id === id))
      .map(id => {
        const replyData = interactions.replyData[id];
        return {
          id,
          userId: replyData?.userId || replyData?.author || 'user123',
          content: replyData?.content || `Reply/Comment ${id}`,
          likes: replyData?.likes || 1,
          comments: replyData?.comments || 0,
          shares: 0,
          reposts: replyData?.reposts || 0,
          timestamp: replyData?.timestamp || new Date().toISOString(),
          isLiked: false,
          isRepost: false,
          itemType: 'reply'
        } as Post;
      });
    
    return [...actualPosts, ...virtualPosts];
  };

  const getAllLikedItems = (): any[] => {
    const likedPosts = getLikedPosts().map(post => ({ ...post, itemType: 'post' }));
    const likedTools = getLikedTools().map(tool => ({ ...tool, itemType: 'tool' }));
    return [...likedPosts, ...likedTools].sort((a, b) => {
      return b.id.localeCompare(a.id);
    });
  };

  const getAllSavedItems = (): any[] => {
    const savedPosts = getSavedPosts().map(post => ({ ...post, itemType: 'post' }));
    const savedTools = getSavedTools().map(tool => ({ ...tool, itemType: 'tool' }));
    return [...savedPosts, ...savedTools].sort((a, b) => b.id.localeCompare(a.id));
  };

  const getAllRepostedItems = (): any[] => {
    const repostedPosts = getRepostedPosts().map(post => ({ ...post, itemType: 'post' }));
    return repostedPosts.sort((a, b) => b.id.localeCompare(a.id));
  };

  const getSavedCount = () => interactions.savedPosts.length + interactions.savedTools.length + interactions.savedComments.length;
  const getLikedCount = () => interactions.likedPosts.length + interactions.likedTools.length + interactions.likedComments.length;
  const getRepostedCount = () => interactions.repostedPosts.length + interactions.repostedComments.length;

  return (
    <UserInteractionsContext.Provider value={{
      interactions,
      likePost,
      unlikePost,
      savePost,
      unsavePost,
      repostPost,
      unrepostPost,
      likeTool,
      unlikeTool,
      saveTool,
      unsaveTool,
      likeComment,
      unlikeComment,
      saveComment,
      unsaveComment,
      repostComment,
      unrepostComment,
      isPostLiked,
      isToolLiked,
      isCommentLiked,
      isPostSaved,
      isToolSaved,
      isCommentSaved,
      isPostReposted,
      isCommentReposted,
      getAllLikedItems,
      getAllSavedItems,
      getAllRepostedItems,
      getLikedPosts,
      getLikedTools,
      getSavedPosts,
      getSavedTools,
      getRepostedPosts,
      getSavedCount,
      getLikedCount,
      getRepostedCount,
    }}>
      {children}
    </UserInteractionsContext.Provider>
  );
}

export function useUserInteractions() {
  const context = useContext(UserInteractionsContext);
  if (context === undefined) {
    throw new Error('useUserInteractions must be used within a UserInteractionsProvider');
  }
  return context;
}