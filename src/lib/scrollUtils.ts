// DISABLED: This was interfering with scroll restoration
export const fixScrollIssues = () => {
  console.log('🚫 SCROLL FIX DISABLED - was causing auto-scrolling interference');
  // DISABLED: This function was overriding our scroll restoration
  // The aggressive style changes were interfering with position restoration
};

// Scroll position management
let savedScrollPosition = 0;
let scrollSaveTimestamp = 0;

export const saveScrollPosition = () => {
  const currentPosition = window.pageYOffset || document.documentElement.scrollTop;
  savedScrollPosition = currentPosition;
  scrollSaveTimestamp = Date.now();
  
  console.log('💾 Saved scroll position:', savedScrollPosition, 'at timestamp:', scrollSaveTimestamp);
  
  // Also save to sessionStorage as backup
  sessionStorage.setItem('savedScrollPosition', savedScrollPosition.toString());
  sessionStorage.setItem('scrollSaveTimestamp', scrollSaveTimestamp.toString());
  
  // Save to localStorage as additional backup
  localStorage.setItem('socialFeedScroll', savedScrollPosition.toString());
};

export const restoreScrollPosition = () => {
  // Try to get position from multiple sources
  let targetPosition = savedScrollPosition;
  
  // Check sessionStorage backup
  const sessionBackup = sessionStorage.getItem('savedScrollPosition');
  if (sessionBackup) {
    const sessionPos = parseInt(sessionBackup);
    if (sessionPos > 0) {
      targetPosition = sessionPos;
      console.log('💾 Using sessionStorage backup position:', targetPosition);
    }
  }
  
  // Check localStorage backup
  const localBackup = localStorage.getItem('socialFeedScroll');
  if (localBackup && targetPosition === 0) {
    const localPos = parseInt(localBackup);
    if (localPos > 0) {
      targetPosition = localPos;
      console.log('💾 Using localStorage backup position:', targetPosition);
    }
  }
  
  console.log('📍 Restoring scroll position:', targetPosition);
  fixScrollIssues(); // Fix scroll issues first
  
  // Multiple attempts to restore position
  const attemptRestore = (attempt = 1) => {
    console.log(`🔄 Restore attempt ${attempt} to position:`, targetPosition);
    window.scrollTo({
      top: targetPosition,
      behavior: 'auto'
    });
    
    // Verify if position was restored correctly
    setTimeout(() => {
      const currentPos = window.pageYOffset || document.documentElement.scrollTop;
      if (Math.abs(currentPos - targetPosition) > 50 && attempt < 5) {
        console.log(`⚠️ Position not restored correctly (${currentPos} vs ${targetPosition}), retrying...`);
        attemptRestore(attempt + 1);
      } else {
        console.log('✅ Scroll position restored successfully');
      }
    }, 50);
  };
  
  // Start restoration attempts
  setTimeout(() => attemptRestore(), 10);
};

export const resetScrollPosition = () => {
  savedScrollPosition = 0;
  window.scrollTo({ top: 0, behavior: 'auto' });
};

// DISABLED: This was calling fixScrollIssues which interferes with scroll restoration
export const debouncedFixScrollIssues = () => {
  console.log('🚫 DEBOUNCED SCROLL FIX DISABLED - was causing auto-scrolling interference');
  // DISABLED: This was calling fixScrollIssues which interferes with scroll restoration
};

// Force scroll fix with multiple attempts
export const forceScrollFix = () => {
  console.log('🚫 FORCE SCROLL FIX DISABLED - was causing auto-scrolling interference');
  // DISABLED: This function was interfering with scroll restoration
  // The multiple fixScrollIssues() calls were overriding our position restoration
};