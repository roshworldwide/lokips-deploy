import { Impression } from '@/lib/analytics/Impression';
import { track } from '@/lib/analytics/analytics';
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
import { FeedSkeleton, FeedErrorState, FeedLoadingMore, FeedEmpty, OfflineBanner } from '@/components/feed/FeedStates';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { springPresets, staggerContainer, staggerItem } from '@/lib/motion';
import { resetScrollPosition } from '@/lib/scrollUtils';
import { consumeFeedReturn, restoreFeedPosition } from '@/lib/feedReturn';
import { friendlyErrorMessage, isOfflineError } from '@/lib/apiClient';
import { fetchPost } from '@/lib/api/posts';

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
    isOffline: feedIsOffline,
    hasMore: feedHasMore,
    loadMore: loadMoreFeed,
    refreshPosts: refreshFeedFromApi,
    newPostsCount,
    applyNewPosts,
    checkForNewPosts,
  } = usePostDistribution();
  
  useEffect(() => {
    track('feed_viewed', { source: 'interests' });
  }, []);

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
  const [postSuccessMessage, setPostSuccessMessage] = useState('Your post was sent');
  const [searchParams, setSearchParams] = useSearchParams();
  const [isFeedRefreshing, setIsFeedRefreshing] = useState(false);

  const { refreshSocialFeed, isSocialRefreshing, postsVersion } = useRefresh();

  const [activeTab, setActiveTab] = useState<'social' | 'marketplace'>('social');
  const [isPostExpanded, setIsPostExpanded] = useState(true);
  const [forceRender, setForceRender] = useState(0);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  
  const posts = useMemo(
    () => allPosts.filter((p) => p.isThreadHead !== false && !p.clubId),
    [allPosts],
  );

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
  
  const openingPostRef = useRef<string | null>(null);
  useEffect(() => {
    const postId = searchParams.get('post');
    const scrollTo = searchParams.get('scrollTo');

    if (postId) {
      const post = allPosts.find(p => p.id === postId);
      if (post) {
        console.log('🔗 Opening post from URL:', postId, scrollTo ? '(scroll to: ' + scrollTo + ')' : '');
        if (!sessionStorage.getItem('lokips_post_source')) {
          sessionStorage.setItem('lokips_post_source', 'external');
        }
        setSelectedPost(post);
        setSearchParams({});
        if (scrollTo === 'comments') {
          setTimeout(() => {
            const commentSection = document.getElementById('post-detail-comments');
            if (commentSection) {
              commentSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }, 400);
        }
      } else if (openingPostRef.current !== postId) {
        openingPostRef.current = postId;
        void fetchPost(postId)
          .then((p) => {
            if (!sessionStorage.getItem('lokips_post_source')) {
              sessionStorage.setItem('lokips_post_source', 'external');
            }
            setSelectedPost(p);
            setSearchParams({});
          })
          .catch(() => {
            console.warn('⚠️ Post not found:', postId);
            setSearchParams({});
          })
          .finally(() => { openingPostRef.current = null; });
      }
    }
  }, [searchParams, allPosts, setSearchParams]);
  
  useEffect(() => {
    if (selectedPost) {
    } else {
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

  
  useEffect(() => {
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
      console.log('🚫 Disabled browser scroll restoration');
    }
  }, []);
  
  useEffect(() => {
    return () => {
      sessionStorage.removeItem('socialFeedScrollFromPost');
      console.log('🗑️ Cleared scroll position on page navigation');
    };
  }, []);
  

  useEffect(() => {
    function handlePostDeleted(e: Event) {
      const customEvent = e as CustomEvent;
      const { postId } = customEvent.detail;
      console.log('📥 Post deleted:', postId, '- forcing re-render');
      setForceRender(prev => prev + 1);
    }
    window.addEventListener('lokips-post-deleted', handlePostDeleted);
    return () => window.removeEventListener('lokips-post-deleted', handlePostDeleted);
  }, []);
  
  useEffect(() => {
    function handleUserReady() {
      console.log('🔄 User ready event received — reloading feed');
      setForceRender(prev => prev + 1);
    }
    
    window.addEventListener('lokips-user-ready', handleUserReady);
    return () => window.removeEventListener('lokips-user-ready', handleUserReady);
  }, []);
  
  
  
  
  
  
  const sortedPosts = useMemo(() => {
    console.log('🔄 Sorting posts, total count:', posts.length);
    
    const threadPosts = posts.filter(p => p.threadId);
    if (threadPosts.length > 0) {
      console.log('🧵 Thread posts found:', threadPosts.map(p => ({
        id: p.id,
        threadId: p.threadId,
        isThreadHead: p.isThreadHead,
        content: p.content.substring(0, 20)
      })));
    }
    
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
      const currentUserId = user?.id || '';
      
      const aIsUserNew = a.userId === currentUserId && (a as any).isNew;
      const bIsUserNew = b.userId === currentUserId && (b as any).isNew;
      
      if (aIsUserNew && !bIsUserNew) return -1;
      if (!aIsUserNew && bIsUserNew) return 1;
      
      const aIsRefresh = a.id.startsWith('refresh-');
      const bIsRefresh = b.id.startsWith('refresh-');
      
      if (aIsRefresh && !bIsRefresh) return -1;
      if (!aIsRefresh && bIsRefresh) return 1;
      
      const timeA = new Date(a.timestamp).getTime();
      const timeB = new Date(b.timestamp).getTime();
      
      if (timeA !== timeB) return timeB - timeA;
      
      const engagementA = a.likes + (a.reposts || 0) + a.shares;
      const engagementB = b.likes + (b.reposts || 0) + b.shares;
      return engagementB - engagementA;
    });
    console.log('✅ Sorted posts, first 3 IDs:', sorted.slice(0, 3).map(p => p.id));
    return sorted;
  }, [posts, user?.id]);

  const feedReturnRef = useRef(consumeFeedReturn());
  useEffect(() => {
    const pending = feedReturnRef.current;
    if (!pending || selectedPost) return;
    if (sortedPosts.length === 0) return;
    feedReturnRef.current = null;
    requestAnimationFrame(() => {
      setTimeout(() => restoreFeedPosition(pending), 60);
    });
  }, [sortedPosts.length, selectedPost]);

  const selectedPostLive = useMemo(
    () => (selectedPost ? allPosts.find((p) => p.id === selectedPost.id) ?? selectedPost : null),
    [selectedPost, allPosts],
  );

  const handleRefresh = async () => {
    await refreshSocialFeed();
  };
  
  const handleManualRefresh = async () => {
    resetScrollPosition();
    await refreshSocialFeed();
  };

  const triggerFeedRefresh = useCallback(async (scrollToTop = false) => {
    track('feed_refreshed', { source: 'interests' });
    setIsFeedRefreshing(true);
    try {
      await refreshFeedFromApi();
    } finally {
      setIsFeedRefreshing(false);
      if (scrollToTop) {
        const container = document.getElementById('main-scroll-container');
        if (container) container.scrollTop = 0;
        else window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [refreshFeedFromApi]);

  useEffect(() => {
    triggerFeedRefresh(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        void checkForNewPosts();
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [checkForNewPosts]);

  const handleShowNewPosts = useCallback(() => {
    applyNewPosts();
    requestAnimationFrame(() => {
      const container = document.getElementById('main-scroll-container');
      if (container) container.scrollTo({ top: 0, behavior: 'smooth' });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [applyNewPosts]);

  useEffect(() => {
    function handleRefreshFeedEvent() {
      triggerFeedRefresh(true);
    }
    window.addEventListener('refresh-feed', handleRefreshFeedEvent);
    return () => window.removeEventListener('refresh-feed', handleRefreshFeedEvent);
  }, [triggerFeedRefresh]);


  const handlePostSubmit = (data: any) => {
    const timestamp = new Date().toISOString();
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    const userId = user?.id || currentUser?.id || '';
    const baseId = Date.now();
    const scheduledAt: number | null = typeof data.scheduledAt === 'number' ? data.scheduledAt : null;
    
    console.log('🎯 handlePostSubmit called with data:', {
      hasThreadPosts: !!data.threadPosts,
      threadPostsLength: data.threadPosts?.length || 0,
      mainContent: data.content.substring(0, 30)
    });
    
    if (data.threadPosts && data.threadPosts.length > 0) {
      const threadId = `thread-${baseId}`;
      
      console.log(`🧵 Creating thread with ID: ${threadId}, total posts: ${data.threadPosts.length + 1}`);
      
      const hasVideosMain = data.videos && data.videos.length > 0;
      const hasImagesMain = data.images && data.images.length > 0;
      const mediaTypeMain = hasVideosMain ? 'video' : (hasImagesMain ? 'image' : undefined);
      const combinedMediaMain = hasVideosMain ? data.videos : (hasImagesMain ? data.images : null);
      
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
        impressions: 0,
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
        parentId: null,
        ...(scheduledAt !== null ? { scheduledAt } : {})
      };
      
      console.log('📝 Adding thread head post:', mainPost.id, 'isThreadHead:', mainPost.isThreadHead, 'content:', mainPost.content.substring(0, 20));
      addPost(mainPost);
      
      data.threadPosts.forEach((threadPost: any, index: number) => {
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
        impressions: 0,
          timestamp: new Date(Date.now() + index + 1).toISOString(),
          isLiked: false,
          isReposted: false,
          likedBy: [],
          repostedBy: [],
          hashtags: threadPost.content.match(/#\w+/g) || [],
          images: threadPost.images || [],
          videos: threadPost.videos || [],
          media: combinedMediaCont,
          mediaType: mediaTypeCont,
          threadId: threadId,
          threadPosition: index + 2,
          isThreadHead: false,
          parentId: mainPost.id,
          ...(scheduledAt !== null ? { scheduledAt } : {})
        };
        
        console.log(`📝 Adding thread continuation post ${index + 2}:`, continuationPost.id, 'isThreadHead:', continuationPost.isThreadHead, 'content:', continuationPost.content.substring(0, 20));
        addPost(continuationPost);
      });
      
      console.log(`✅ Thread created with ${data.threadPosts.length + 1} posts (threadId: ${threadId})`);
    } else {
      const hasVideos = data.videos && data.videos.length > 0;
      const hasImages = data.images && data.images.length > 0;
      const mediaType = hasVideos ? 'video' : (hasImages ? 'image' : undefined);
      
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
        impressions: 0,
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
        ...(data.codeSnippets && data.codeSnippets.length > 0 ? { codeSnippets: data.codeSnippets } : {}),
        ...(scheduledAt !== null ? { scheduledAt } : {})
      };
      
      console.log('📝 Adding single post:', newPost.id, 'content:', newPost.content.substring(0, 20));
      addPost(newPost);
      
      console.log('✅ New post created and added to feed:', newPost.id);
    }
    
    setPostSuccessMessage(
      scheduledAt !== null
        ? `Will post at ${data.scheduledAtLabel ?? new Date(scheduledAt).toLocaleString()}`
        : 'Your post was sent',
    );
    setShowPostSuccess(true);

    window.dispatchEvent(new Event('lokips-post-created'));

    setForceRender(prev => prev + 1);
  };

  return (
    <div className="relative">
      <PostSuccessNotification 
        show={showPostSuccess}
        onClose={() => setShowPostSuccess(false)}
        message={postSuccessMessage}
      />
      

      <SEO
        title="Social Feed"
        description="Connect with the AI community. Share insights, discover trends, and engage with fellow AI enthusiasts, researchers, and developers in our social network."
        keywords="AI community, social network, AI discussions, machine learning community, AI trends, tech social media"
        canonical={`${window.location.origin}/`}
      />
      
      {selectedPost && (
        <div className="absolute inset-0 z-50 bg-background flex flex-col" style={{ height: '100dvh' }}>
          <InlinePostDetail
            post={selectedPostLive ?? selectedPost}
            onBack={() => {
              const source = sessionStorage.getItem('lokips_post_source') || 'feed';
              const sourceUrl = sessionStorage.getItem('lokips_post_source_url') || '';
              const savedScroll = parseInt(sessionStorage.getItem('lokips_scroll_before_post') || '0');
              console.log('⬅️ Back from post view. source:', source, 'restoring to:', savedScroll);

              sessionStorage.removeItem('lokips_post_source');
              sessionStorage.removeItem('lokips_post_source_url');
              sessionStorage.removeItem('lokips_scroll_before_post');

              if (source === 'profile' && sourceUrl) {
                setSelectedPost(null);
                navigate(sourceUrl);
                requestAnimationFrame(() => {
                  setTimeout(() => {
                    window.scrollTo(0, savedScroll);
                    const container = document.getElementById('main-scroll-container');
                    if (container) container.scrollTop = savedScroll;
                    console.log('✅ Scroll restored to:', savedScroll);
                  }, 80);
                });
              } else if (source === 'external') {
                setSelectedPost(null);
                navigate(-1);
              } else {
                console.log('🔙 Going back to feed (component)');
                setSelectedPost(null);
              }
            }}
            onLike={() => {
              console.log('❤️ Like post:', selectedPost.id);
              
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
              
              setSelectedPost(updatedPost);
            }}
            onRepost={() => {
              console.log('🔁 Repost:', selectedPost.id);
              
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
              
              setSelectedPost(updatedPost);
            }}
            onShare={() => {
              console.log('📤 Share:', selectedPost.id);
              const shareBtn = document.querySelector('[data-action="share"]');
              if (shareBtn) {
                shareBtn.classList.add('text-blue-500');
                setTimeout(() => shareBtn.classList.remove('text-blue-500'), 2000);
              }
            }}
            onComment={(content: string) => {
              console.log('💬 Comment:', content);
              const commentInput = document.querySelector('textarea[placeholder="Post your reply"]') as HTMLTextAreaElement;
              if (commentInput) {
                commentInput.value = '';
              }
            }}
          />
        </div>
      )}

      <div className="lg:sticky lg:top-0 z-40 bg-background border-b border-border">
        <div className="relative flex items-center p-3">
          <div className="flex items-center justify-center gap-2 flex-1">
            <button
              onClick={() => setActiveTab('social')}
              className={`px-6 py-2 rounded-full font-medium ${
                activeTab === 'social'
                  ? 'shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'social' ? { backgroundColor: '#296cd8', color: '#FFFFFF', transform: 'translateZ(0)', WebkitTransform: 'translateZ(0)' } : {}}
            >
              Social
            </button>
            <button
              onClick={() => {
                setActiveTab('marketplace');
                navigate(ROUTE_PATHS.AI_NETWORK);
              }}
              className={`px-6 py-2 rounded-full font-medium ${
                activeTab === 'marketplace'
                  ? 'shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'marketplace' ? { backgroundColor: '#296cd8', color: '#FFFFFF', transform: 'translateZ(0)', WebkitTransform: 'translateZ(0)' } : {}}
            >
              Web Network
            </button>
          </div>
          <button
            onClick={() => navigate('/search')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full hover:bg-muted/50 transition-colors"
          >
            <Search className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {newPostsCount > 0 && !selectedPost && (
          <motion.button
            key="new-posts-pill"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            onClick={handleShowNewPosts}
            className="absolute left-1/2 -translate-x-1/2 z-50 rounded-full px-4 py-2 text-sm font-semibold shadow-lg"
            style={{ top: 64, background: '#1D9BF0', color: '#FFFFFF' }}
          >
            {newPostsCount === 1 ? '1 new post' : `${newPostsCount} new posts`}
          </motion.button>
        )}
      </AnimatePresence>

      <RefreshableContent onRefresh={handleRefresh}>
        <div className={`min-h-screen bg-background pt-0 ${
          selectedPost ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
        }`}>

      {feedIsOffline && sortedPosts.length > 0 && (
        <OfflineBanner
          onRetry={() => { void refreshFeedFromApi(); }}
          isRetrying={feedIsRefreshing}
        />
      )}

      <div className="hidden lg:block">
        <InlinePostCreator 
          onSubmit={handlePostSubmit}
          onCancel={() => setIsPostExpanded(false)}
          isExpanded={isPostExpanded}
          onExpand={() => setIsPostExpanded(true)}
        />
      </div>

      {feedIsLoading && sortedPosts.length === 0 && !feedError && (
        <div className="px-4 py-4">
          <FeedSkeleton count={4} />
        </div>
      )}
      {feedError && sortedPosts.length === 0 && !feedIsLoading && (
        <div className="px-4 py-4">
          <FeedErrorState
            message={friendlyErrorMessage(feedError, 'Failed to load feed.')}
            isOffline={feedIsOffline}
            onRetry={() => { void refreshFeedFromApi(); }}
            isRetrying={feedIsRefreshing}
          />
        </div>
      )}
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
                  <Impression
                    event="post_viewed"
                    id={post.id}
                    properties={{ post_id: post.id, author_id: post.userId ?? '' }}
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
                  </Impression>
                </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>

        {sortedPosts.length > 0 && (
          <>
            {feedIsLoadingMore && <FeedLoadingMore />}
            {!feedIsLoadingMore && feedError && (
              <div className="px-4 py-4">
                <FeedErrorState
                  message={friendlyErrorMessage(feedError, 'Could not load more posts.')}
                  isOffline={feedIsOffline}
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