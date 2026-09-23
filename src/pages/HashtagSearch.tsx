import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { PostCard } from '@/components/Cards';
import { ToolCard } from '@/components/ToolCard';
import { UserRecommendationCard } from '@/components/UserRecommendationCard';
import { TrendingTopics } from '@/components/TrendingTopics';
import { SEO } from '@/components/SEO';
import { useAuth } from '@/hooks/useAuth';
import { Post, AITool, User } from '@/lib/index';
import { demoPosts, demoAITools, demoUsers } from '@/data/index';
import { cn } from '@/lib/utils';

type TabType = 'posts' | 'tools' | 'people';
type FilterType = 'top' | 'latest';

export default function HashtagSearch() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabType>('posts');
  const [filter, setFilter] = useState<FilterType>('top');
  const [searchQuery, setSearchQuery] = useState('');

  // Get search query from URL
  useEffect(() => {
    const query = searchParams.get('q') || '';
    setSearchQuery(query);
  }, [searchParams]);

  // Filter posts by hashtag
  const filteredPosts = useMemo(() => {
    if (!searchQuery) return [];
    
    const hashtag = searchQuery.toLowerCase().replace('#', '');
    
    return demoPosts.filter(post => {
      const content = post.content.toLowerCase();
      const hashtags = post.hashtags?.map(h => h.toLowerCase()) || [];
      
      return content.includes(`#${hashtag}`) || hashtags.includes(hashtag);
    });
  }, [searchQuery]);

  // Sort posts based on filter
  const sortedPosts = useMemo(() => {
    if (filter === 'top') {
      // Sort by engagement score
      return [...filteredPosts].sort((a, b) => {
        const scoreA = (a.likes || 0) * 1 + (a.reposts || 0) * 2 + (a.comments || 0) * 1.5 + (a.shares || 0) * 1;
        const scoreB = (b.likes || 0) * 1 + (b.reposts || 0) * 2 + (b.comments || 0) * 1.5 + (b.shares || 0) * 1;
        return scoreB - scoreA;
      });
    } else {
      // Sort by latest
      return [...filteredPosts].sort((a, b) => {
        const timeA = typeof a.timestamp === 'string' ? new Date(a.timestamp).getTime() : a.timestamp;
        const timeB = typeof b.timestamp === 'string' ? new Date(b.timestamp).getTime() : b.timestamp;
        return timeB - timeA;
      });
    }
  }, [filteredPosts, filter]);

  // Filter tools by hashtag
  const filteredTools = useMemo(() => {
    if (!searchQuery) return [];
    
    const hashtag = searchQuery.toLowerCase().replace('#', '');
    
    return demoAITools.filter(tool => {
      const name = tool.name.toLowerCase();
      const description = tool.description.toLowerCase();
      const tags = tool.tags?.map(t => t.toLowerCase()) || [];
      const category = tool.category.toLowerCase();
      
      return name.includes(hashtag) || 
             description.includes(hashtag) || 
             tags.includes(hashtag) ||
             category.includes(hashtag);
    });
  }, [searchQuery]);

  // Sort tools based on filter
  const sortedTools = useMemo(() => {
    if (filter === 'top') {
      // Sort by popularity score
      return [...filteredTools].sort((a, b) => {
        const scoreA = (a.likesCount || 0) * 2 + (a.commentsCount || 0) * 0.5 + (a.sharesCount || 0) * 3;
        const scoreB = (b.likesCount || 0) * 2 + (b.commentsCount || 0) * 0.5 + (b.sharesCount || 0) * 3;
        return scoreB - scoreA;
      });
    } else {
      // Sort by latest
      return [...filteredTools].sort((a, b) => {
        const timeA = new Date(a.publishedAt).getTime();
        const timeB = new Date(b.publishedAt).getTime();
        return timeB - timeA;
      });
    }
  }, [filteredTools, filter]);

  // Find relevant users
  const recommendedUsers = useMemo(() => {
    if (!searchQuery || !user) return [];
    
    const hashtag = searchQuery.toLowerCase().replace('#', '');
    const userScores = new Map<string, number>();

    // Calculate relevance scores for each user
    demoUsers.forEach(u => {
      if (u.id === user.id) return; // Exclude current user
      if (u.isFollowing) return; // Exclude users already following
      
      let score = 0;

      // Posts created with this hashtag
      const userPosts = demoPosts.filter(p => p.userId === u.id);
      const postsWithHashtag = userPosts.filter(p => {
        const content = p.content.toLowerCase();
        const hashtags = p.hashtags?.map(h => h.toLowerCase()) || [];
        return content.includes(`#${hashtag}`) || hashtags.includes(hashtag);
      });
      score += postsWithHashtag.length * 10;

      // Tools published with this hashtag
      const userTools = demoAITools.filter(t => t.sellerId === u.id);
      const toolsWithHashtag = userTools.filter(t => {
        const name = t.name.toLowerCase();
        const description = t.description.toLowerCase();
        const tags = t.tags?.map(tag => tag.toLowerCase()) || [];
        return name.includes(hashtag) || description.includes(hashtag) || tags.includes(hashtag);
      });
      score += toolsWithHashtag.length * 15;

      // Interactions with posts containing this hashtag
      // In real app, track actual likes/reposts/comments per user
      // For demo, simulate based on user activity level
      const postsWithKeyword = demoPosts.filter(p => {
        const content = p.content.toLowerCase();
        const hashtags = p.hashtags?.map(h => h.toLowerCase()) || [];
        return content.includes(`#${hashtag}`) || hashtags.includes(hashtag);
      });
      
      // Simulate interactions: users with more followers are more likely to interact
      const activityMultiplier = Math.min((u.followers || 0) / 10000, 1);
      const estimatedLikes = Math.floor(postsWithKeyword.length * activityMultiplier * 0.3);
      const estimatedReposts = Math.floor(postsWithKeyword.length * activityMultiplier * 0.1);
      const estimatedComments = Math.floor(postsWithKeyword.length * activityMultiplier * 0.15);
      
      score += estimatedLikes * 1;
      score += estimatedReposts * 2;
      score += estimatedComments * 3;
      
      // Tools starred with this keyword
      const toolsWithKeyword = demoAITools.filter(t => {
        const name = t.name.toLowerCase();
        const description = t.description.toLowerCase();
        const tags = t.tags?.map(tag => tag.toLowerCase()) || [];
        return name.includes(hashtag) || description.includes(hashtag) || tags.includes(hashtag);
      });
      const estimatedStars = Math.floor(toolsWithKeyword.length * activityMultiplier * 0.2);
      score += estimatedStars * 1;

      // Follower count boost
      score += (u.followers || 0) * 0.01;

      if (score > 0) {
        userScores.set(u.id, score);
      }
    });

    // Sort by score and return top users
    return Array.from(userScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([userId]) => demoUsers.find(u => u.id === userId)!)
      .filter(Boolean);
  }, [searchQuery, user]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setSearchParams({ q: searchQuery.trim() });
    }
  };

  const handleBack = () => {
    navigate(-1);
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO 
        title={`${searchQuery} - Search Results`}
        description={`Search results for ${searchQuery}`}
      />

      {/* Top Section - Search Bar with Back Arrow */}
      <div className="sticky top-0 z-30 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex items-center gap-4">
            {/* Back Arrow */}
            <button
              onClick={handleBack}
              className="p-2 hover:bg-muted rounded-full transition-colors"
              aria-label="Go back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            {/* Search Bar */}
            <form onSubmit={handleSearch} className="flex-1 max-w-2xl">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Lokips"
                  className="w-full pl-10 pr-4 py-2 bg-muted rounded-full border border-border focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                />
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex gap-6">
          {/* Left Content Area */}
          <div className="flex-1 max-w-3xl">
            {/* Three Main Tabs */}
            <div className="border-b border-border mb-6">
              <div className="flex">
                <button
                  onClick={() => setActiveTab('posts')}
                  className={cn(
                    "flex-1 py-4 text-center font-medium transition-colors relative",
                    activeTab === 'posts'
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Posts
                  {activeTab === 'posts' && (
                    <motion.div
                      layoutId="activeTab"
                      className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-1 bg-blue-600 rounded-full"
                    />
                  )}
                </button>

                <button
                  onClick={() => setActiveTab('tools')}
                  className={cn(
                    "flex-1 py-4 text-center font-medium transition-colors relative",
                    activeTab === 'tools'
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  AI Tools
                  {activeTab === 'tools' && (
                    <motion.div
                      layoutId="activeTab"
                      className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-1 bg-blue-600 rounded-full"
                    />
                  )}
                </button>

                <button
                  onClick={() => setActiveTab('people')}
                  className={cn(
                    "flex-1 py-4 text-center font-medium transition-colors relative",
                    activeTab === 'people'
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  People
                  {activeTab === 'people' && (
                    <motion.div
                      layoutId="activeTab"
                      className="absolute bottom-0 left-1/2 -translate-x-1/2 w-16 h-1 bg-blue-600 rounded-full"
                    />
                  )}
                </button>
              </div>
            </div>

            {/* Filter Pills (for Posts and Tools tabs only) */}
            {(activeTab === 'posts' || activeTab === 'tools') && (
              <div className="flex gap-3 px-4 py-3 border-b border-border mb-6">
                <button
                  onClick={() => setFilter('top')}
                  className={cn(
                    "inline-flex items-center justify-center px-5 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
                    filter === 'top'
                      ? "bg-foreground text-background"
                      : "bg-transparent border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  )}
                >
                  Top
                </button>
                <button
                  onClick={() => setFilter('latest')}
                  className={cn(
                    "inline-flex items-center justify-center px-5 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
                    filter === 'latest'
                      ? "bg-foreground text-background"
                      : "bg-transparent border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  )}
                >
                  Latest
                </button>
              </div>
            )}

            {/* Tab Content */}
            <AnimatePresence mode="wait">
              {activeTab === 'posts' && (
                <motion.div
                  key="posts"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  {sortedPosts.length > 0 ? (
                    sortedPosts.map(post => (
                      <PostCard key={post.id} post={post} />
                    ))
                  ) : (
                    <div className="text-center py-12">
                      <p className="text-muted-foreground">No posts found for "{searchQuery}"</p>
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'tools' && (
                <motion.div
                  key="tools"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.2 }}
                  className="grid grid-cols-1 md:grid-cols-2 gap-4"
                >
                  {sortedTools.length > 0 ? (
                    sortedTools.map(tool => (
                      <ToolCard key={tool.id} tool={tool} />
                    ))
                  ) : (
                    <div className="text-center py-12">
                      <p className="text-muted-foreground">No AI tools found for "{searchQuery}"</p>
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'people' && (
                <motion.div
                  key="people"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-3"
                >
                  {recommendedUsers.length > 0 ? (
                    recommendedUsers.map(recommendedUser => (
                      <UserRecommendationCard key={recommendedUser.id} user={recommendedUser} />
                    ))
                  ) : (
                    <div className="text-center py-12">
                      <p className="text-muted-foreground">No recommendations found for '{searchQuery}'. Try a different search.</p>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right Sidebar - Trending Topics (stays as-is) */}
          <div className="hidden lg:block w-80 flex-shrink-0">
            <div className="sticky top-20">
              <TrendingTopics />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
