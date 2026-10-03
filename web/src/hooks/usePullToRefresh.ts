import { useEffect, useRef, useState } from 'react';

interface PullToRefreshOptions {
  onRefresh: () => Promise<void>;
  threshold?: number;
  maxPullDistance?: number;
  resistance?: number;
}

interface PullToRefreshState {
  isRefreshing: boolean;
  pullDistance: number;
  canRefresh: boolean;
}

/** The nearest ancestor that scrolls the content (XLayout's `#main-scroll-container`), if any. */
function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return node;
  }
  return null;
}

/**
 * Pull-to-refresh only starts at the very top. The page itself never scrolls
 * in the app shell — the feed scrolls inside XLayout's container — so checking
 * `window.scrollY` and the wrapper's own `scrollTop` (always 0) let any
 * downward swipe mid-feed start a pull: it blocked scrolling back up and
 * refreshed the feed instead.
 */
export function isScrolledToTop(container: HTMLElement): boolean {
  if (window.scrollY > 5 || container.scrollTop > 5) return false;
  const scroller = scrollParentOf(container);
  return !scroller || scroller.scrollTop <= 5;
}

export function usePullToRefresh({
  onRefresh,
  threshold = 80,
  maxPullDistance = 120,
  resistance = 0.4
}: PullToRefreshOptions) {
  const [state, setState] = useState<PullToRefreshState>({
    isRefreshing: false,
    pullDistance: 0,
    canRefresh: false
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const startY = useRef<number>(0);
  const currentY = useRef<number>(0);
  const isDragging = useRef<boolean>(false);

  // Apply resistance function (exponential decay)
  const applyResistance = (distance: number): number => {
    return maxPullDistance * (1 - Math.exp((-resistance * distance) / maxPullDistance));
  };

  const handleTouchStart = (e: TouchEvent) => {
    const container = containerRef.current;
    // X.com style: Only allow pull-to-refresh from the very top of the page
    if (!container || !isScrolledToTop(container)) return;

    startY.current = e.touches[0].clientY;
    isDragging.current = true;
    
    // Disable transition during drag
    container.style.transition = '';
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (!isDragging.current) return;
    
    const container = containerRef.current;
    if (!container) return;

    currentY.current = e.touches[0].clientY;
    const deltaY = currentY.current - startY.current;

    // X.com style: Only allow pull down when at the very top of the page
    if (deltaY > 0 && isScrolledToTop(container)) {
      e.preventDefault();
      
      const pullDistance = applyResistance(deltaY);
      const canRefresh = deltaY > threshold;

      setState(prev => ({
        ...prev,
        pullDistance,
        canRefresh
      }));

      // Apply transform
      container.style.transform = `translateY(${pullDistance}px)`;
    }
  };

  const handleTouchEnd = async () => {
    if (!isDragging.current) return;
    
    const container = containerRef.current;
    if (!container) return;

    isDragging.current = false;
    const deltaY = currentY.current - startY.current;

    // Add transition for smooth return
    container.style.transition = 'transform 0.3s ease-out';
    
    if (deltaY > threshold && !state.isRefreshing) {
      // Trigger refresh
      setState(prev => ({
        ...prev,
        isRefreshing: true,
        canRefresh: false
      }));

      try {
        await onRefresh();
      } finally {
        setState(prev => ({
          ...prev,
          isRefreshing: false,
          pullDistance: 0
        }));
        
        // IMMEDIATE scroll fix after refresh
        setTimeout(() => {
          document.body.style.overflow = 'visible';
          document.documentElement.style.overflow = 'visible';
          document.body.style.position = 'static';
          document.body.style.transform = 'none';
          document.body.offsetHeight; // Force reflow
        }, 10);
      }
    } else {
      // Reset state
      setState(prev => ({
        ...prev,
        pullDistance: 0,
        canRefresh: false
      }));
    }

    // Reset transform
    container.style.transform = 'translateY(0)';
    
    // Remove transition after animation
    setTimeout(() => {
      if (container) {
        container.style.transition = '';
      }
    }, 300);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Add touch event listeners
    container.addEventListener('touchstart', handleTouchStart, { passive: false });
    container.addEventListener('touchmove', handleTouchMove, { passive: false });
    container.addEventListener('touchend', handleTouchEnd);

    return () => {
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
    };
  }, [state.isRefreshing]);

  return {
    containerRef,
    ...state
  };
}