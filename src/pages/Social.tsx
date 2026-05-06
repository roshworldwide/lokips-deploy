import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRefresh } from '@/contexts/RefreshContext';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { PostSuccessNotification } from '@/components/PostSuccessNotification';

import { TrendingTopics } from '@/components/TrendingTopics';
import { useAuth } from '@/hooks/useAuth';
import { SEO } from '@/components/SEO';
import { motion, AnimatePresence } from 'framer-motion';
import { InlinePostCreator } from '@/components/InlinePostCreator';
import { 
  Search, 
  TrendingUp, 
  Users, 
  Sparkles, 
  MessageSquare, 
  Heart, 
  Edit, 
  Zap, 
  PlusCircle, 
  Upload, 
  BarChart3, 
  Calendar, 
  Clock, 
  Activity,
  Repeat2,
  Share2,
  Bookmark,
  ArrowLeft
} from 'lucide-react';
import { Post, User, AITool, ROUTE_PATHS } from '@/lib/index';
import { demoUsers, demoPosts } from '@/data/index';
import { PostCard } from '@/components/Cards';
import { RefreshableContent } from '@/components/RefreshableContent';
import { InlinePostDetail } from '@/components/InlinePostDetail';
import { FeedSkeleton, FeedErrorState, FeedLoadingMore, FeedEmpty } from '@/components/feed/FeedStates';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { springPresets, staggerContainer, staggerItem } from '@/lib/motion';
import { resetScrollPosition } from '@/lib/scrollUtils';

/**
 * Lokips Social Feed - X.com Style
 * The main social hub with For You and Following tabs
 */
export default function Social() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    getPostsForUser,
    getPersonalizedFeed,
    addPost,
    updatePost,
    trendingHashtags,
    trendingKeywords,
    posts: allPosts,
    userProfile,
    needsOnboarding,
    resetOnboarding,
    isLoading: feedIsLoading,
    isLoadingMore: feedIsLoadingMore,
    isRefreshing: feedIsRefreshing,
    error: feedError,
    hasMore: feedHasMore,
    loadMore: loadMoreFeed,
    refreshPosts: refreshFeedFromApi,
  } = usePostDistribution();
  
  // Add global function for testing onboarding reset
  useEffect(() => {
    (window as any).resetOnboarding = () => {
      resetOnboarding('current_user');
      navigate('/auth');
    };
    
    return () => {
      delete (window as any).resetOnboarding;
    };
  }, [resetOnboarding]);
  const [showPostSuccess, setShowPostSuccess] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [isFeedRefreshing, setIsFeedRefreshing] = useState(false);

  const { refreshSocialFeed, isSocialRefreshing, postsVersion } = useRefresh();

  const [activeTab, setActiveTab] = useState<'social' | 'marketplace'>('social');
  const [isPostExpanded, setIsPostExpanded] = useState(true);
  const [forceRender, setForceRender] = useState(0);
  // Sentinel for infinite-scroll: when this div enters the viewport, load more posts.
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  
  // Get personalized feed for current user - use useMemo to ensure updates
  const posts = useMemo(() => {
    // ✅ FIX: Get actual user ID from localStorage, never use 'current_user' string
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    const actualUserId = user?.id || currentUser?.id;
    
    // If no user ID available, return empty array (user not logged in)
    if (!actualUserId) {
      console.log('⚠️ No user ID available, returning empty posts');
      return [];
    }
    
    // Use advanced personalized feed if user has profile, otherwise fallback to basic feed
    const userPosts = userProfile ? 
      getPersonalizedFeed(actualUserId) : 
      getPostsForUser(actualUserId);
    
    console.log('📱 Getting posts for user:', actualUserId, 'count:', userPosts.length, 'using:', userProfile ? 'personalized' : 'basic', 'allPosts:', allPosts.length);
    return userPosts;
  }, [allPosts, user?.id, getPostsForUser, getPersonalizedFeed, userProfile, forceRender]);
  
  // ✅ FIX: Force reload posts from localStorage if posts are empty on mount (new user issue)
  useEffect(() => {
    if (posts.length === 0 && allPosts.length === 0) {
      console.log('📱 Posts still empty — forcing re-render');
      // Trigger the lokips-posts-loaded event to reload from localStorage
      window.dispatchEvent(new CustomEvent('lokips-posts-loaded'));
      // Also force a re-render after a short delay
      setTimeout(() => setForceRender(prev => prev + 1), 100);
      // Try again after 500ms if still empty
      setTimeout(() => {
        if (posts.length === 0) {
          console.log('📱 Still empty after 100ms, trying again...');
          window.dispatchEvent(new CustomEvent('lokips-posts-loaded'));
          setForceRender(prev => prev + 1);
        }
      }, 500);
    }
  }, [posts.length, allPosts.length]);
  
  // ✅ Additional check: If allPosts updates but posts is still empty, force re-render
  useEffect(() => {
    if (allPosts.length > 0 && posts.length === 0) {
      console.log('📱 allPosts has data but posts is empty, forcing re-render');
      setForceRender(prev => prev + 1);
    }
  }, [allPosts.length, posts.length]);

  // ✅ Infinite scroll: when the sentinel enters the viewport, fetch the next page.
  useEffect(() => {
    const node = loadMoreSentinelRef.current;
    if (!node) return;
    const root = document.getElementById('main-scroll-container') ?? null;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && feedHasMore && !feedIsLoadingMore && !feedIsLoading) {
            void loadMoreFeed();
          }
        }
      },
      { root, rootMargin: '400px 0px', threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [feedHasMore, feedIsLoadingMore, feedIsLoading, loadMoreFeed]);
  
  // ✅ Listen for direct localStorage changes from PostCard
  useEffect(() => {
    function handleChange() {
      console.log('📥 Posts changed - forcing re-render');
      // Force re-render to pick up updated posts from localStorage
      setForceRender(prev => prev + 1);
    }
    
    window.addEventListener('lokips-posts-changed', handleChange);
    return () => window.removeEventListener('lokips-posts-changed', handleChange);
  }, []);
  
  // ✅ Handle URL query parameter for direct post view (from Videos page)
  useEffect(() => {
    const postId = searchParams.get('post');
    const scrollTo = searchParams.get('scrollTo');
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    const isOnboarding = currentUser && (!currentUser.interests || currentUser.interests.length === 0);

    if (postId && allPosts.length > 0 && !isOnboarding) {
      const post = allPosts.find(p => p.id === postId);
      if (post) {
        console.log('🔗 Opening post from URL:', postId, scrollTo ? '(scroll to: ' + scrollTo + ')' : '');
        // If no source was pre-set (e.g. from Videos), default to 'external'
        if (!sessionStorage.getItem('lokips_post_source')) {
          sessionStorage.setItem('lokips_post_source', 'external');
        }
        setSelectedPost(post);
        // Clear the query parameter
        setSearchParams({});
        // If scrollTo=comments, scroll modal to comments section after a short delay
        if (scrollTo === 'comments') {
          setTimeout(() => {
            const commentSection = document.getElementById('post-detail-comments');
            if (commentSection) {
              commentSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }, 400);
        }
      } else {
        console.warn('⚠️ Post not found:', postId);
        setSearchParams({});
      }
    }
  }, [searchParams, allPosts, setSearchParams]);
  
  // Handle scroll restoration using the XLayout scroll container
  useEffect(() => {
    if (selectedPost) {
      // Post detail is open — container was already scrolled to top in onPostClick
    } else {
      // Returning to feed — restore saved scroll position
      const savedPosition = sessionStorage.getItem('socialFeedScrollFromPost');
      requestAnimationFrame(() => {
        setTimeout(() => {
          const pos = savedPosition ? parseInt(savedPosition) : 0;
          if (pos > 0) {
            const container = document.getElementById('main-scroll-container');
            if (container) {
              container.scrollTop = pos;
            } else {
              window.scrollTo(0, pos);
            }
            sessionStorage.removeItem('socialFeedScrollFromPost');
            console.log('✅ Scroll restored to:', pos);
          }
        }, 50);
      });
    }
  }, [selectedPost]);

  
  // Disable browser's built-in scroll restoration
  useEffect(() => {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
      console.log('🚫 Disabled browser scroll restoration');
    }
  }, []);
  
  // Clear saved scroll position when navigating away from Social page
  useEffect(() => {
    return () => {
      // Cleanup when component unmounts (user navigates to different page)
      sessionStorage.removeItem('socialFeedScrollFromPost');
      console.log('🗑️ Cleared scroll position on page navigation');
    };
  }, []);
  
  // (Debug scroll monitoring removed — no longer needed)
  

  // Listen for post deletion events from MeatballMenu
  useEffect(() => {
    function handlePostDeleted(e: Event) {
      const customEvent = e as CustomEvent;
      const { postId } = customEvent.detail;
      console.log('📥 Post deleted:', postId, '- forcing re-render');
      // Force re-render to pick up updated posts from localStorage
      setForceRender(prev => prev + 1);
    }
    window.addEventListener('lokips-post-deleted', handlePostDeleted);
    return () => window.removeEventListener('lokips-post-deleted', handlePostDeleted);
  }, []);
  
  // DISABLED: Handle refresh scroll issues - was causing auto-scrolling interference
  // useEffect(() => {
  //   forceScrollFix(); // DISABLED - was interfering with scroll restoration
  // }, [posts]);
  
  // DISABLED: Fix scroll on component mount - was causing auto-scrolling interference
  // useEffect(() => {
  //   forceScrollFix(); // DISABLED - was interfering with scroll restoration
  //   const scrollMonitor = setInterval(() => {
  //     if (document.body.style.overflow === 'hidden') {
  //       fixScrollIssues(); // DISABLED
  //     }
  //   }, 100);
  //   return () => clearInterval(scrollMonitor);
  // }, []);
  
  // Temporarily disable scroll jump monitoring to prevent interference
  // useEffect(() => {
  //   if (!selectedPost) {
  //     let lastScrollPos = 0;
  //     const monitorScroll = () => {
  //       const currentPos = window.pageYOffset || document.documentElement.scrollTop;
  //       if (Math.abs(currentPos - lastScrollPos) > 100) {
  //         console.log('🚨 SCROLL JUMP DETECTED! From', lastScrollPos, 'to', currentPos);
  //       }
  //       lastScrollPos = currentPos;
  //     };
  //     
  //     const scrollMonitor = setInterval(monitorScroll, 50);
  //     return () => clearInterval(scrollMonitor);
  //   }
  // }, [selectedPost]);
  
  // DISABLED: Continuous scroll saving was corrupting our restoration positions
  // The scroll event listener was overwriting sessionStorage with wrong values during restoration
  // This was causing the auto-scrolling issue - we save position 4845, but scroll listener overwrites it with 207
  // useEffect(() => {
  //   const handleScroll = () => {
  //     sessionStorage.setItem('socialFeedScrollPosition', currentScroll.toString()); // This was the culprit!
  //   };
  //   window.addEventListener('scroll', handleScroll);
  // }, []);
  
  // Force re-render when posts change
  // REMOVED: This useEffect was causing unnecessary re-renders
  // useEffect(() => {
  //   console.log('🔄 Posts changed in Social page, count:', posts.length);
  //   setForceRender(prev => prev + 1);
  // }, [posts]);
  
  // Listen for lokips-user-ready event (fired after login/onboarding)
  useEffect(() => {
    function handleUserReady() {
      console.log('🔄 User ready event received — reloading feed');
      setForceRender(prev => prev + 1);
    }
    
    window.addEventListener('lokips-user-ready', handleUserReady);
    return () => window.removeEventListener('lokips-user-ready', handleUserReady);
  }, []);
  
  // Load demo posts immediately on mount if lokips_all_posts is empty
  useEffect(() => {
    const existingPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    
    if (existingPosts.length === 0) {
      console.log('📱 No posts in localStorage — loading demo posts immediately');
      
      const DEMO_POSTS: any[] = [
        { id: 'demo1', content: 'Welcome to Lokips! 🚀 The future of AI collaboration starts here. Share your projects, discover tools, and connect with innovators. #AI #tech', authorName: 'Lokips', authorHandle: 'lokips', authorId: 'system', userId: 'system', authorAvatar: null as string | null, likes: 234, reposts: 89, comments: 45, shares: 12, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 3600000).toISOString(), media: null as string | null, hashtags: ['#AI', '#tech'], isLiked: false, isReposted: false },
        { id: 'demo2', content: 'Just deployed a new computer vision model that can detect objects in real-time! Accuracy jumped from 85% to 97%. Open-sourcing it next week. #AI #ComputerVision #OpenSource', authorName: 'Sarah Chen', authorHandle: 'sarah_ai', authorId: 'mock-sarah', userId: 'mock-sarah', authorAvatar: null as string | null, likes: 567, reposts: 134, comments: 89, shares: 45, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 7200000).toISOString(), media: null as string | null, hashtags: ['#AI', '#ComputerVision', '#OpenSource'], isLiked: false, isReposted: false },
        { id: 'demo3', content: 'Hot take: The best AI tools are the ones that make themselves invisible. Users shouldn\'t need to know there\'s AI behind the scenes. #UX #AI #ProductDesign', authorName: 'Alex Rivera', authorHandle: 'alex_dev', authorId: 'mock-alex', userId: 'mock-alex', authorAvatar: null as string | null, likes: 892, reposts: 201, comments: 156, shares: 78, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 14400000).toISOString(), media: null as string | null, hashtags: ['#UX', '#AI', '#ProductDesign'], isLiked: false, isReposted: false },
        { id: 'demo4', content: 'Built a text-to-speech engine that sounds more natural than any commercial solution. The secret? Training on audiobooks instead of news clips. 🎙️ #TTS #NLP', authorName: 'Mike Johnson', authorHandle: 'mike_j', authorId: 'mock-mike', userId: 'mock-mike', authorAvatar: null as string | null, likes: 445, reposts: 98, comments: 67, shares: 34, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 28800000).toISOString(), media: null as string | null, hashtags: ['#TTS', '#NLP'], isLiked: false, isReposted: false },
        { id: 'demo5', content: 'Blockchain + AI = The most overhyped combo of 2026? Or genuinely transformative? I\'ve been building at this intersection for 2 years. Here\'s what I\'ve learned 🧵', authorName: 'Emma Wilson', authorHandle: 'emma_w', authorId: 'mock-emma', userId: 'mock-emma', authorAvatar: null as string | null, likes: 1203, reposts: 345, comments: 234, shares: 123, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 43200000).toISOString(), media: null as string | null, hashtags: ['#Blockchain', '#AI'], isLiked: false, isReposted: false },
        { id: 'demo6', content: 'Launched our startup\'s MVP today! 6 months of building, 3 pivots, and 847 cups of coffee later. If you\'re working on developer tools, let\'s connect! 💪 #Startup #DevTools', authorName: 'David Park', authorHandle: 'david_p', authorId: 'mock-david', userId: 'mock-david', authorAvatar: null as string | null, likes: 678, reposts: 156, comments: 112, shares: 56, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 57600000).toISOString(), media: null as string | null, hashtags: ['#Startup', '#DevTools'], isLiked: false, isReposted: false },
        { id: 'demo7', content: 'Reminder: Your side project doesn\'t need to be a billion-dollar idea. Build things that solve YOUR problems first. The market will find you. #Indie #BuildInPublic', authorName: 'Lisa Wang', authorHandle: 'lisa_wang', authorId: 'mock-lisa', userId: 'mock-lisa', authorAvatar: null as string | null, likes: 1567, reposts: 432, comments: 198, shares: 89, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 72000000).toISOString(), media: null as string | null, hashtags: ['#Indie', '#BuildInPublic'], isLiked: false, isReposted: false },
        { id: 'demo8', content: 'The gap between "I have an idea" and "I shipped it" is smaller than ever. No-code tools, AI assistants, and open-source libraries make it possible to build anything in weeks. 🔥', authorName: 'Tom Baker', authorHandle: 'tom_b', authorId: 'mock-tom', userId: 'mock-tom', authorAvatar: null as string | null, likes: 934, reposts: 267, comments: 145, shares: 67, likedBy: [] as string[], repostedBy: [] as string[], timestamp: new Date(Date.now() - 86400000).toISOString(), media: null as string | null, hashtags: ['#NoCode', '#AI'], isLiked: false, isReposted: false },
      ];
      
      localStorage.setItem('lokips_all_posts', JSON.stringify(DEMO_POSTS));
      console.log('✅ Loaded', DEMO_POSTS.length, 'demo posts to localStorage');
      
      // Dispatch custom event to notify PostDistributionContext (storage event doesn't work in same tab)
      window.dispatchEvent(new CustomEvent('lokips-posts-loaded', { detail: { posts: DEMO_POSTS } }));
      setForceRender(prev => prev + 1);
    }
  }, []); // Run once on mount
  
  // Safety net: If posts are still empty after mount, force reload
  useEffect(() => {
    if (posts.length === 0) {
      const timer = setTimeout(() => {
        console.log('📱 Posts still empty — forcing re-render');
        setForceRender(prev => prev + 1);
        window.dispatchEvent(new CustomEvent('lokips-posts-loaded'));
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [posts.length]);
  
  
  
  
  
  // Sort posts by priority: user's new posts first, then by recency and engagement
  const sortedPosts = useMemo(() => {
    console.log('🔄 Sorting posts, total count:', posts.length);
    
    // Log thread posts for debugging
    const threadPosts = posts.filter(p => p.threadId);
    if (threadPosts.length > 0) {
      console.log('🧵 Thread posts found:', threadPosts.map(p => ({
        id: p.id,
        threadId: p.threadId,
        isThreadHead: p.isThreadHead,
        content: p.content.substring(0, 20)
      })));
    }
    
    // Deduplicate posts by ID first
    const seenIds = new Set<string>();
    const uniquePosts = posts.filter(post => {
      if (seenIds.has(post.id)) {
        console.warn('⚠️ Duplicate post detected and removed:', post.id);
        return false;
      }
      seenIds.add(post.id);
      return true;
    });
    
    console.log('✅ Deduplicated:', posts.length, '→', uniquePosts.length, 'posts');
    
    const sorted = [...uniquePosts].sort((a, b) => {
      // ✅ FIX: Get actual user ID from localStorage
      const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
      const currentUserId = user?.id || currentUser?.id || '';
      
      // Prioritize user's own new posts at the very top
      const aIsUserNew = a.userId === currentUserId && (a as any).isNew;
      const bIsUserNew = b.userId === currentUserId && (b as any).isNew;
      
      if (aIsUserNew && !bIsUserNew) return -1;
      if (!aIsUserNew && bIsUserNew) return 1;
      
      // Then prioritize refresh posts
      const aIsRefresh = a.id.startsWith('refresh-');
      const bIsRefresh = b.id.startsWith('refresh-');
      
      if (aIsRefresh && !bIsRefresh) return -1;
      if (!aIsRefresh && bIsRefresh) return 1;
      
      // Then sort by timestamp (most recent first)
      const timeA = new Date(a.timestamp).getTime();
      const timeB = new Date(b.timestamp).getTime();
      
      if (timeA !== timeB) return timeB - timeA;
      
      // Finally by engagement
      const engagementA = a.likes + (a.reposts || 0) + a.shares;
      const engagementB = b.likes + (b.reposts || 0) + b.shares;
      return engagementB - engagementA;
    });
    console.log('✅ Sorted posts, first 3 IDs:', sorted.slice(0, 3).map(p => p.id));
    return sorted;
  }, [posts, user?.id]);

  // Handle refresh for mobile pull-to-refresh (preserve scroll position)
  const handleRefresh = async () => {
    await refreshSocialFeed();
    // Don't reset scroll position for pull-to-refresh
  };
  
  // Handle manual refresh (double-tap social button) - should go to top
  const handleManualRefresh = async () => {
    resetScrollPosition();
    await refreshSocialFeed();
  };

  const triggerFeedRefresh = useCallback((scrollToTop = false) => {
    setIsFeedRefreshing(true);
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('lokips-posts-loaded'));
      setForceRender(prev => prev + 1);
      setIsFeedRefreshing(false);
      if (scrollToTop) {
        const container = document.getElementById('main-scroll-container');
        if (container) container.scrollTop = 0;
        else window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 800);
  }, []);

  // Auto-refresh on mount (app open)
  useEffect(() => {
    triggerFeedRefresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-refresh when tab becomes visible (user returns to app)
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        triggerFeedRefresh(false);
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [triggerFeedRefresh]);

  // Listen for refresh-feed event (dispatched on double-click of sidebar social button)
  useEffect(() => {
    function handleRefreshFeedEvent() {
      triggerFeedRefresh(true);
    }
    window.addEventListener('refresh-feed', handleRefreshFeedEvent);
    return () => window.removeEventListener('refresh-feed', handleRefreshFeedEvent);
  }, [triggerFeedRefresh]);


  const handlePostSubmit = (data: any) => {
    const timestamp = new Date().toISOString();
    // ✅ FIX: Get actual user ID from localStorage
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    const userId = user?.id || currentUser?.id || '';
    const baseId = Date.now();
    
    console.log('🎯 handlePostSubmit called with data:', {
      hasThreadPosts: !!data.threadPosts,
      threadPostsLength: data.threadPosts?.length || 0,
      mainContent: data.content.substring(0, 30)
    });
    
    // Check if this is a thread (has threadPosts array)
    if (data.threadPosts && data.threadPosts.length > 0) {
      // Create thread with unique threadId
      const threadId = `thread-${baseId}`;
      
      console.log(`🧵 Creating thread with ID: ${threadId}, total posts: ${data.threadPosts.length + 1}`);
      
      // Determine mediaType for thread head
      const hasVideosMain = data.videos && data.videos.length > 0;
      const hasImagesMain = data.images && data.images.length > 0;
      const mediaTypeMain = hasVideosMain ? 'video' : (hasImagesMain ? 'image' : undefined);
      const combinedMediaMain = hasVideosMain ? data.videos : (hasImagesMain ? data.images : null);
      
      // Create main post (thread head - shown in feed)
      const mainPost: Post = {
        id: `p-new-${baseId}`,
        userId: userId,
        authorName: user?.name,
        authorHandle: user?.username,
        authorAvatar: user?.avatar || null,
        content: data.content,
        likes: 0,
        comments: 0,
        shares: 0,
        reposts: 0,
        impressions: 0, // ✅ Real impression tracking starts at 0
        timestamp: timestamp,
        isLiked: false,
        isReposted: false,
        likedBy: [],
        repostedBy: [],
        hashtags: data.content.match(/#\w+/g) || [],
        images: data.images || [],
        videos: data.videos || [],
        media: combinedMediaMain,
        mediaType: mediaTypeMain,
        ...(data.codeSnippets && data.codeSnippets.length > 0 ? { codeSnippets: data.codeSnippets } : {}),
        threadId: threadId,
        threadPosition: 1,
        isThreadHead: true,
        parentId: null
      };
      
      console.log('📝 Adding thread head post:', mainPost.id, 'isThreadHead:', mainPost.isThreadHead, 'content:', mainPost.content.substring(0, 20));
      addPost(mainPost);
      
      // Create thread continuation posts (NOT shown in feed)
      data.threadPosts.forEach((threadPost: any, index: number) => {
        // Determine mediaType for thread continuation
        const hasVideosCont = threadPost.videos && threadPost.videos.length > 0;
        const hasImagesCont = threadPost.images && threadPost.images.length > 0;
        const mediaTypeCont = hasVideosCont ? 'video' : (hasImagesCont ? 'image' : undefined);
        const combinedMediaCont = hasVideosCont ? threadPost.videos : (hasImagesCont ? threadPost.images : null);
        
        const continuationPost: Post = {
          id: `p-new-${baseId}-cont-${index + 1}`,
          userId: userId,
          authorName: user?.name,
          authorHandle: user?.username,
          authorAvatar: user?.avatar || null,
          content: threadPost.content,
          likes: 0,
          comments: 0,
        shares: 0,
        reposts: 0,
        impressions: 0, // ✅ Real impression tracking starts at 0
          timestamp: new Date(Date.now() + index + 1).toISOString(),
          isLiked: false,
          isReposted: false,
          likedBy: [],
          repostedBy: [],
          hashtags: threadPost.content.match(/#\w+/g) || [],
          images: threadPost.images || [],
          videos: threadPost.videos || [],
          media: combinedMediaCont, // ✅ For Videos page compatibility
          mediaType: mediaTypeCont, // ✅ For video detection
          threadId: threadId,
          threadPosition: index + 2,
          isThreadHead: false, // NOT shown in main feed
          parentId: mainPost.id
        };
        
        console.log(`📝 Adding thread continuation post ${index + 2}:`, continuationPost.id, 'isThreadHead:', continuationPost.isThreadHead, 'content:', continuationPost.content.substring(0, 20));
        addPost(continuationPost);
      });
      
      console.log(`✅ Thread created with ${data.threadPosts.length + 1} posts (threadId: ${threadId})`);
    } else {
      // Regular single post (no thread)
      // Determine mediaType based on what media is attached
      const hasVideos = data.videos && data.videos.length > 0;
      const hasImages = data.images && data.images.length > 0;
      const mediaType = hasVideos ? 'video' : (hasImages ? 'image' : undefined);
      
      // Combine media for backward compatibility (Videos page checks post.media)
      const combinedMedia = hasVideos ? data.videos : (hasImages ? data.images : null);
      
      const newPost: Post = {
        id: `p-new-${Date.now()}`,
        userId: userId,
        authorName: user?.name,
        authorHandle: user?.username,
        authorAvatar: user?.avatar || null,
        content: data.content,
        likes: 0,
        comments: 0,
        shares: 0,
        reposts: 0,
        impressions: 0, // ✅ Real impression tracking starts at 0
        timestamp: timestamp,
        isLiked: false,
        isReposted: false,
        likedBy: [],
        repostedBy: [],
        hashtags: data.content.match(/#\w+/g) || [],
        images: data.images || [],
        videos: data.videos || [],
        media: combinedMedia,
        mediaType: mediaType,
        ...(data.codeSnippets && data.codeSnippets.length > 0 ? { codeSnippets: data.codeSnippets } : {})
      };
      
      console.log('📝 Adding single post:', newPost.id, 'content:', newPost.content.substring(0, 20));
      addPost(newPost);
      
      console.log('✅ New post created and added to feed:', newPost.id);
    }
    
    // Show success notification
    setShowPostSuccess(true);

    // Dispatch event so TrendingTopics component re-analyzes
    window.dispatchEvent(new Event('lokips-post-created'));

    // Force re-render to ensure UI updates
    setForceRender(prev => prev + 1);
  };

  return (
    <div className="relative">
      {/* Post Success Notification */}
      <PostSuccessNotification 
        show={showPostSuccess}
        onClose={() => setShowPostSuccess(false)}
        message="Your post was sent"
      />
      

      <SEO
        title="Social Feed"
        description="Connect with the AI community. Share insights, discover trends, and engage with fellow AI enthusiasts, researchers, and developers in our social network."
        keywords="AI community, social network, AI discussions, machine learning community, AI trends, tech social media"
        canonical={`${window.location.origin}/`}
      />
      
      {/* Post Detail View - Center Column Only (Instant Like X.com) */}
      {selectedPost && (
        // ✅ FIX: outer div has NO overflow-y-auto; InlinePostDetail manages its own scroll so sticky works
        <div className="absolute inset-0 z-40 bg-background flex flex-col">
          <InlinePostDetail
            post={selectedPost}
            onBack={() => {
              const source = sessionStorage.getItem('lokips_post_source') || 'feed';
              const sourceUrl = sessionStorage.getItem('lokips_post_source_url') || '';
              const savedScroll = parseInt(sessionStorage.getItem('lokips_scroll_before_post') || '0');
              console.log('⬅️ Back from post view. source:', source, 'restoring to:', savedScroll);

              // Clean up session storage
              sessionStorage.removeItem('lokips_post_source');
              sessionStorage.removeItem('lokips_post_source_url');
              sessionStorage.removeItem('lokips_scroll_before_post');

              if (source === 'profile' && sourceUrl) {
                // Navigate back to the profile page
                setSelectedPost(null);
                navigate(sourceUrl);
                // Restore scroll position after navigation
                requestAnimationFrame(() => {
                  setTimeout(() => {
                    window.scrollTo(0, savedScroll);
                    const container = document.getElementById('main-scroll-container');
                    if (container) container.scrollTop = savedScroll;
                    console.log('✅ Scroll restored to:', savedScroll);
                  }, 80);
                });
              } else if (source === 'external') {
                // Came from Videos or other page — use browser back
                setSelectedPost(null);
                navigate(-1);
              } else {
                // Social feed — restore scroll
                console.log('🔙 Going back to feed (component)');
                setSelectedPost(null);
              }
            }}
            onLike={() => {
              console.log('❤️ Like post:', selectedPost.id);
              
              // Update the posts state to persist the like
              const isLiked = selectedPost.isLiked || false;
              const updatedPost = {
                ...selectedPost,
                isLiked: !isLiked,
                likes: isLiked ? selectedPost.likes - 1 : selectedPost.likes + 1
              };
              
              updatePost(selectedPost.id, {
                isLiked: !isLiked,
                likes: isLiked ? selectedPost.likes - 1 : selectedPost.likes + 1
              });
              
              // ✅ Update selectedPost state to trigger re-render
              setSelectedPost(updatedPost);
            }}
            onRepost={() => {
              console.log('🔁 Repost:', selectedPost.id);
              
              // Update the posts state to persist the repost
              const isReposted = selectedPost.isReposted || false;
              const updatedPost = {
                ...selectedPost,
                isReposted: !isReposted,
                reposts: isReposted ? (selectedPost.reposts || 0) - 1 : (selectedPost.reposts || 0) + 1
              };
              
              updatePost(selectedPost.id, {
                isReposted: !isReposted,
                reposts: isReposted ? (selectedPost.reposts || 0) - 1 : (selectedPost.reposts || 0) + 1
              });
              
              // ✅ Update selectedPost state to trigger re-render
              setSelectedPost(updatedPost);
            }}
            onShare={() => {
              console.log('📤 Share:', selectedPost.id);
              // Add visual feedback
              const shareBtn = document.querySelector('[data-action="share"]');
              if (shareBtn) {
                shareBtn.classList.add('text-blue-500');
                setTimeout(() => shareBtn.classList.remove('text-blue-500'), 2000);
              }
            }}
            onComment={(content: string) => {
              console.log('💬 Comment:', content);
              // Clear the comment input after posting
              const commentInput = document.querySelector('textarea[placeholder="Post your reply"]') as HTMLTextAreaElement;
              if (commentInput) {
                commentInput.value = '';
              }
            }}
          />
        </div>
      )}

      {/* Header with Tabs - MOVED OUTSIDE RefreshableContent to prevent overlap */}
      {/* On mobile: NOT sticky — scrolls with page (sits just below fixed header via paddingTop on main).
         On desktop (lg): sticky top-0 so tabs stay visible when sidebar scrolls. */}
      <div className="lg:sticky lg:top-0 z-40 bg-background border-b border-border">
        <div className="relative flex items-center p-3">
          {/* Centred pill tabs */}
          <div className="flex items-center justify-center gap-2 flex-1">
            <button
              onClick={() => setActiveTab('social')}
              className={`px-6 py-2 rounded-full font-medium transition-all ${
                activeTab === 'social'
                  ? 'bg-primary shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'social' ? { color: '#FFFFFF' } : {}}
            >
              Social
            </button>
            <button
              onClick={() => {
                setActiveTab('marketplace');
                navigate(ROUTE_PATHS.AI_NETWORK);
              }}
              className={`px-6 py-2 rounded-full font-medium transition-all ${
                activeTab === 'marketplace'
                  ? 'bg-primary shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'marketplace' ? { color: '#FFFFFF' } : {}}
            >
              Web Network
            </button>
          </div>
          {/* Search icon pinned to right edge */}
          <button
            onClick={() => navigate('/search')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full hover:bg-muted/50 transition-colors"
          >
            <Search className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>

      {/* X.com Style Pull-to-Refresh - Wraps Feed Content Only */}
      <RefreshableContent onRefresh={handleRefresh}>
        <div className={`min-h-screen bg-background pt-0 ${
          selectedPost ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
        }`}>

      {/* Inline Post Creator - X.com Style - HIDDEN ON MOBILE */}
      <div className="hidden lg:block">
        <InlinePostCreator 
          onSubmit={handlePostSubmit}
          onCancel={() => setIsPostExpanded(false)}
          isExpanded={isPostExpanded}
          onExpand={() => setIsPostExpanded(true)}
        />
      </div>

      {/* Posts Feed - Add top margin on mobile to prevent underlap */}
      {/* Initial-load skeleton — shown only while the very first feed page is in flight. */}
      {feedIsLoading && sortedPosts.length === 0 && !feedError && (
        <div className="px-4 py-4">
          <FeedSkeleton count={4} />
        </div>
      )}
      {/* Error state — shown when the feed call failed and we have nothing cached. */}
      {feedError && sortedPosts.length === 0 && !feedIsLoading && (
        <div className="px-4 py-4">
          <FeedErrorState
            message={feedError.message || 'Failed to load feed.'}
            onRetry={() => { void refreshFeedFromApi(); }}
            isRetrying={feedIsRefreshing}
          />
        </div>
      )}
      {/* Empty state — shown when the API returned an empty list. */}
      {!feedIsLoading && !feedError && sortedPosts.length === 0 && (
        <div className="px-4 py-4">
          <FeedEmpty />
        </div>
      )}
      <motion.div
          className="lg:mt-0"
          key={`posts-container-${posts.length}-${postsVersion}`}
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
<AnimatePresence mode="popLayout">
            {sortedPosts.map((post) => (
                <motion.div
                  key={post.id}
                  variants={staggerItem}
                  layout
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={springPresets.gentle}
                  className="border-b border-border post-card"
                >
                  <PostCard
                    post={post}
                    onPostClick={() => {
                      const scrollContainer = document.getElementById('main-scroll-container');
                      const currentScroll = scrollContainer ? scrollContainer.scrollTop : (window.scrollY || 0);
                      sessionStorage.setItem('socialFeedScrollFromPost', currentScroll.toString());
                      sessionStorage.setItem('lokips_post_source', 'feed');
                      if (scrollContainer) scrollContainer.scrollTop = 0;
                      setSelectedPost(post);
                    }}
                  />
                </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>

        {/* ═══ Pagination: sentinel + bottom states ════════════════════════ */}
        {sortedPosts.length > 0 && (
          <>
            {feedIsLoadingMore && <FeedLoadingMore />}
            {!feedIsLoadingMore && feedError && (
              <div className="px-4 py-4">
                <FeedErrorState
                  message={`Could not load more: ${feedError.message}`}
                  onRetry={() => { void loadMoreFeed(); }}
                  isRetrying={feedIsLoadingMore}
                />
              </div>
            )}
            {feedHasMore && !feedError && (
              <div ref={loadMoreSentinelRef} aria-hidden style={{ height: 1 }} />
            )}
            {!feedHasMore && !feedIsLoadingMore && (
              <div className="text-center text-sm text-muted-foreground py-6">You're all caught up.</div>
            )}
          </>
        )}

        {/* ═══ Feed refresh spinner ═══════════════════════════════════════ */}
        {isFeedRefreshing && (
          <div style={{ padding: '16px', textAlign: 'center', borderBottom: '1px solid var(--border)' }}>
            <div style={{
              width: 24, height: 24,
              border: '3px solid var(--muted, #EFF3F4)',
              borderTopColor: '#1D9BF0',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
              margin: '0 auto',
            }} />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}

        {/* ═══ You're all caught up ═══════════════════════════════════════ */}
        <div
          className="caught-up-section"
          style={{
            padding: '40px 20px',
            textAlign: 'center',
            borderTop: '1px solid var(--border)',
          }}
        >
          <div style={{
            width: 48, height: 48, borderRadius: '50%',
            background: 'var(--muted, #F7F9FA)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 22, margin: '0 auto 12px',
          }}>✓</div>
          <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--foreground)', margin: '0 0 6px' }}>
            You're all caught up
          </h3>
          <p style={{ fontSize: 14, color: 'var(--muted-foreground)', margin: '0 0 16px' }}>
            You have seen all new posts. Refresh for more content.
          </p>
          <button
            onClick={() => triggerFeedRefresh(true)}
            disabled={isFeedRefreshing}
            style={{
              padding: '10px 24px',
              borderRadius: 9999,
              fontSize: 14,
              fontWeight: 700,
              background: isFeedRefreshing ? '#93C5FD' : '#1D9BF0',
              color: '#FFFFFF',
              border: 'none',
              cursor: isFeedRefreshing ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {isFeedRefreshing && (
              <span style={{
                display: 'inline-block',
                width: 14, height: 14,
                border: '2px solid rgba(255,255,255,0.4)',
                borderTopColor: '#fff',
                borderRadius: '50%',
                animation: 'spin 0.8s linear infinite',
              }} />
            )}
            {isFeedRefreshing ? 'Refreshing…' : 'Refresh Feed'}
          </button>
        </div>
        </div>
      </RefreshableContent>
    </div>
  );
}