import React, { useState, useEffect, useCallback } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { fetchTrendingTopics } from '@/lib/api/trending';

interface TrendingTopic {
  id: string;
  rank: number;
  hashtag: string;
  category: string;
  postCount: number;
}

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

  // Full server-ranked list; `expanded` decides how many rows are shown.
  const [allTopics, setAllTopics] = useState<TrendingTopic[]>([]);

  const loadTopics = useCallback(() => {
    fetchTrendingTopics()
      .then((topics) => {
        setAllTopics(topics.map((t, i) => ({
          id: t.tag,
          rank: i + 1,
          hashtag: `#${t.tag}`,
          category: 'Trending',
          postCount: t.count,
        })));
      })
      .catch(() => setAllTopics([]))
      .finally(() => setLoading(false));
  }, []);

  // Load on mount and refresh periodically.
  useEffect(() => {
    loadTopics();
    const interval = setInterval(loadTopics, 60_000);
    return () => clearInterval(interval);
  }, [loadTopics]);

  // Re-fetch when refreshTrigger increments (new post created)
  useEffect(() => {
    if (refreshTrigger !== undefined && refreshTrigger > 0) loadTopics();
  }, [refreshTrigger, loadTopics]);

  // Listen for new post events from ANY composer
  useEffect(() => {
    const handleNewPost = () => loadTopics();
    window.addEventListener('lokips-post-created', handleNewPost);
    window.addEventListener('new-post', handleNewPost);
    return () => {
      window.removeEventListener('lokips-post-created', handleNewPost);
      window.removeEventListener('new-post', handleNewPost);
    };
  }, [loadTopics]);

  // Slice for the collapsed view.
  useEffect(() => {
    setTopics(expanded ? allTopics : allTopics.slice(0, 5));
  }, [allTopics, expanded]);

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
      {allTopics.length > 5 && (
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
