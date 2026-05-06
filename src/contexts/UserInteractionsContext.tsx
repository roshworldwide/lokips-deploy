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
  // Store reply data for profile display
  replyData: Record<string, any>;
}

interface UserInteractionsContextType {
  interactions: UserInteractions;
  // Post functions
  likePost: (postId: string, postData?: any) => void;
  unlikePost: (postId: string) => void;
  savePost: (postId: string, postData?: any) => void;
  unsavePost: (postId: string) => void;
  repostPost: (postId: string, postData?: any) => void;
  unrepostPost: (postId: string) => void;
  // Tool functions
  likeTool: (toolId: string) => void;
  unlikeTool: (toolId: string) => void;
  saveTool: (toolId: string) => void;
  unsaveTool: (toolId: string) => void;
  // Comment functions
  likeComment: (commentId: string) => void;
  unlikeComment: (commentId: string) => void;
  saveComment: (commentId: string) => void;
  unsaveComment: (commentId: string) => void;
  repostComment: (commentId: string) => void;
  unrepostComment: (commentId: string) => void;
  // State checkers
  isPostLiked: (postId: string) => boolean;
  isToolLiked: (toolId: string) => boolean;
  isCommentLiked: (commentId: string) => boolean;
  isPostSaved: (postId: string) => boolean;
  isToolSaved: (toolId: string) => boolean;
  isCommentSaved: (commentId: string) => boolean;
  isPostReposted: (postId: string) => boolean;
  isCommentReposted: (commentId: string) => boolean;
  // Combined getters (posts + tools together)
  getAllLikedItems: () => any[];
  getAllSavedItems: () => any[];
  getAllRepostedItems: () => any[];
  // Individual getters (for backward compatibility)
  getLikedPosts: () => Post[];
  getLikedTools: () => AITool[];
  getSavedPosts: () => Post[];
  getSavedTools: () => AITool[];
  getRepostedPosts: () => Post[];
  // Count getters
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

  // Load from localStorage on mount (per user)
  useEffect(() => {
    // Get current user ID
    const currentUserJson = localStorage.getItem('lokips_current_user');
    if (!currentUserJson) return;
    
    try {
      const currentUser = JSON.parse(currentUserJson);
      const userId = currentUser.id;
      
      // Load user-specific interactions
      const saved = localStorage.getItem(`userInteractions_${userId}`);
      if (saved) {
        setInteractions(JSON.parse(saved));
      } else {
        // Initialize empty interactions for new user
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

// Save to localStorage whenever interactions change (per user)
  useEffect(() => {
    const currentUserJson = localStorage.getItem('lokips_current_user');
    if (!currentUserJson) return;
    try {
      const currentUser = JSON.parse(currentUserJson);
      const userId = currentUser.id;
      // Save only IDs + replyData (no large blobs) — quota-safe
      const compact = {
        ...interactions,
        replyData: {} // never persist replyData — it may contain media
      };
      safeLocalStorageSet(`userInteractions_${userId}`, compact);
      window.dispatchEvent(new CustomEvent('userInteractionsChanged', { detail: interactions }));
    } catch (error) {
      console.error('Failed to save user interactions:', error);
    }
  }, [interactions]);

  // Post functions
  const likePost = (postId: string, postData?: any) => {
    setInteractions(prev => {
      const newInteractions = {
        ...prev,
        likedPosts: [...prev.likedPosts.filter(id => id !== postId), postId],
        // Store reply data if provided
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
      
// Save compact post object (media stripped) to localStorage for Saved page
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
        // If no postData provided, try to find it from lokips_all_posts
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
      
      // Dispatch event to notify other components
      window.dispatchEvent(new CustomEvent('lokips-interaction-change', { detail: { postId } }));
      
      return newInteractions;
    });
  };

  const unsavePost = (postId: string) => {
    setInteractions(prev => ({
      ...prev,
      savedPosts: prev.savedPosts.filter(id => id !== postId)
    }));
    
// Also remove from localStorage
    const savedPostsData = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
    const updated = savedPostsData.filter((p: any) => p.id !== postId);
    safeLocalStorageSet('lokips_saved_posts', updated);
    
    console.log('🗑️ Unsaved post:', postId);
    
    // Dispatch event to notify other components
    window.dispatchEvent(new CustomEvent('lokips-interaction-change', { detail: { postId } }));
  };

  const repostPost = (postId: string, postData?: any) => {
    setInteractions(prev => {
      const newInteractions = {
        ...prev,
        repostedPosts: [...prev.repostedPosts.filter(id => id !== postId), postId],
        // Store reply data if provided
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

  // Tool functions
  const likeTool = (toolId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedTools: [...prev.likedTools.filter(id => id !== toolId), toolId]
    }));
    
    // Update the tool's likesCount in localStorage
    try {
      const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
      const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
      
      let tool: any = null;
      let storageKey = '';
      let toolIndex = -1;
      
      // Find the tool in live tools
      const liveIndex = liveTools.findIndex((t: any) => t.id === toolId);
      if (liveIndex !== -1) {
        tool = liveTools[liveIndex];
        storageKey = 'lokips_user_tools';
        toolIndex = liveIndex;
        
        // Update like count
        liveTools[liveIndex].likesCount = (liveTools[liveIndex].likesCount || 0) + 1;
        localStorage.setItem(storageKey, JSON.stringify(liveTools));
      }
      
      // Find the tool in offline tools
      const offlineIndex = offlineTools.findIndex((t: any) => t.id === toolId);
      if (offlineIndex !== -1 && liveIndex === -1) {
        tool = offlineTools[offlineIndex];
        storageKey = 'lokips_offline_tools';
        toolIndex = offlineIndex;
        
        // Update like count
        offlineTools[offlineIndex].likesCount = (offlineTools[offlineIndex].likesCount || 0) + 1;
        localStorage.setItem(storageKey, JSON.stringify(offlineTools));
      }
      
      // Create notification for tool owner
      if (tool) {
        const currentUserJson = localStorage.getItem('lokips_current_user');
        if (currentUserJson) {
          const currentUser = JSON.parse(currentUserJson);
          const toolOwnerId = tool.sellerId || tool.publisherId || tool.userId;
          
          createToolNotification(
            'like',
            tool.id,
            tool.name,
            toolOwnerId,
            currentUser.id,
            currentUser.name,
            currentUser.avatar
          );
        }
      }
    } catch (error) {
      console.error('Error updating tool like:', error);
    }
    
    console.log('❤️ Liked tool:', toolId);
  };

  const unlikeTool = (toolId: string) => {
    setInteractions(prev => ({
      ...prev,
      likedTools: prev.likedTools.filter(id => id !== toolId)
    }));
    
    // Update the tool's likesCount in localStorage
    try {
      const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
      const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
      
      // Find and update the tool in live tools
      const liveIndex = liveTools.findIndex((t: any) => t.id === toolId);
      if (liveIndex !== -1) {
        liveTools[liveIndex].likesCount = Math.max(0, (liveTools[liveIndex].likesCount || 0) - 1);
        localStorage.setItem('lokips_user_tools', JSON.stringify(liveTools));
      }
      
      // Find and update the tool in offline tools
      const offlineIndex = offlineTools.findIndex((t: any) => t.id === toolId);
      if (offlineIndex !== -1) {
        offlineTools[offlineIndex].likesCount = Math.max(0, (offlineTools[offlineIndex].likesCount || 0) - 1);
        localStorage.setItem('lokips_offline_tools', JSON.stringify(offlineTools));
      }
      
      // Dispatch event to refresh tool data
      window.dispatchEvent(new CustomEvent('tool-published'));
    } catch (error) {
      console.error('Error updating tool likes:', error);
    }
    
    console.log('💔 Unliked tool:', toolId);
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

  // Comment functions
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

  // State checkers
  const isPostLiked = (postId: string) => interactions.likedPosts.includes(postId);
  const isToolLiked = (toolId: string) => interactions.likedTools.includes(toolId);
  const isCommentLiked = (commentId: string) => interactions.likedComments.includes(commentId);
  const isPostSaved = (postId: string) => interactions.savedPosts.includes(postId);
  const isToolSaved = (toolId: string) => interactions.savedTools.includes(toolId);
  const isCommentSaved = (commentId: string) => interactions.savedComments.includes(commentId);
  const isPostReposted = (postId: string) => interactions.repostedPosts.includes(postId);
  const isCommentReposted = (commentId: string) => interactions.repostedComments.includes(commentId);

  // Individual getters
  const getLikedPosts = (): Post[] => {
    // Load liked posts from localStorage
    const likedPostsData = JSON.parse(localStorage.getItem('lokips_liked_posts') || '[]');
    
    // Also get posts from demoPosts that are liked
    const demoLikedPosts = demoPosts.filter((post: Post) => interactions.likedPosts.includes(post.id));
    
    // Combine and deduplicate
    const allLikedPosts = [...likedPostsData, ...demoLikedPosts];
    const uniquePosts = allLikedPosts.filter((post, index, self) => 
      index === self.findIndex((p) => p.id === post.id)
    );
    
    return uniquePosts as Post[];
  };

  const getLikedTools = (): AITool[] => {
    // Get demo tools
    const likedDemoTools = demoAITools.filter((tool: AITool) => interactions.likedTools.includes(tool.id));
    
    // Get user-created tools from localStorage
    const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
    const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
    const allUserTools = [...liveTools, ...offlineTools];
    const likedUserTools = allUserTools.filter((tool: any) => interactions.likedTools.includes(tool.id));
    
    return [...likedDemoTools, ...likedUserTools];
  };

  const getSavedPosts = (): Post[] => {
    // Load complete post objects from localStorage
    const savedPostsData = JSON.parse(localStorage.getItem('lokips_saved_posts') || '[]');
    
    // Also get posts from demoPosts that are saved
    const demoSavedPosts = demoPosts.filter((post: Post) => interactions.savedPosts.includes(post.id));
    
    // Combine and deduplicate
    const allSavedPosts = [...savedPostsData, ...demoSavedPosts];
    const uniquePosts = allSavedPosts.filter((post, index, self) => 
      index === self.findIndex((p) => p.id === post.id)
    );
    
    return uniquePosts as Post[];
  };

  const getSavedTools = (): AITool[] => {
    // Get demo tools
    const savedDemoTools = demoAITools.filter((tool: AITool) => interactions.savedTools.includes(tool.id));
    
    // Get user-created tools from localStorage
    const liveTools = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
    const offlineTools = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
    const allUserTools = [...liveTools, ...offlineTools];
    const savedUserTools = allUserTools.filter((tool: any) => interactions.savedTools.includes(tool.id));
    
    return [...savedDemoTools, ...savedUserTools];
  };

  const getRepostedPosts = (): Post[] => {
    // Get actual posts from demoPosts
    const actualPosts = demoPosts.filter((post: Post) => interactions.repostedPosts.includes(post.id));
    
    // Create virtual posts for reposted replies/comments that aren't in demoPosts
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

  // Combined getters (posts + tools together)
  const getAllLikedItems = (): any[] => {
    const likedPosts = getLikedPosts().map(post => ({ ...post, itemType: 'post' }));
    const likedTools = getLikedTools().map(tool => ({ ...tool, itemType: 'tool' }));
    // Sort by timestamp or ID (most recent first)
    return [...likedPosts, ...likedTools].sort((a, b) => {
      // For demo, sort by ID (in real app, use timestamp)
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

  // Count getters
  const getSavedCount = () => interactions.savedPosts.length + interactions.savedTools.length + interactions.savedComments.length;
  const getLikedCount = () => interactions.likedPosts.length + interactions.likedTools.length + interactions.likedComments.length;
  const getRepostedCount = () => interactions.repostedPosts.length + interactions.repostedComments.length;

  return (
    <UserInteractionsContext.Provider value={{
      interactions,
      // Post functions
      likePost,
      unlikePost,
      savePost,
      unsavePost,
      repostPost,
      unrepostPost,
      // Tool functions
      likeTool,
      unlikeTool,
      saveTool,
      unsaveTool,
      // Comment functions
      likeComment,
      unlikeComment,
      saveComment,
      unsaveComment,
      repostComment,
      unrepostComment,
      // State checkers
      isPostLiked,
      isToolLiked,
      isCommentLiked,
      isPostSaved,
      isToolSaved,
      isCommentSaved,
      isPostReposted,
      isCommentReposted,
      // Combined getters
      getAllLikedItems,
      getAllSavedItems,
      getAllRepostedItems,
      // Individual getters
      getLikedPosts,
      getLikedTools,
      getSavedPosts,
      getSavedTools,
      getRepostedPosts,
      // Count getters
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