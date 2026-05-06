import React, { useState, useEffect, useCallback } from 'react';
import { Search, TrendingUp, Users, Newspaper, ArrowLeft, X, Mic, Square, Hash, Loader2 } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useVoiceSearch } from '@/hooks/useVoiceSearch';
import { ROUTE_PATHS, Post } from '@/lib/index';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { TrendingTopics } from '@/components/TrendingTopics';
import { UserAvatar } from '@/components/UserAvatar';
import { User as UserType } from '@/lib/followSystem';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { getCachedTrending, invalidateTrendingCache } from '@/lib/trendingAnalyzer'; // stubs returning []
import { useDebounce } from '@/hooks/useDebounce';
import { searchAll } from '@/lib/api/search';
import { adaptApiPost } from '@/lib/api/posts';
import { adaptApiUser } from '@/hooks/useAuth';

// TrendingHashtag interface kept for compatibility but data comes from trendingAnalyzer
interface TrendingHashtag {
  id: string;
  hashtag: string;
  posts: number;
  category: string;
}

interface NewsPost {
  id: string;
  author: {
    name: string;
    username: string;
    avatar: string;
    isVerified: boolean;
  };
  content: string;
  timestamp: string;
  likes: number;
  reposts: number;
  replies: number;
  hashtags: string[];
  isNews: boolean;
}

interface SearchUser {
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio: string;
  followers: number;
  isVerified: boolean;
  isFollowing: boolean;
}

type SearchTab = 'trending' | 'news' | 'people';

const SearchPage: React.FC = () => {
  const navigate = useNavigate();
  const { posts: allPosts } = usePostDistribution();
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedQuery = useDebounce(searchQuery, 300);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<{
    users: SearchUser[];
    posts: Post[];
    hashtags: string[];
  }>({ users: [], posts: [], hashtags: [] });
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [suggestedUsers, setSuggestedUsers] = useState<UserType[]>([]);
  const [activeTab, setActiveTab] = useState<SearchTab>('trending');
  const [forceUpdate, setForceUpdate] = useState(0);
  
  // ✅ Voice search
  const { isListening, transcript, startListening, stopListening, isSupported } = useVoiceSearch();

  // Tab configuration
  const tabs = [
    { id: 'trending', label: 'Trending', icon: TrendingUp },
    { id: 'news', label: 'News', icon: Newspaper },
    { id: 'people', label: 'People', icon: Users },
  ];

  // ── Real trending data from trendingAnalyzer (same source as right-sidebar) ──
  const [trendingHashtags, setTrendingHashtags] = useState<TrendingHashtag[]>([]);

  const loadRealTrending = useCallback(() => {
    try {
      const topics = getCachedTrending();
      setTrendingHashtags(topics.map((t: any) => ({
        id: t.id,
        hashtag: t.hashtag,
        posts: t.postCount,
        category: t.category,
      })));
    } catch (err) {
      setTrendingHashtags([]);
    }
  }, []);

  useEffect(() => {
    loadRealTrending();
    const interval = setInterval(() => {
      invalidateTrendingCache();
      loadRealTrending();
    }, 60_000);
    return () => clearInterval(interval);
  }, [loadRealTrending]);

  useEffect(() => {
    const handler = () => { invalidateTrendingCache(); loadRealTrending(); };
    window.addEventListener('lokips-post-created', handler);
    return () => window.removeEventListener('lokips-post-created', handler);
  }, [loadRealTrending]);

  // Mock news posts data
  const newsPosts: NewsPost[] = [
    {
      id: '1',
      author: { name: 'TechNews Daily', username: 'technews', avatar: '', isVerified: true },
      content: 'BREAKING: New AI breakthrough in medical diagnosis shows 95% accuracy in early cancer detection. This could revolutionize healthcare worldwide. #AIRevolution #Healthcare #MedicalBreakthrough',
      timestamp: '2h',
      likes: 2340,
      reposts: 890,
      replies: 156,
      hashtags: ['#AIRevolution', '#Healthcare', '#MedicalBreakthrough'],
      isNews: true
    },
    {
      id: '2',
      author: { name: 'Climate Report', username: 'climatereport', avatar: '', isVerified: true },
      content: 'UPDATE: Global climate summit reaches historic agreement on carbon reduction targets. 195 countries commit to net-zero emissions by 2050. #ClimateChange #Environment #NetZero',
      timestamp: '4h',
      likes: 4560,
      reposts: 1230,
      replies: 234,
      hashtags: ['#ClimateChange', '#Environment', '#NetZero'],
      isNews: true
    },
    {
      id: '3',
      author: { name: 'Space Daily', username: 'spacedaily', avatar: '', isVerified: true },
      content: 'LIVE: SpaceX successfully launches new satellite constellation for global internet coverage. 60 satellites deployed in perfect formation. #SpaceX #Satellites #Internet',
      timestamp: '6h',
      likes: 3210,
      reposts: 567,
      replies: 89,
      hashtags: ['#SpaceX', '#Satellites', '#Internet'],
      isNews: true
    },
    {
      id: '4',
      author: { name: 'Business Wire', username: 'businesswire', avatar: '', isVerified: true },
      content: 'ANNOUNCEMENT: Major tech companies announce permanent remote work policies affecting 2M+ employees globally. The future of work is here. #RemoteWork #FutureOfWork #Technology',
      timestamp: '8h',
      likes: 1890,
      reposts: 445,
      replies: 123,
      hashtags: ['#RemoteWork', '#FutureOfWork', '#Technology'],
      isNews: true
    },
    {
      id: '5',
      author: { name: 'AI Weekly', username: 'aiweekly', avatar: '', isVerified: true },
      content: 'EXCLUSIVE: OpenAI releases new language model with 10x better reasoning capabilities. Early tests show remarkable improvements in complex problem solving. #MachineLearning #OpenAI #AI',
      timestamp: '1h',
      likes: 5670,
      reposts: 1890,
      replies: 345,
      hashtags: ['#MachineLearning', '#OpenAI', '#AI'],
      isNews: true
    },
  ];

  const allUsers: SearchUser[] = [];

  useEffect(() => {
    setSuggestedUsers([]);
  }, [forceUpdate]);

  // Read query parameter from URL and auto-search
  // ✅ FIX: If query starts with '#' (hashtag click), redirect to /search/results immediately
  const location = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const query = params.get('q');
    if (query) {
      if (query.startsWith('#') || query.startsWith('%23')) {
        // Hashtag click — go directly to full results page, no autocomplete
        console.log('🔖 Hashtag query detected in SearchPage — redirecting to results:', query);
        navigate(`/search/results?q=${encodeURIComponent(query)}`, { replace: true });
        return;
      }
      setSearchQuery(query);
      setShowSearchResults(true);
    }
  }, [location.search]);

  // Debounced API search — fires only after 300ms of silence.
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q) {
      setSearchResults({ users: [], posts: [], hashtags: [] });
      setShowSearchResults(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    searchAll(q, 'all', 10)
      .then((results) => {
        if (cancelled) return;
        const users: SearchUser[] = (results.users ?? []).map((u) => {
          const adapted = adaptApiUser(u);
          return {
            id: adapted.id,
            name: adapted.name,
            username: adapted.username,
            avatar: adapted.avatar ?? '',
            bio: adapted.bio ?? '',
            followers: adapted.followers ?? 0,
            isVerified: adapted.isVerified,
            isFollowing: false,
          };
        });
        const posts: Post[] = (results.posts ?? []).map(adaptApiPost);
        const hashtags: string[] = results.hashtag ? [`#${results.hashtag}`] : [];
        setSearchResults({ users, posts, hashtags });
        setShowSearchResults(true);
      })
      .catch(() => {
        if (!cancelled) setSearchResults({ users: [], posts: [], hashtags: [] });
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });
    return () => { cancelled = true; };
  }, [debouncedQuery]);
  
  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Element;
      if (!target.closest('.search-container')) {
        setShowSearchResults(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
  
  // ✅ Update search query when voice transcript changes
  useEffect(() => {
    if (transcript) {
      setSearchQuery(transcript);
    }
  }, [transcript]);
  
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`${ROUTE_PATHS.SEARCH_RESULTS}?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleUserSelect = (user: SearchUser) => {
    navigate(`/profile/${user.username}`);
    setSearchQuery('');
    setShowSearchResults(false);
  };

  const handleFollow = (_userId: string) => {
    setSuggestedUsers([]);
    setForceUpdate(prev => prev + 1);
  };

  const handleUserClick = (user: UserType) => {
    navigate(`/profile/${user.username}`);
  };

  const getRelativeTime = (ts: string) => ts;

  const renderTabContent = () => {
    switch (activeTab) {
      case 'trending':
        return (
          <div className="space-y-1">
            {trendingHashtags.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <p>No trending topics currently</p>
                <p className="text-xs mt-1">Trending topics appear as people post</p>
              </div>
            ) : (
              trendingHashtags.map((hashtag, index) => (
                <button
                  key={hashtag.id}
                  onClick={() => navigate(`${ROUTE_PATHS.SEARCH_RESULTS}?q=${encodeURIComponent(hashtag.hashtag)}`)}
                  className="w-full p-4 hover:bg-muted/50 rounded-lg transition-colors text-left"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm text-muted-foreground">{index + 1} · {hashtag.category}</span>
                      </div>
                      <h3 className="font-bold text-lg">{hashtag.hashtag}</h3>
                      <p className="text-sm text-muted-foreground">{hashtag.posts.toLocaleString()} post{hashtag.posts !== 1 ? 's' : ''}</p>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        );

      case 'news':
        return (
          <div className="space-y-4">
            {newsPosts.map((post) => (
              <div
                key={post.id}
                className="p-4 hover:bg-muted/50 rounded-lg transition-colors border-b border-border/50 last:border-b-0"
              >
                <div className="flex items-start gap-3">
                  <UserAvatar 
                    name={post.author.name}
                    imageUrl={post.author.avatar}
                    size="md"
                    onClick={() => navigate(`/profile/${post.author.username}`)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="font-semibold text-sm">{post.author.name}</span>
                      {post.author.isVerified && (
                        <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                          <span className="text-white text-xs">✓</span>
                        </div>
                      )}
                      <span className="text-muted-foreground text-sm">@{post.author.username}</span>
                      <span className="text-muted-foreground text-sm">·</span>
                      <span className="text-muted-foreground text-sm">{getRelativeTime(post.timestamp)}</span>
                    </div>
                    <p className="text-sm mb-3 leading-relaxed">{post.content}</p>
                    <div className="flex items-center gap-6 text-sm text-muted-foreground">
                      <span className="hover:text-primary cursor-pointer">{post.replies} replies</span>
                      <span className="hover:text-primary cursor-pointer">{post.reposts} reposts</span>
                      <span className="hover:text-primary cursor-pointer">{post.likes} likes</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        );

      case 'people':
        const displayUsers = searchQuery.length > 0 ? searchResults.users : allUsers.slice(0, 8);
        const bioMatches = displayUsers;
        const postAuthorMatches: typeof displayUsers = [];
        
        return (
          <div className="space-y-3">
            {displayUsers.length === 0 && searchQuery.length > 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                No people found for '{searchQuery}'
              </div>
            ) : (
              <>
                {/* Bio matches */}
                {bioMatches.map((user) => (
              <div key={user.id} className="p-4 hover:bg-muted/50 rounded-lg transition-colors">
                <div className="flex items-start gap-3">
                  <UserAvatar 
                    name={user.name}
                    imageUrl={user.avatar}
                    size="md"
                    onClick={() => navigate(`/profile/${user.username}`)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1">
                        <span 
                          className="font-semibold text-sm cursor-pointer hover:underline"
                          onClick={() => navigate(`/profile/${user.username}`)}
                        >
                          {user.name}
                        </span>
                        {user.isVerified && (
                          <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                            <span className="text-white text-xs">✓</span>
                          </div>
                        )}
                      </div>
                      <Button 
                        variant={user.isFollowing ? "outline" : "default"}
                        size="sm"
                        className="rounded-full text-xs h-8 px-4"
                        onClick={(e) => {
                          e.stopPropagation();
                          // Toggle follow status
                        }}
                      >
                        {user.isFollowing ? 'Following' : 'Follow'}
                      </Button>
                    </div>
                    <p 
                      className="text-sm text-muted-foreground cursor-pointer hover:underline mb-1"
                      onClick={() => navigate(`/profile/${user.username}`)}
                    >
                      @{user.username}
                    </p>
                    <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{user.bio}</p>
                    <p className="text-xs text-muted-foreground">{user.followers.toLocaleString()} followers</p>
                  </div>
                </div>
              </div>
                ))}
                
                {/* Separator and post author matches */}
                {postAuthorMatches.length > 0 && searchQuery.length > 0 && (
                  <>
                    <div className="flex items-center gap-3 py-4 px-2">
                      <div className="flex-1 h-px bg-border"></div>
                      <span className="text-xs text-muted-foreground px-2">
                        People who post about "{searchQuery}"
                      </span>
                      <div className="flex-1 h-px bg-border"></div>
                    </div>
                    
                    {postAuthorMatches.map((user) => (
                      <div key={user.id} className="p-4 hover:bg-muted/50 rounded-lg transition-colors">
                        <div className="flex items-start gap-3">
                          <UserAvatar 
                            name={user.name}
                            imageUrl={user.avatar}
                            size="md"
                            onClick={() => navigate(`/profile/${user.username}`)}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-1">
                                <span 
                                  className="font-semibold text-sm cursor-pointer hover:underline"
                                  onClick={() => navigate(`/profile/${user.username}`)}
                                >
                                  {user.name}
                                </span>
                                {user.isVerified && (
                                  <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                                    <span className="text-white text-xs">✓</span>
                                  </div>
                                )}
                              </div>
                              <Button 
                                variant={user.isFollowing ? "outline" : "default"}
                                size="sm"
                                className="rounded-full text-xs h-8 px-4"
                                onClick={(e) => {
                                  e.stopPropagation();
                                }}
                              >
                                {user.isFollowing ? 'Following' : 'Follow'}
                              </Button>
                            </div>
                            <p 
                              className="text-sm text-muted-foreground cursor-pointer hover:underline mb-1"
                              onClick={() => navigate(`/profile/${user.username}`)}
                            >
                              @{user.username}
                            </p>
                            <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{user.bio}</p>
                            <p className="text-xs text-muted-foreground">{user.followers.toLocaleString()} followers</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-[52px] lg:top-0 z-50 bg-background/80 backdrop-blur border-b">
        <div className="flex items-center gap-4 p-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-muted rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl font-semibold">Search</h1>
        </div>
      </div>

      <div className="flex max-w-7xl mx-auto">
        {/* Main Content */}
        <div className="flex-1 lg:max-w-2xl lg:border-r lg:border-border">
          <div className="p-4 space-y-6 mt-[64px] sm:mt-0">
            {/* Search Bar with Real-time Results */}
            <div className="relative search-container">
              <form onSubmit={handleSearch}>
                <div className="relative">
                  {isSearching
                    ? <Loader2 className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-primary animate-spin z-10" />
                    : <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-muted-foreground z-10" />
                  }
                  <input
                    type="text"
                    placeholder="Search for people, topics, or AI tools..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 py-3 bg-muted rounded-full border-0 focus:ring-2 focus:ring-primary focus:outline-none"
                    style={{
                      paddingRight: isSupported ? '56px' : '16px',
                    }}
                  />
                  
                  {/* ✅ Voice search mic button - YouTube style */}
                  <button
                    type="button"
                    onClick={() => {
                      console.log('🎤 Mic clicked, isSupported:', isSupported);
                      if (!isSupported) {
                        alert('Voice search is not supported in your browser. Please use Chrome, Edge, or Safari.');
                        return;
                      }
                      if (isListening) {
                        stopListening();
                      } else {
                        startListening();
                      }
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center transition-all z-20 hover:bg-muted/80"
                    style={{
                      backgroundColor: isListening ? '#FF0000' : 'transparent',
                    }}
                    title={isSupported ? (isListening ? 'Stop listening' : 'Search by voice') : 'Voice search not supported'}
                  >
                    {isListening ? (
                      <Square className="w-4 h-4 text-white fill-white" />
                    ) : (
                      <Mic className="w-5 h-5 text-muted-foreground" />
                    )}
                  </button>
                </div>
              </form>

              {/* Real-time Search Results */}
              {showSearchResults && (searchResults.users.length > 0 || searchResults.posts.length > 0 || searchResults.hashtags.length > 0) && (
                <div 
                  className="absolute top-full left-0 right-0 mt-2 bg-card border border-border rounded-2xl shadow-xl overflow-hidden z-50 max-h-[500px] overflow-y-auto"
                >
                  <div className="p-3 border-b border-border bg-muted/30">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm">Search results for "{searchQuery}"</h3>
                      <button
                        onClick={() => setShowSearchResults(false)}
                        className="p-1 hover:bg-muted rounded-full transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  
                  {/* Hashtags Section */}
                  {searchResults.hashtags.length > 0 && (
                    <div className="border-b border-border">
                      <div className="px-4 py-2 bg-muted/20">
                        <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                          <Hash className="w-3 h-3" />
                          Hashtags
                        </h4>
                      </div>
                      {searchResults.hashtags.map((hashtag, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setSearchQuery(hashtag);
                            setShowSearchResults(false);
                          }}
                          className="w-full px-4 py-3 hover:bg-muted/50 transition-colors text-left flex items-center gap-2"
                        >
                          <Hash className="w-4 h-4 text-primary" />
                          <span className="font-medium text-primary">{hashtag}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  
                  {/* Users Section */}
                  {searchResults.users.length > 0 && (
                    <div className="border-b border-border">
                      <div className="px-4 py-2 bg-muted/20">
                        <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          People
                        </h4>
                      </div>
                      {searchResults.users.map((user) => (
                        <button
                          key={user.id}
                          onClick={() => handleUserSelect(user)}
                          className="w-full p-4 hover:bg-muted/50 transition-colors text-left flex items-center gap-3"
                        >
                          <UserAvatar 
                            name={user.name}
                            imageUrl={user.avatar}
                            size="md"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="font-medium truncate">{user.name}</span>
                              {user.isVerified && (
                                <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                                  <span className="text-white text-xs">✓</span>
                                </div>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground truncate">@{user.username}</p>
                            {user.bio && <p className="text-xs text-muted-foreground truncate mt-1">{user.bio}</p>}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  
                  {/* Posts Section */}
                  {searchResults.posts.length > 0 && (
                    <div>
                      <div className="px-4 py-2 bg-muted/20">
                        <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                          <Newspaper className="w-3 h-3" />
                          Posts
                        </h4>
                      </div>
                      {searchResults.posts.map((post) => (
                          <button
                            key={post.id}
                            onClick={() => {
                              navigate(`/post/${post.id}`);
                              setShowSearchResults(false);
                            }}
                            className="w-full p-4 hover:bg-muted/50 transition-colors text-left"
                          >
                            <div className="flex items-start gap-2 mb-2">
                              <UserAvatar 
                                name={post.authorName || 'User'}
                                imageUrl={post.authorAvatar || ''}
                                size="sm"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="font-medium text-sm">{post.authorName || 'User'}</span>
                                  <span className="text-muted-foreground text-sm">@{post.authorHandle || 'user'}</span>
                                </div>
                              </div>
                            </div>
                            <p className="text-sm line-clamp-2">{post.content}</p>
                          </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* X.com Style Tab Navigation */}
            <div className="border-b border-border">
              <div className="flex overflow-x-auto scrollbar-hide">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as SearchTab)}
                      className={cn(
                        "flex items-center gap-2 px-8 py-4 text-sm font-medium transition-colors relative whitespace-nowrap",
                        activeTab === tab.id
                          ? "text-primary"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Icon className="w-4 h-4" />
                      {tab.label}
                      {activeTab === tab.id && (
                        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tab Content */}
            <div className="min-h-[400px]">
              {renderTabContent()}
            </div>
          </div>
        </div>

        {/* Right Sidebar - Platform Options */}
        <div className="w-80 p-4 space-y-4 hidden lg:block">
          {/* Trending Topics */}
          <TrendingTopics />

          {/* Who to Follow - Fixed Layout with UserAvatar */}
          <div className="bg-card rounded-2xl border border-black/20 p-4">
            <h3 className="text-xl font-bold mb-4">Who to follow</h3>
            <div className="space-y-4">
              {suggestedUsers.slice(0, 3).map((user) => (
                <div key={user.id} className="flex items-center gap-3">
                  <UserAvatar 
                    name={user.name}
                    size="sm"
                    onClick={() => handleUserClick(user)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <div 
                        className="cursor-pointer flex-1 min-w-0" 
                        onClick={() => handleUserClick(user)}
                      >
                        <div className="flex items-center gap-1 mb-1">
                          <p className="font-semibold hover:underline text-sm truncate">{user.name}</p>
                          {user.verified && (
                            <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                              <span className="text-primary-foreground text-xs">✓</span>
                            </div>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground hover:underline truncate">@{user.username}</p>
                      </div>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="rounded-full hover:bg-primary hover:text-primary-foreground transition-colors text-xs h-8 px-4 ml-3 flex-shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFollow(user.id);
                        }}
                      >
                        Follow
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      
      {/* ✅ Voice Search Listening Overlay */}
      {isListening && (
        <div 
          className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center"
          onClick={stopListening}
        >
          <div 
            className="bg-card rounded-3xl p-8 max-w-md w-full mx-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Pulsing mic animation */}
            <div className="flex justify-center mb-6">
              <div 
                className="w-24 h-24 rounded-full bg-red-500 flex items-center justify-center pulse-animation"
              >
                <Mic className="w-12 h-12 text-white" />
              </div>
            </div>
            
            
            <h3 className="text-2xl font-bold text-center mb-2">
              Listening...
            </h3>
            
            {/* Show live transcript while speaking */}
            {transcript ? (
              <p className="text-center text-lg text-foreground mb-6 min-h-[60px]">
                "{transcript}"
              </p>
            ) : (
              <p className="text-center text-muted-foreground mb-6 min-h-[60px]">
                Try saying a person's name or topic
              </p>
            )}
            
            <button
              onClick={stopListening}
              className="w-full py-3 bg-muted hover:bg-muted/80 rounded-full font-medium transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchPage;