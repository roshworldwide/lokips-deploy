import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Search, 
  Filter, 
  X, 
  Clock, 
  TrendingUp, 
  Users, 
  Cpu, 
  MessageSquare,
  Hash,
  User,
  Zap,
  Calendar,
  Star,
  Eye,
  ArrowRight
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { demoAITools, demoUsers, demoPosts } from '@/data/index';
import { AITool, User as UserType, Post } from '@/lib/index';

interface SearchResult {
  id: string;
  type: 'tool' | 'user' | 'post' | 'hashtag';
  title: string;
  subtitle?: string;
  description?: string;
  avatar?: string;
  metadata?: {
    category?: string;
    rating?: number;
    price?: number | 'free';
    followers?: number;
    likes?: number;
    timestamp?: string;
    verified?: boolean;
  };
  relevanceScore: number;
}

interface SearchFilters {
  type: 'all' | 'tools' | 'users' | 'posts' | 'hashtags';
  category?: string;
  priceRange?: 'free' | 'paid' | 'all';
  rating?: number;
  dateRange?: 'day' | 'week' | 'month' | 'year' | 'all';
  sortBy: 'relevance' | 'recent' | 'popular' | 'rating';
}

const defaultFilters: SearchFilters = {
  type: 'all',
  priceRange: 'all',
  dateRange: 'all',
  sortBy: 'relevance'
};

// Popular search suggestions
const popularSearches = [
  'GPT-4 alternatives',
  'Image generation tools',
  'Code completion AI',
  'Data analysis models',
  'Voice synthesis',
  'Computer vision APIs',
  'Natural language processing',
  'Machine learning frameworks'
];

// Trending hashtags
const trendingHashtags = [
  '#AI', '#MachineLearning', '#DeepLearning', '#NLP', '#ComputerVision',
  '#DataScience', '#Automation', '#ChatGPT', '#OpenAI', '#TensorFlow'
];

export function AdvancedSearch({ 
  isOpen, 
  onClose, 
  onResultSelect 
}: { 
  isOpen: boolean; 
  onClose: () => void;
  onResultSelect?: (result: SearchResult) => void;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<SearchFilters>(defaultFilters);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([
    'AI code generators',
    'Image upscaling tools',
    'Sarah Chen'
  ]);
  const [showFilters, setShowFilters] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Focus search input when opened
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isOpen]);

  // Perform search
  const performSearch = useMemo(() => {
    if (!query.trim()) return [];

    setIsSearching(true);
    
    const searchResults: SearchResult[] = [];
    const queryLower = query.toLowerCase();

    // Search AI Tools
    if (filters.type === 'all' || filters.type === 'tools') {
      demoAITools.forEach(tool => {
        let relevanceScore = 0;
        
        // Title match (highest weight)
        if (tool.name.toLowerCase().includes(queryLower)) {
          relevanceScore += 10;
        }
        
        // Description match
        if (tool.description.toLowerCase().includes(queryLower)) {
          relevanceScore += 5;
        }
        
        // Category match
        if (tool.category.toLowerCase().includes(queryLower)) {
          relevanceScore += 3;
        }
        
        // Tags match
        tool.tags.forEach(tag => {
          if (tag.toLowerCase().includes(queryLower)) {
            relevanceScore += 2;
          }
        });

        // Apply filters
        if (filters.category && tool.category !== filters.category) return;
        if (filters.priceRange === 'free' && tool.price !== 'free') return;
        if (filters.priceRange === 'paid' && tool.price === 'free') return;
        if (filters.rating && tool.rating < filters.rating) return;

        if (relevanceScore > 0) {
          searchResults.push({
            id: tool.id,
            type: 'tool',
            title: tool.name,
            subtitle: tool.tagline,
            description: tool.description,
            metadata: {
              category: tool.category,
              rating: tool.rating,
              price: tool.price,
              verified: true
            },
            relevanceScore
          });
        }
      });
    }

    // Search Users
    if (filters.type === 'all' || filters.type === 'users') {
      demoUsers.forEach(user => {
        let relevanceScore = 0;
        
        if (user.name.toLowerCase().includes(queryLower)) {
          relevanceScore += 10;
        }
        
        if (user.username.toLowerCase().includes(queryLower)) {
          relevanceScore += 8;
        }
        
        if (user.bio.toLowerCase().includes(queryLower)) {
          relevanceScore += 3;
        }

        if (relevanceScore > 0) {
          searchResults.push({
            id: user.id,
            type: 'user',
            title: user.name,
            subtitle: `@${user.username}`,
            description: user.bio,
            avatar: user.avatar,
            metadata: {
              followers: user.followers,
              verified: user.isVerified
            },
            relevanceScore
          });
        }
      });
    }

    // Search Posts
    if (filters.type === 'all' || filters.type === 'posts') {
      demoPosts.forEach(post => {
        let relevanceScore = 0;
        
        if (post.content.toLowerCase().includes(queryLower)) {
          relevanceScore += 5;
        }
        
        post.hashtags.forEach(hashtag => {
          if (hashtag.toLowerCase().includes(queryLower)) {
            relevanceScore += 3;
          }
        });

        if (relevanceScore > 0) {
          const author = demoUsers.find(u => u.id === post.userId);
          searchResults.push({
            id: post.id,
            type: 'post',
            title: post.content.slice(0, 100) + (post.content.length > 100 ? '...' : ''),
            subtitle: `by ${author?.name || 'Unknown'}`,
            avatar: author?.avatar,
            metadata: {
              likes: post.likes,
              timestamp: post.timestamp
            },
            relevanceScore
          });
        }
      });
    }

    // Search Hashtags
    if (filters.type === 'all' || filters.type === 'hashtags') {
      trendingHashtags.forEach(hashtag => {
        if (hashtag.toLowerCase().includes(queryLower)) {
          searchResults.push({
            id: hashtag,
            type: 'hashtag',
            title: hashtag,
            subtitle: 'Trending hashtag',
            relevanceScore: 5
          });
        }
      });
    }

    // Sort results
    searchResults.sort((a, b) => {
      switch (filters.sortBy) {
        case 'recent':
          return new Date(b.metadata?.timestamp || 0).getTime() - new Date(a.metadata?.timestamp || 0).getTime();
        case 'popular':
          return (b.metadata?.likes || 0) - (a.metadata?.likes || 0);
        case 'rating':
          return (b.metadata?.rating || 0) - (a.metadata?.rating || 0);
        default:
          return b.relevanceScore - a.relevanceScore;
      }
    });

    setTimeout(() => setIsSearching(false), 300);
    return searchResults.slice(0, 50); // Limit results
  }, [query, filters]);

  useEffect(() => {
    setResults(performSearch);
  }, [performSearch]);

  const handleSearch = (searchQuery: string) => {
    setQuery(searchQuery);
    if (searchQuery.trim() && !recentSearches.includes(searchQuery)) {
      setRecentSearches(prev => [searchQuery, ...prev.slice(0, 4)]);
    }
  };

  const getResultIcon = (type: SearchResult['type']) => {
    switch (type) {
      case 'tool': return <Cpu className="w-4 h-4 text-blue-500" />;
      case 'user': return <User className="w-4 h-4 text-green-500" />;
      case 'post': return <MessageSquare className="w-4 h-4 text-purple-500" />;
      case 'hashtag': return <Hash className="w-4 h-4 text-orange-500" />;
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: -50 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -50 }}
          className="max-w-4xl mx-auto mt-20 bg-card border border-border rounded-2xl shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Search Header */}
          <div className="p-6 border-b border-border">
            <div className="flex items-center gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  placeholder={t('search.advanced_placeholder', 'Search for AI tools, users, posts, or hashtags...')}
                  value={query}
                  onChange={(e) => handleSearch(e.target.value)}
                  className="pl-12 h-12 text-lg border-none bg-muted/50 rounded-full focus-visible:ring-primary"
                />
                {query && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 p-0"
                    onClick={() => setQuery('')}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                )}
              </div>
              
              <Button
                variant="outline"
                onClick={() => setShowFilters(!showFilters)}
                className="h-12 px-4"
              >
                <Filter className="w-4 h-4 mr-2" />
                Filters
              </Button>
              
              <Button variant="ghost" size="sm" onClick={onClose} className="h-12 w-12 p-0">
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Filters */}
            <AnimatePresence>
              {showFilters && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mt-4 p-4 bg-muted/30 rounded-xl"
                >
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {/* Type Filter */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">{t('common.type', 'Type')}</label>
                      <select
                        value={filters.type}
                        onChange={(e) => setFilters(prev => ({ ...prev, type: e.target.value as any }))}
                        className="w-full p-2 rounded-lg border border-border bg-background"
                      >
                        <option value="all">{t('common.all', 'All')}</option>
                        <option value="tools">{t('search.ai_tools', 'AI Tools')}</option>
                        <option value="users">{t('search.users', 'Users')}</option>
                        <option value="posts">{t('search.posts', 'Posts')}</option>
                        <option value="hashtags">{t('search.hashtags', 'Hashtags')}</option>
                      </select>
                    </div>

                    {/* Price Filter */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">{t('common.price', 'Price')}</label>
                      <select
                        value={filters.priceRange}
                        onChange={(e) => setFilters(prev => ({ ...prev, priceRange: e.target.value as any }))}
                        className="w-full p-2 rounded-lg border border-border bg-background"
                      >
                        <option value="all">{t('common.all', 'All')}</option>
                        <option value="free">{t('common.free', 'Free')}</option>
                        <option value="paid">{t('common.paid', 'Paid')}</option>
                      </select>
                    </div>

                    {/* Date Filter */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">{t('search.date', 'Date')}</label>
                      <select
                        value={filters.dateRange}
                        onChange={(e) => setFilters(prev => ({ ...prev, dateRange: e.target.value as any }))}
                        className="w-full p-2 rounded-lg border border-border bg-background"
                      >
                        <option value="all">{t('search.all_time', 'All time')}</option>
                        <option value="day">{t('search.past_day', 'Past day')}</option>
                        <option value="week">{t('search.past_week', 'Past week')}</option>
                        <option value="month">{t('search.past_month', 'Past month')}</option>
                        <option value="year">{t('search.past_year', 'Past year')}</option>
                      </select>
                    </div>

                    {/* Sort Filter */}
                    <div>
                      <label className="text-sm font-medium mb-2 block">{t('search.sort_by', 'Sort by')}</label>
                      <select
                        value={filters.sortBy}
                        onChange={(e) => setFilters(prev => ({ ...prev, sortBy: e.target.value as any }))}
                        className="w-full p-2 rounded-lg border border-border bg-background"
                      >
                        <option value="relevance">{t('search.relevance', 'Relevance')}</option>
                        <option value="recent">{t('search.most_recent', 'Most recent')}</option>
                        <option value="popular">{t('search.most_popular', 'Most popular')}</option>
                        <option value="rating">{t('search.highest_rated', 'Highest rated')}</option>
                      </select>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Search Content */}
          <div className="max-h-96 overflow-y-auto">
            {!query ? (
              // No query - show suggestions
              <div className="p-6 space-y-6">
                {/* Recent Searches */}
                {recentSearches.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                      <Clock className="w-4 h-4" />
                      Recent searches
                    </h3>
                    <div className="space-y-2">
                      {recentSearches.map((search, index) => (
                        <button
                          key={index}
                          onClick={() => handleSearch(search)}
                          className="flex items-center justify-between w-full p-2 hover:bg-muted/50 rounded-lg transition-colors text-left"
                        >
                          <span className="text-sm">{search}</span>
                          <ArrowRight className="w-4 h-4 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <Separator />

                {/* Popular Searches */}
                <div>
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4" />
                    Popular searches
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {popularSearches.map((search, index) => (
                      <button
                        key={index}
                        onClick={() => handleSearch(search)}
                        className="p-2 text-sm hover:bg-muted/50 rounded-lg transition-colors text-left"
                      >
                        {search}
                      </button>
                    ))}
                  </div>
                </div>

                <Separator />

                {/* Trending Hashtags */}
                <div>
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                    <Hash className="w-4 h-4" />
                    Trending hashtags
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {trendingHashtags.map((hashtag, index) => (
                      <Badge
                        key={index}
                        variant="secondary"
                        className="cursor-pointer hover:bg-primary/20"
                        onClick={() => handleSearch(hashtag)}
                      >
                        {hashtag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            ) : isSearching ? (
              // Loading state
              <div className="p-12 text-center">
                <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-4" />
                <p className="text-muted-foreground">{t('search.searching', 'Searching...')}</p>
              </div>
            ) : results.length === 0 ? (
              // No results
              <div className="p-12 text-center">
                <Search className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                <h3 className="text-lg font-semibold mb-2">{t('search.no_results', 'No results found')}</h3>
                <p className="text-muted-foreground">{t('search.adjust_terms', 'Try adjusting your search terms or filters')}</p>
              </div>
            ) : (
              // Results
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm text-muted-foreground">
                    Found {results.length} results for "{query}"
                  </p>
                  <div className="flex gap-2">
                    {['all', 'tools', 'users', 'posts'].map((type) => (
                      <Badge
                        key={type}
                        variant={filters.type === type ? 'default' : 'secondary'}
                        className="cursor-pointer"
                        onClick={() => setFilters(prev => ({ ...prev, type: type as any }))}
                      >
                        {type.charAt(0).toUpperCase() + type.slice(1)}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  {results.map((result) => (
                    <motion.div
                      key={result.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-4 hover:bg-muted/50 rounded-xl cursor-pointer transition-colors"
                      onClick={() => {
                        onResultSelect?.(result);
                        onClose();
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 mt-1">
                          {result.avatar ? (
                            <Avatar className="w-10 h-10">
                              <AvatarImage src={result.avatar} />
                              <AvatarFallback>{result.title[0]}</AvatarFallback>
                            </Avatar>
                          ) : (
                            <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                              {getResultIcon(result.type)}
                            </div>
                          )}
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <h4 className="font-medium truncate">{result.title}</h4>
                            {result.metadata?.verified && (
                              <Badge variant="secondary" className="text-xs">
                                Verified
                              </Badge>
                            )}
                            {result.metadata?.rating && (
                              <div className="flex items-center gap-1">
                                <Star className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                                <span className="text-xs">{result.metadata.rating}</span>
                              </div>
                            )}
                          </div>
                          
                          {result.subtitle && (
                            <p className="text-sm text-muted-foreground mb-1">{result.subtitle}</p>
                          )}
                          
                          {result.description && (
                            <p className="text-sm text-muted-foreground line-clamp-2">{result.description}</p>
                          )}
                          
                          <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                            <Badge variant="outline" className="text-xs">
                              {result.type}
                            </Badge>
                            
                            {result.metadata?.category && (
                              <span>{result.metadata.category}</span>
                            )}
                            
                            {result.metadata?.price !== undefined && (
                              <span>
                                {result.metadata.price === 'free' ? 'Free' : `$${result.metadata.price}`}
                              </span>
                            )}
                            
                            {result.metadata?.followers && (
                              <span>{result.metadata.followers} followers</span>
                            )}
                            
                            {result.metadata?.likes && (
                              <span>{result.metadata.likes} likes</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}