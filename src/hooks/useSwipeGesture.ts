import { useEffect, useRef } from 'react';

interface UseSwipeGestureOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  threshold?: number;
}

export function useSwipeGesture({
  onSwipeLeft,
  onSwipeRight,
  threshold = 80
}: UseSwipeGestureOptions) {
  const startX = useRef<number>(0);
  const startY = useRef<number>(0);

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      startX.current = touch.clientX;
      startY.current = touch.clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!e.changedTouches[0]) return;
      
      const touch = e.changedTouches[0];
      const deltaX = touch.clientX - startX.current;
      const deltaY = touch.clientY - startY.current;
      
      // Must be more horizontal than vertical
      if (Math.abs(deltaX) < Math.abs(deltaY)) return;
      
      // Must meet distance threshold
      if (Math.abs(deltaX) < threshold) return;
      
      // For opening sidebar: must start from left edge (first 30px)
      if (deltaX > 0 && startX.current < 30 && onSwipeRight) {
        onSwipeRight();
      }
      // For closing sidebar: can swipe left from anywhere
      else if (deltaX < 0 && onSwipeLeft) {
        onSwipeLeft();
      }
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchend', handleTouchEnd);
    };
  }, [onSwipeLeft, onSwipeRight, threshold]);
}