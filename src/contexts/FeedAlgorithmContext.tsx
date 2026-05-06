import React, { createContext, useContext, useState, useEffect } from 'react';
import { Post, User } from '@/lib/index';
import { demoPosts, demoUsers } from '@/data/index';

// User interests categories
export const INTEREST_CATEGORIES = [
  'Technology', 'AI & Machine Learning', 'Web Development', 'Mobile Development',
  'Data Science', 'Cybersecurity', 'Cloud Computing', 'DevOps',
  'Design', 'UI/UX', 'Graphic Design', 'Product Design',
  'Business', 'Entrepreneurship', 'Marketing', 'Finance',
  'Science', 'Research', 'Innovation', 'Startups',
  'Gaming', 'Entertainment', 'Sports', 'Travel',
  'Health', 'Fitness', 'Lifestyle', 'Food',
  'Education', 'Career', 'Productivity', 'News'
];

// Suggested accounts for new users
export const SUGGESTED_ACCOUNTS = [
  { id: 'u1', username: 'sarah_chen', name: 'Sarah Chen', category: 'AI & Machine Learning', followers: 15200 },
  { id: 'u2', username: 'alex_dev', name: 'Alex Rivera', category: 'Web Development', followers: 8900 },
  { id: 'u3', username: 'jordan_design', name: 'Jordan Kim', category: 'UI/UX', followers: 12400 },
  { id: 'u4', username: 'marcus_data', name: 'Marcus Johnson', category: 'Data Science', followers: 9800 },
  { id: 'u5', username: 'emily_startup', name: 'Emily Davis', category: 'Entrepreneurship', followers: 18600 },
  { id: 'u6', username: 'david_security', name: 'David Wilson', category: 'Cybersecurity', followers: 7300 },
  { id: 'u7', username: 'lisa_mobile', name: 'Lisa Zhang', category: 'Mobile Development', followers: 11200 },
  { id: 'u8', username: 'ryan_cloud', name: 'Ryan Thompson', category: 'Cloud Computing', followers: 14500 }
];

interface UserProfile {
  id: string;
  interests: string[];
  following: string[];
  followers: string[];
  engagementHistory: Record<string, number>; // topic -> engagement score
  feedPreferences: {
    showFollowing: boolean;
    showTrending: boolean;
    showInterests: boolean;
    contentTypes: string[]; // 'text', 'image', 'video', 'poll'
  };
}

interface FeedAlgorithmContextType {
  userProfile: UserProfile | null;
  setUserInterests: (interests: string[]) => void;
  followUser: (userId: string) => void;
  unfollowUser: (userId: string) => void;
  getPersonalizedFeed: (userId: string) => Post[];
  updateEngagement: (userId: string, topic: string, score: number) => void;
  getSuggestedAccounts: (interests: string[]) => typeof SUGGESTED_ACCOUNTS;
  initializeNewUser: (userId: string, interests: string[], initialFollows: string[]) => void;
  posts: Post[];
  addPost: (post: Post) => void;
  updatePost: (postId: string, updates: Partial<Post>) => void;
  trendingHashtags: string[];
  trendingKeywords: string[];
}

const FeedAlgorithmContext = createContext<FeedAlgorithmContextType | undefined>(undefined);

export function FeedAlgorithmProvider({ children }: { children: React.ReactNode }) {
  const [posts, setPosts] = useState<Post[]>(demoPosts);
  const [userProfiles, setUserProfiles] = useState<Record<string, UserProfile>>({});
  const [trendingHashtags, setTrendingHashtags] = useState<string[]>([]);
  const [trendingKeywords, setTrendingKeywords] = useState<string[]>([]);

  // Extract hashtags and keywords
  const extractHashtags = (content: string): string[] => {
    const hashtags = content.match(/#\w+/g) || [];
    return hashtags.map(tag => tag.toLowerCase());
  };

  const extractKeywords = (content: string): string[] => {
    const commonWords = ['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those'];
    
    const words = content
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 2 && !commonWords.includes(word));
    
    return [...new Set(words)];
  };

  // Calculate content relevance score
  const calculateRelevanceScore = (post: Post, userProfile: UserProfile): number => {
    let score = 0;
    
    // Base engagement score
    score += (post.likes * 1) + (post.reposts || 0) * 2 + (post.shares * 1.5) + (post.comments * 3);
    
    // Recency bonus (newer posts get higher scores)
    const postAge = Date.now() - new Date(post.timestamp).getTime();
    const hoursSincePost = postAge / (1000 * 60 * 60);
    const recencyBonus = Math.max(0, 100 - hoursSincePost * 2); // Decreases over time
    score += recencyBonus;
    
    // Interest matching
    const postContent = post.content.toLowerCase();
    const postHashtags = extractHashtags(post.content);
    const postKeywords = extractKeywords(post.content);
    
    userProfile.interests.forEach(interest => {
      const interestLower = interest.toLowerCase();
      if (postContent.includes(interestLower) || 
          postHashtags.some(tag => tag.includes(interestLower)) ||
          postKeywords.some(word => word.includes(interestLower))) {
        score += 50;
        
        // Bonus for high engagement with this topic
        const engagementScore = userProfile.engagementHistory[interest] || 0;
        score += engagementScore * 10;
      }
    });
    
    // Trending bonus
    const hasTrendingHashtag = postHashtags.some(tag => trendingHashtags.includes(tag));
    const hasTrendingKeyword = postKeywords.some(word => trendingKeywords.includes(word));
    
    if (hasTrendingHashtag) score += 30;
    if (hasTrendingKeyword) score += 20;
    
    // Following bonus
    if (userProfile.following.includes(post.userId)) {
      score += 100; // High priority for followed users
    }
    
    // User's own posts get highest priority
    if (post.userId === userProfile.id) {
      score += 200;
    }
    
    return score;
  };

  // Update trending topics
  const updateTrending = () => {
    const hashtagCount: Record<string, number> = {};
    const keywordCount: Record<string, number> = {};
    
    // Count from recent posts (last 24 hours)
    const recentPosts = posts.filter(post => {
      const postTime = new Date(post.timestamp).getTime();
      const dayAgo = Date.now() - (24 * 60 * 60 * 1000);
      return postTime > dayAgo;
    });

    recentPosts.forEach(post => {
      const hashtags = extractHashtags(post.content);
      const keywords = extractKeywords(post.content);
      
      hashtags.forEach(tag => {
        hashtagCount[tag] = (hashtagCount[tag] || 0) + 1;
      });
      
      keywords.forEach(word => {
        keywordCount[word] = (keywordCount[word] || 0) + 1;
      });
    });

    const topHashtags = Object.entries(hashtagCount)
      .filter(([_, count]) => count >= 2)
      .sort(([_, a], [__, b]) => b - a)
      .slice(0, 10)
      .map(([tag, _]) => tag);

    const topKeywords = Object.entries(keywordCount)
      .filter(([_, count]) => count >= 3)
      .sort(([_, a], [__, b]) => b - a)
      .slice(0, 15)
      .map(([word, _]) => word);

    setTrendingHashtags(topHashtags);
    setTrendingKeywords(topKeywords);
  };

  // Initialize new user
  const initializeNewUser = (userId: string, interests: string[], initialFollows: string[]) => {
    const newProfile: UserProfile = {
      id: userId,
      interests,
      following: initialFollows,
      followers: [],
      engagementHistory: {},
      feedPreferences: {
        showFollowing: true,
        showTrending: true,
        showInterests: true,
        contentTypes: ['text', 'image', 'video', 'poll']
      }
    };
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: newProfile
    }));
    
    console.log('👤 New user initialized:', userId, 'with interests:', interests);
  };

  // Set user interests
  const setUserInterests = (interests: string[]) => {
    // This would typically be called with the current user's ID
    const userId = 'current_user'; // Replace with actual current user ID
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        interests
      }
    }));
  };

  // Follow/unfollow users
  const followUser = (targetUserId: string) => {
    const userId = 'current_user';
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        following: [...(prev[userId]?.following || []), targetUserId]
      },
      [targetUserId]: {
        ...prev[targetUserId],
        followers: [...(prev[targetUserId]?.followers || []), userId]
      }
    }));
  };

  const unfollowUser = (targetUserId: string) => {
    const userId = 'current_user';
    
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        following: (prev[userId]?.following || []).filter(id => id !== targetUserId)
      },
      [targetUserId]: {
        ...prev[targetUserId],
        followers: (prev[targetUserId]?.followers || []).filter(id => id !== userId)
      }
    }));
  };

  // Update engagement score
  const updateEngagement = (userId: string, topic: string, score: number) => {
    setUserProfiles(prev => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        engagementHistory: {
          ...prev[userId]?.engagementHistory,
          [topic]: (prev[userId]?.engagementHistory?.[topic] || 0) + score
        }
      }
    }));
  };

  // Get personalized feed
  const getPersonalizedFeed = (userId: string): Post[] => {
    const userProfile = userProfiles[userId];
    
    // Filter posts: ONLY show thread heads and non-thread posts
    // NEVER show thread continuation posts (isThreadHead === false) in main feed
    const feedPosts = posts.filter(post => {
      // Show if it's a thread head
      if (post.isThreadHead === true) return true;
      // Show if it's not part of a thread at all
      if (!post.threadId || post.threadId === null) return true;
      // Hide thread continuation posts
      if (post.isThreadHead === false) return false;
      // Default: show (for posts without thread metadata)
      return true;
    });
    
    if (!userProfile) {
      return feedPosts.slice(0, 20); // Return recent posts for users without profile
    }

    // Calculate relevance scores for filtered posts
    const scoredPosts = feedPosts.map(post => ({
      post,
      score: calculateRelevanceScore(post, userProfile)
    }));

    // Sort by relevance score and return posts
    return scoredPosts
      .sort((a, b) => b.score - a.score)
      .map(item => item.post)
      .slice(0, 50); // Limit to top 50 posts
  };

  // Get suggested accounts based on interests
  const getSuggestedAccounts = (interests: string[]) => {
    return SUGGESTED_ACCOUNTS
      .filter(account => interests.includes(account.category))
      .sort((a, b) => b.followers - a.followers)
      .slice(0, 8);
  };

  // Add new post
  const addPost = (post: Post) => {
    const enhancedPost = {
      ...post,
      hashtags: extractHashtags(post.content),
      keywords: extractKeywords(post.content),
      isNew: true,
      timestamp: new Date().toISOString()
    };
    
    setPosts(prev => [enhancedPost, ...prev]);
    
    // Update trending topics
    setTimeout(updateTrending, 100);
    
    console.log('📝 New post added to feed algorithm:', enhancedPost.id);
  };

  // Update existing post
  const updatePost = (postId: string, updates: Partial<Post>) => {
    setPosts(prev => prev.map(post => 
      post.id === postId ? { ...post, ...updates } : post
    ));
  };

  // Update trending topics periodically
  useEffect(() => {
    updateTrending();
    const interval = setInterval(updateTrending, 5 * 60 * 1000); // Every 5 minutes
    return () => clearInterval(interval);
  }, [posts]);

  const currentUserProfile = userProfiles['current_user'] || null;

  return (
    <FeedAlgorithmContext.Provider value={{
      userProfile: currentUserProfile,
      setUserInterests,
      followUser,
      unfollowUser,
      getPersonalizedFeed,
      updateEngagement,
      getSuggestedAccounts,
      initializeNewUser,
      posts,
      addPost,
      updatePost,
      trendingHashtags,
      trendingKeywords
    }}>
      {children}
    </FeedAlgorithmContext.Provider>
  );
}

export function useFeedAlgorithm() {
  const context = useContext(FeedAlgorithmContext);
  if (context === undefined) {
    throw new Error('useFeedAlgorithm must be used within a FeedAlgorithmProvider');
  }
  return context;
}