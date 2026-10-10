import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useRefresh } from '@/contexts/RefreshContext';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { PostSuccessNotification } from '@/components/PostSuccessNotification';

import { TrendingTopics } from '@/components/TrendingTopics';
import { useAuth } from '@/hooks/useAuth';
import { useAuthGate } from '@/contexts/AuthGateContext';
import { useLanguage } from '@/contexts/LanguageContext';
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
import { useToast } from '@/hooks/use-toast';
import { REFRESH_INDICATOR_MIN_MS, useFeedFreshness } from '@/hooks/useFeedFreshness';
import { FeedRefreshChip, NewPostsPill } from '@/components/feed/NewPostsPill';
import { dedupeFeedPosts } from '@/lib/feedOrder';

/**
 * Lokips Social Feed - X.com Style
 * The main social hub with For You and Following tabs
 */
export default function Social() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { requireAuth } = useAuthGate();
  const { t } = useLanguage();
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
    newPosts,
    checkNewPosts,
    showNewPosts,
  } = usePostDistribution();
  const { toast } = useToast();
  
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
  const [postSuccessMessage, setPostSuccessMessage] = useState('Your post was sent');
  const [searchParams, setSearchParams] = useSearchParams();
  const [isFeedRefreshing, setIsFeedRefreshing] = useState(false);

  const { refreshSocialFeed, isSocialRefreshing, postsVersion } = useRefresh();

  const [activeTab, setActiveTab] = useState<'social' | 'marketplace'>('social');
  const [isPostExpanded, setIsPostExpanded] = useState(true);
  const [forceRender, setForceRender] = useState(0);
  // Sentinel for infinite-scroll: when this div enters the viewport, load more posts.
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);

  // The tab header's height: on desktop it is sticky, and the "N new posts"
  // pill floats just under it.
  const feedHeaderRef = useRef<HTMLDivElement | null>(null);
  const [feedHeaderHeight, setFeedHeaderHeight] = useState(64);
  useEffect(() => {
    const el = feedHeaderRef.current;
    if (!el) return;
    const measure = () => setFeedHeaderHeight(el.offsetHeight || 64);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  
  // Posts come straight from PostDistributionContext (which fetches from the API).
  // Filter to thread heads outside any club; the context already handles auth/loading state.
  const posts = useMemo(
    () => allPosts.filter((p) => p.isThreadHead !== false && !p.clubId),
    [allPosts],
  );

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
  
  // ✅ Handle URL query parameter for direct post view (from Videos page)
  useEffect(() => {
    const postId = searchParams.get('post');
    const scrollTo = searchParams.get('scrollTo');
    const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    const isOnboarding = currentUser && (!currentUser.interests || currentUser.interests.length === 0);

    // A deep link opens the post detail without ever passing through
    // `onPostClick`, so it needs the same gate — otherwise `?post=<id>` is a
    // way around it. Clearing the param stops the prompt re-firing as the feed
    // re-renders.
    if (postId && !user) {
      requireAuth('open posts and reply');
      setSearchParams({});
      return;
    }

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
  }, [searchParams, allPosts, setSearchParams, user, requireAuth]);
  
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
  
  
  
  
  
  
  // The server's batch in the order it was sent (followed → trending → everyone
  // else; new posts first after the pill) — deduplicated, never re-sorted. A
  // newest-first sort here used to undo the server's ordering. The viewer's own
  // new post stays on top because `addPost` prepends it.
  const sortedPosts = useMemo(() => dedupeFeedPosts(posts), [posts]);

  // ── Return from the Videos page ────────────────────────────────────────────
  // Clicking a video in the feed navigates to /videos?post=<id> after stashing
  // the scroll offset + post id. On the way back we re-anchor on that exact
  // post. We wait for the posts to actually be in the DOM before restoring,
  // otherwise the container is still short and the scroll clamps to the bottom.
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

  // `selectedPost` is a snapshot taken at click time. Re-read it from the live
  // feed so counters that moved while the detail view is open (replies, likes)
  // render current numbers instead of the frozen ones.
  const selectedPostLive = useMemo(
    () => (selectedPost ? allPosts.find((p) => p.id === selectedPost.id) ?? selectedPost : null),
    [selectedPost, allPosts],
  );

  const triggerFeedRefresh = useCallback(async (scrollToTop = false) => {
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

  // Pull-to-refresh fetches the next batch. (It used to call RefreshContext's
  // demo refresh, which never reached the API.) The feed is one batch of ≤20;
  // refreshing is the only way to get new posts, so there is no auto-refresh
  // on mount or tab focus — the batch the reader is on stays put until they
  // ask for the next one. PostDistributionContext loads the first batch.
  const handleRefresh = async () => {
    await triggerFeedRefresh(false);
  };

  // ── Visible refresh: the "N new posts" pill's tap and "app reopen" ─────────
  // The old feed stays on screen under a "Refreshing…" chip at the top for at
  // least REFRESH_INDICATOR_MIN_MS; then the new batch replaces it and the feed
  // goes back to the top. (Pull-to-refresh and "Refresh Feed" keep their own
  // indicators.) The pill's batch is `GET /feed?since=<servedAt>`: the posts
  // it announced first. A reopen gets a plain new batch, like the apps.
  const [isTopRefreshing, setIsTopRefreshing] = useState(false);
  const topRefreshBusy = useRef(false);
  const scrollTopOnNextBatch = useRef(false);

  const runVisibleRefresh = useCallback(async (kind: 'pill' | 'reopen') => {
    if (topRefreshBusy.current) return;
    topRefreshBusy.current = true;
    setIsTopRefreshing(true);
    try {
      const ok =
        kind === 'pill'
          ? await showNewPosts({ minDurationMs: REFRESH_INDICATOR_MIN_MS })
          : await refreshFeedFromApi({ minDurationMs: REFRESH_INDICATOR_MIN_MS });
      if (ok) scrollTopOnNextBatch.current = true;
      else if (kind === 'pill') {
        // The count is still there, so the pill comes back for another try.
        toast({ title: "Couldn't load new posts", description: 'Check your connection and try again.' });
      }
    } finally {
      topRefreshBusy.current = false;
      setIsTopRefreshing(false);
    }
  }, [showNewPosts, refreshFeedFromApi, toast]);

  // The new batch is committed: read it from the top.
  useEffect(() => {
    if (!scrollTopOnNextBatch.current) return;
    scrollTopOnNextBatch.current = false;
    const container = document.getElementById('main-scroll-container');
    if (container) container.scrollTop = 0;
    else window.scrollTo(0, 0);
  }, [allPosts]);

  // "N new posts": ask `GET /feed/new` when the feed comes into view and every
  // 2 minutes while it stays there; a tab that comes back from the background
  // ("app reopen") gets the visible refresh instead. A post open over the feed
  // counts as the feed being out of view.
  useFeedFreshness({
    active: !!user && !selectedPost,
    check: () => { void checkNewPosts(); },
    onReopen: () => { void runVisibleRefresh('reopen'); },
  });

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
    // Scheduled posts (#14): epoch millis UTC, threaded through to POST /posts.
    const scheduledAt: number | null = typeof data.scheduledAt === 'number' ? data.scheduledAt : null;
    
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
        parentId: null,
        ...(scheduledAt !== null ? { scheduledAt } : {})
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
          parentId: mainPost.id,
          ...(scheduledAt !== null ? { scheduledAt } : {})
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
        ...(data.codeSnippets && data.codeSnippets.length > 0 ? { codeSnippets: data.codeSnippets } : {}),
        ...(scheduledAt !== null ? { scheduledAt } : {})
      };
      
      console.log('📝 Adding single post:', newPost.id, 'content:', newPost.content.substring(0, 20));
      addPost(newPost);
      
      console.log('✅ New post created and added to feed:', newPost.id);
    }
    
    // Show success notification — for scheduled posts the post is NOT in the
    // feed yet (addPost skips inserting it), so confirm when it will go live.
    setPostSuccessMessage(
      scheduledAt !== null
        ? `Will post at ${data.scheduledAtLabel ?? new Date(scheduledAt).toLocaleString()}`
        : 'Your post was sent',
    );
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
        message={postSuccessMessage}
      />
      

      {/* lokips.com/ is this public feed — Google renders it — so it carries the
          homepage title/description (same copy as index.html). */}
      <SEO
        title="Creator Social Network, Opinions & AI Tools"
        description="Lokips is the social network for creators: post and follow, share anonymous opinions on trending topics, watch clips and discover AI tools. Free on web, Android and iOS."
        keywords="lokips, social network, creators, opinions, clips, ai tools, india"
        canonical="https://lokips.com/"
      />
      
      {/* Post Detail View - Center Column Only (Instant Like X.com) */}
      {selectedPost && (
        // ✅ FIX: outer div has NO overflow-y-auto; InlinePostDetail manages its own scroll so sticky works
        // z-50: the feed header below is lg:sticky z-40 and later in DOM order,
        // so at z-40 it painted over this overlay's back button on desktop.
        <div className="absolute inset-0 z-50 bg-background flex flex-col" style={{ height: '100dvh' }}>
          <InlinePostDetail
            post={selectedPostLive ?? selectedPost}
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

      {/* Header with Tabs. On mobile it scrolls with the feed (NOT sticky) so
         it never overlaps the first post; on desktop it's sticky so the tabs
         stay visible while the sidebar column scrolls. */}
      <div ref={feedHeaderRef} className="lg:sticky lg:top-0 z-40 bg-background border-b border-border">
        <div className="relative flex items-center p-3">
          {/* Centred pill tabs */}
          <div className="flex items-center justify-center gap-2 flex-1">
            {/* Active pill uses an explicit sRGB background (the resolved
                --primary) instead of the `bg-primary` oklch utility + a CSS
                transition. iOS WKWebView failed to repaint the transitioned
                oklch background on tab switch, leaving white text on a white
                pill (the tab looked like it vanished). An inline solid color
                paints reliably everywhere. */}
            <button
              onClick={() => setActiveTab('social')}
              className={`px-6 py-2 rounded-full font-medium ${
                activeTab === 'social'
                  ? 'shadow-sm'
                  : 'text-muted-foreground hover:bg-muted/50'
              }`}
              style={activeTab === 'social' ? { backgroundColor: '#296cd8', color: '#FFFFFF', transform: 'translateZ(0)', WebkitTransform: 'translateZ(0)' } : {}}
            >
              {t('nav.social', 'Social')}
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
          {/* Search icon pinned to right edge */}
          <button
            onClick={() => navigate('/search')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full hover:bg-muted/50 transition-colors"
          >
            <Search className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>
      </div>

      {/* The "N new posts" pill, or the visible refresh's chip in its place.
          A zero-height sticky layer, so it floats over the top of the feed
          while it scrolls and nothing reflows. On phones `top-0` is just under
          the top bar (sticky offsets start inside the scroll container's 52px
          padding); on desktop it sits under the sticky tab row. Mind the class
          names here, CSS variable included: legacy ≤768px rules match class
          substrings — "header" pinned this layer `fixed` at the very top,
          "tabs" gave it `overflow-x: auto` (clipping the pill to nothing),
          "feed" forces width and margins. */}
      {!selectedPost && (isTopRefreshing || newPosts.count > 0) && (
        <div
          className="lk-reset pointer-events-none sticky top-0 lg:top-[var(--lk-strip-h)] z-40 h-0"
          style={{ ['--lk-strip-h' as string]: `${feedHeaderHeight}px` }}
        >
          <div className="flex justify-center pt-3" data-testid="feed-float">
            {isTopRefreshing ? (
              <FeedRefreshChip />
            ) : (
              <NewPostsPill summary={newPosts} onClick={() => { void runVisibleRefresh('pill'); }} />
            )}
          </div>
        </div>
      )}

      {/* X.com Style Pull-to-Refresh - Wraps Feed Content Only */}
      <RefreshableContent onRefresh={handleRefresh}>
        <div className={`min-h-screen bg-background pt-0 ${
          selectedPost ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
        }`}>

      {/* Offline banner — only when we still have cached posts to show. The
          full offline card below takes over when there's nothing at all. */}
      {feedIsOffline && sortedPosts.length > 0 && (
        <OfflineBanner
          onRetry={() => { void refreshFeedFromApi(); }}
          isRetrying={feedIsRefreshing}
        />
      )}

      {/* Inline Post Creator - X.com Style - HIDDEN ON MOBILE.
          Signed out, expanding the composer prompts for an account instead —
          cheaper than letting someone type a post they can't publish. */}
      <div className="hidden lg:block">
        <InlinePostCreator
          onSubmit={handlePostSubmit}
          onCancel={() => setIsPostExpanded(false)}
          isExpanded={isPostExpanded}
          onExpand={() => {
            if (!requireAuth('post')) return;
            setIsPostExpanded(true);
          }}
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
            message={friendlyErrorMessage(feedError, 'Failed to load feed.')}
            isOffline={feedIsOffline}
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
          // Keyed on the refresh counter only. Including posts.length remounted
          // every card on each infinite-scroll page, restarting every feed
          // video (black tile + play icon) each time more posts loaded.
          key={`posts-container-${postsVersion}`}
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
                      // Reading the feed is public; opening a post is not —
                      // the detail view carries replies and the full action bar.
                      if (!requireAuth('open posts and reply')) return;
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
            {/* The feed is one batch with no next page, so an error with
                posts still on screen is a refresh that failed — retry that
                (this used to retry `loadMore`, which had no page to load). */}
            {!feedIsLoadingMore && feedError && (
              <div className="px-4 py-4">
                <FeedErrorState
                  message={friendlyErrorMessage(feedError, 'Could not refresh the feed.')}
                  isOffline={feedIsOffline}
                  onRetry={() => { void triggerFeedRefresh(true); }}
                  isRetrying={isFeedRefreshing}
                />
              </div>
            )}
            {feedHasMore && !feedError && (
              <div ref={loadMoreSentinelRef} aria-hidden style={{ height: 1 }} />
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
            {t('feed.caught_up_title', "You're all caught up")}
          </h3>
          <p style={{ fontSize: 14, color: 'var(--muted-foreground)', margin: '0 0 16px' }}>
            {t('feed.caught_up_desc', 'You have seen all new posts. Refresh for more content.')}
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
            {isFeedRefreshing ? t('feed.refreshing', 'Refreshing…') : t('feed.refresh_feed', 'Refresh Feed')}
          </button>
        </div>
        </div>
      </RefreshableContent>
    </div>
  );
}