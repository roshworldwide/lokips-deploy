export const fixScrollIssues = () => {
  console.log('🚫 SCROLL FIX DISABLED - was causing auto-scrolling interference');
};

let savedScrollPosition = 0;
let scrollSaveTimestamp = 0;

export const saveScrollPosition = () => {
  const currentPosition = window.pageYOffset || document.documentElement.scrollTop;
  savedScrollPosition = currentPosition;
  scrollSaveTimestamp = Date.now();
  
  console.log('💾 Saved scroll position:', savedScrollPosition, 'at timestamp:', scrollSaveTimestamp);
  
  sessionStorage.setItem('savedScrollPosition', savedScrollPosition.toString());
  sessionStorage.setItem('scrollSaveTimestamp', scrollSaveTimestamp.toString());
  
  localStorage.setItem('socialFeedScroll', savedScrollPosition.toString());
};

export const restoreScrollPosition = () => {
  let targetPosition = savedScrollPosition;
  
  const sessionBackup = sessionStorage.getItem('savedScrollPosition');
  if (sessionBackup) {
    const sessionPos = parseInt(sessionBackup);
    if (sessionPos > 0) {
      targetPosition = sessionPos;
      console.log('💾 Using sessionStorage backup position:', targetPosition);
    }
  }
  
  const localBackup = localStorage.getItem('socialFeedScroll');
  if (localBackup && targetPosition === 0) {
    const localPos = parseInt(localBackup);
    if (localPos > 0) {
      targetPosition = localPos;
      console.log('💾 Using localStorage backup position:', targetPosition);
    }
  }
  
  console.log('📍 Restoring scroll position:', targetPosition);
  fixScrollIssues();
  
  const attemptRestore = (attempt = 1) => {
    console.log(`🔄 Restore attempt ${attempt} to position:`, targetPosition);
    window.scrollTo({
      top: targetPosition,
      behavior: 'auto'
    });
    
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
  
  setTimeout(() => attemptRestore(), 10);
};

export const resetScrollPosition = () => {
  savedScrollPosition = 0;
  window.scrollTo({ top: 0, behavior: 'auto' });
};

export const debouncedFixScrollIssues = () => {
  console.log('🚫 DEBOUNCED SCROLL FIX DISABLED - was causing auto-scrolling interference');
};

export const forceScrollFix = () => {
  console.log('🚫 FORCE SCROLL FIX DISABLED - was causing auto-scrolling interference');
};