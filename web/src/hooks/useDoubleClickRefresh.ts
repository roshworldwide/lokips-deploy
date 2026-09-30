import { useState, useCallback } from 'react';

interface UseDoubleClickRefreshOptions {
  onRefresh: () => Promise<void>;
  delay?: number; // Time window for double click detection
}

export function useDoubleClickRefresh({ 
  onRefresh, 
  delay = 300 
}: UseDoubleClickRefreshOptions) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasNewContent, setHasNewContent] = useState(false);
  const [clickCount, setClickCount] = useState(0);
  const [clickTimer, setClickTimer] = useState<NodeJS.Timeout | null>(null);

  const handleDoubleClick = useCallback(async () => {
    if (isRefreshing) return;

    setClickCount(prev => prev + 1);

    if (clickTimer) {
      clearTimeout(clickTimer);
      setClickTimer(null);
    }

    if (clickCount === 0) {
      // First click - start timer
      const timer = setTimeout(() => {
        setClickCount(0);
        setClickTimer(null);
      }, delay);
      setClickTimer(timer);
    } else {
      // Second click - trigger refresh
      setClickCount(0);
      setIsRefreshing(true);
      setHasNewContent(false); // Clear indicator

      try {
        await onRefresh();
      } finally {
        setIsRefreshing(false);
      }
    }
  }, [clickCount, clickTimer, isRefreshing, onRefresh, delay]);

  const simulateNewContent = useCallback(() => {
    setHasNewContent(true);
  }, []);

  return {
    handleDoubleClick,
    isRefreshing,
    hasNewContent,
    simulateNewContent
  };
}