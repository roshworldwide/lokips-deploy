import { useState, useCallback } from 'react';

interface UseDoubleClickRefreshOptions {
  onRefresh: () => Promise<void>;
  delay?: number;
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
      const timer = setTimeout(() => {
        setClickCount(0);
        setClickTimer(null);
      }, delay);
      setClickTimer(timer);
    } else {
      setClickCount(0);
      setIsRefreshing(true);
      setHasNewContent(false);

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