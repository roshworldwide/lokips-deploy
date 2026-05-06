import React, { useState, useEffect, useCallback } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { analyzeTrending, getCachedTrending, invalidateTrendingCache, TrendingTopic } from '@/lib/trendingAnalyzer';

interface TrendingTopicsProps {
  className?: string;
  /** Pass a counter that increments whenever a new post is created, to re-trigger analysis */
  refreshTrigger?: number;
}

export function TrendingTopics({ className, refreshTrigger }: TrendingTopicsProps) {
  const navigate = useNavigate();
  const [topics, setTopics] = useState<TrendingTopic[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showMenuId, setShowMenuId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadTopics = useCallback((forceAnalyze = false) => {
    // forceAnalyze=true: bypass cache and re-analyze from ALL posts (for new users)
    const all = forceAnalyze ? analyzeTrending() : getCachedTrending();
    setTopics(expanded ? all : all.slice(0, 5));
    setLoading(false);
  }, [expanded]);

  // Initial load — ALWAYS force fresh analysis so new users see all existing trending data
  useEffect(() => {
    // Force analysis on mount to ensure we read from ALL posts globally
    invalidateTrendingCache();
    loadTopics(true);

    // Re-analyze every 30 seconds
    const interval = setInterval(() => {
      loadTopics(false); // uses cache if fresh, else re-analyzes
    }, 30_000);
    return () => clearInterval(interval);
  }, [loadTopics]);

  // Re-analyze when refreshTrigger increments (new post created)
  useEffect(() => {
    if (refreshTrigger !== undefined && refreshTrigger > 0) {
      invalidateTrendingCache();
      loadTopics(true);
    }
  }, [refreshTrigger, loadTopics]);

  // Listen for new post events from ANY composer
  useEffect(() => {
    const handleNewPost = () => {
      invalidateTrendingCache();
      loadTopics(true);
    };
    // Fired by all post composers when a new post is created
    window.addEventListener('lokips-post-created', handleNewPost);
    window.addEventListener('new-post', handleNewPost);

    // Listen for localStorage changes from other tabs/sessions
    // When lokips_all_posts changes in another tab, re-analyze here too
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'lokips_all_posts' || e.key === null) {
        invalidateTrendingCache();
        loadTopics(true);
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('lokips-post-created', handleNewPost);
      window.removeEventListener('new-post', handleNewPost);
      window.removeEventListener('storage', handleStorage);
    };
  }, [loadTopics]);

  const handleTopicClick = (hashtag: string) => {
    // Navigate directly to results page with auto-execute
    navigate(`/search/results?q=${encodeURIComponent(hashtag)}`);
  };

  const formatPostCount = (count: number): string => {
    if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}K`;
    return count.toString();
  };

  return (
    <div className={cn('bg-card border border-black/20 rounded-2xl overflow-hidden', className)}>
      {/* Header */}
      <div className="px-4 py-3 border-b border-border flex items-center gap-2">
        <h2 className="text-lg font-bold">Trending</h2>
      </div>

      {/* Topics list */}
      <div>
        {loading ? (
          <div className="px-4 py-6 text-sm text-muted-foreground text-center">Loading trending topics…</div>
        ) : topics.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground text-center">No trending topics currently</div>
        ) : (
          <AnimatePresence mode="popLayout">
            {topics.map((topic, index) => (
              <motion.div
                key={topic.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2, delay: index * 0.03 }}
                className="relative"
              >
                <button
                  onClick={() => handleTopicClick(topic.hashtag)}
                  onMouseEnter={() => setHoveredId(topic.id)}
                  onMouseLeave={() => {
                    setHoveredId(null);
                    if (showMenuId !== topic.id) setShowMenuId(null);
                  }}
                  className={cn(
                    'w-full px-4 py-3 text-left transition-colors relative',
                    'hover:bg-muted/50',
                    index !== topics.length - 1 && 'border-b border-border'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      {/* Rank + category */}
                      <div className="text-xs text-muted-foreground mb-1">
                        {topic.rank} · {topic.category}
                      </div>
                      {/* Hashtag / keyword */}
                      <div className="font-bold text-foreground mb-1 truncate">
                        {topic.hashtag}
                      </div>
                      {/* Post count */}
                      <div className="text-xs text-muted-foreground">
                        {formatPostCount(topic.postCount)} post{topic.postCount !== 1 ? 's' : ''}
                      </div>
                    </div>

                    {/* Three-dot menu on hover */}
                    {hoveredId === topic.id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowMenuId(showMenuId === topic.id ? null : topic.id);
                        }}
                        className="p-1 hover:bg-muted rounded-full transition-colors"
                      >
                        <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
                      </button>
                    )}
                  </div>

                  {/* Dropdown */}
                  {showMenuId === topic.id && (
                    <div
                      className="absolute right-4 top-12 z-50 bg-popover border border-border rounded-lg shadow-lg py-1 min-w-[200px]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => setShowMenuId(null)}
                        className="w-full px-4 py-2 text-sm text-left hover:bg-muted transition-colors"
                      >
                        Not interested in this
                      </button>
                      <button
                        onClick={() => setShowMenuId(null)}
                        className="w-full px-4 py-2 text-sm text-left hover:bg-muted transition-colors text-destructive"
                      >
                        This trend is harmful
                      </button>
                    </div>
                  )}
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>

      {/* Show more / less */}
      {topics.length > 0 && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full px-4 py-3 text-sm text-blue-600 hover:bg-muted/50 transition-colors font-medium text-left"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}
