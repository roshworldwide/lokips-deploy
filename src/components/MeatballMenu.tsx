import React, { useState, useEffect, useRef } from 'react';
import { Trash2, BarChart3, Pin, MessageSquare, EyeOff, Flag, CheckCircle, Ban, VolumeX, UserPlus, UserMinus } from 'lucide-react';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface MeatballMenuProps {
  post: any;
  onClose?: () => void;
}

export function MeatballMenu({ post, onClose }: MeatballMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [showAbove, setShowAbove] = useState(false);
  const [showUserSubmenu, setShowUserSubmenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showImpressionsModal, setShowImpressionsModal] = useState(false);
  const [showReplySettingsModal, setShowReplySettingsModal] = useState(false);
  const [impressionsData, setImpressionsData] = useState<any>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  
  const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
  const isSelfPost = post.authorId === currentUser.id || post.userId === currentUser.id;
  const { deletePost: deletePostFromContext } = usePostDistribution();

  // Smooth close function
  function handleClose() {
    setIsClosing(true);
    setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
      setShowUserSubmenu(false);
    }, 150); // Match animation duration
  }

  // Calculate position when opening
  function handleOpen(e: React.MouseEvent) {
    e.stopPropagation();
    
    if (isOpen) {
      handleClose();
      return;
    }
    
    // Check if near bottom of screen
    const buttonRect = e.currentTarget.getBoundingClientRect();
    const spaceBelow = window.innerHeight - buttonRect.bottom;
    const menuHeight = isSelfPost ? 220 : 320; // Estimated menu height
    
    setShowAbove(spaceBelow < menuHeight);
    setIsOpen(true);
    setIsClosing(false);
    setShowUserSubmenu(false);
  }

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    
    function handleClickOutside(e: MouseEvent | TouchEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node) &&
          buttonRef.current && !buttonRef.current.contains(e.target as Node)) {
        handleClose();
      }
    }
    
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  // Show toast notification
  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 1500);
  }

  // Helper
  function isFollowing(userId: string) {
    const following = JSON.parse(localStorage.getItem('lokips_following') || '[]');
    return following.includes(userId);
  }

  // DELETE POST — opens an in-app confirmation dialog (instead of native confirm,
  // which is suppressed in some embedded contexts). The actual delete runs from
  // confirmDeletePost via PostDistributionContext.deletePost, which handles
  // optimistic UI removal + API call + rollback on error.
  function handleDeletePost() {
    // Open the dialog first; close the menu synchronously so we don't race the
    // 150ms close animation against the portal mount.
    setShowDeleteConfirm(true);
    setIsOpen(false);
    setIsClosing(false);
  }

  async function confirmDeletePost() {
    setShowDeleteConfirm(false);
    try {
      await deletePostFromContext(post.id);
      window.dispatchEvent(new CustomEvent('lokips-post-deleted', { detail: { postId: post.id } }));
      showToast('Post deleted');
    } catch (err) {
      console.error('[MeatballMenu] delete post failed:', err);
      showToast('Failed to delete post');
    }
  }

  // VIEW IMPRESSIONS
  function handleViewImpressions() {
    handleClose();
    
    const impressions = {
      views: Math.floor(Math.random() * 5000) + 500,
      profileVisits: Math.floor(Math.random() * 200) + 20,
      engagements: (post.likes || 0) + (post.reposts || 0) + (post.comments || 0),
      detailExpands: Math.floor(Math.random() * 300) + 50,
    };
    
    setImpressionsData(impressions);
    setShowImpressionsModal(true);
  }

  // PIN TO PROFILE
  function handlePinPost() {
    handleClose();
    
    const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
    
    // Unpin all other posts first
    allPosts.forEach((p: any) => {
      if (p.authorId === currentUser.id || p.userId === currentUser.id) {
        p.isPinned = false;
      }
    });
    
    // Pin/unpin this post
    const idx = allPosts.findIndex((p: any) => p.id === post.id);
    if (idx >= 0) {
      allPosts[idx].isPinned = !allPosts[idx].isPinned;
      const isPinned = allPosts[idx].isPinned;
      localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
      showToast(isPinned ? 'Pinned to your profile' : 'Unpinned from profile');
      window.dispatchEvent(new CustomEvent('lokips-interaction-change', { detail: { postId: post.id } }));
    }
  }

  // CHANGE WHO CAN REPLY
  function handleChangeReply() {
    handleClose();
    setShowReplySettingsModal(true);
  }

  // NOT INTERESTED
  function handleNotInterested() {
    handleClose();
    
    const notInterested = JSON.parse(localStorage.getItem('lokips_not_interested') || '[]');
    const keywords = (post.content || '').match(/#\w+/g) || [];
    notInterested.push({
      postId: post.id,
      authorId: post.authorId,
      keywords: keywords,
      timestamp: Date.now(),
    });
    localStorage.setItem('lokips_not_interested', JSON.stringify(notInterested));
    
    window.dispatchEvent(new CustomEvent('lokips-post-deleted', { detail: { postId: post.id } }));
    
    showToast('Got it. We\'ll show you less of this.');
  }

  // REPORT POST
  function handleReportPost() {
    handleClose();
    setShowReportModal(true);
  }

  // REQUEST FACT CHECK
  function handleFactCheck() {
    handleClose();
    
    const requests = JSON.parse(localStorage.getItem('lokips_fact_check_requests') || '[]');
    requests.push({
      postId: post.id,
      postContent: post.content,
      requestedBy: currentUser.id,
      requestedAt: Date.now(),
      status: 'pending',
    });
    localStorage.setItem('lokips_fact_check_requests', JSON.stringify(requests));
    
    showToast('Fact check requested. Our team will review.');
  }

  // BLOCK USER
  function handleBlockUser() {
    handleClose();
    setShowUserSubmenu(false);
    
    const blocked = JSON.parse(localStorage.getItem('lokips_blocked_users') || '[]');
    if (!blocked.includes(post.authorId)) {
      blocked.push(post.authorId);
      localStorage.setItem('lokips_blocked_users', JSON.stringify(blocked));
    }
    
    showToast(`Blocked @${post.authorHandle || post.authorUsername || 'user'}`);
  }

  // MUTE USER
  function handleMuteUser() {
    handleClose();
    setShowUserSubmenu(false);
    
    const muted = JSON.parse(localStorage.getItem('lokips_muted_users') || '[]');
    if (!muted.includes(post.authorId)) {
      muted.push(post.authorId);
      localStorage.setItem('lokips_muted_users', JSON.stringify(muted));
    }
    
    showToast(`Muted @${post.authorHandle || post.authorUsername || 'user'}`);
  }

  // FOLLOW/UNFOLLOW
  function handleToggleFollow() {
    handleClose();
    setShowUserSubmenu(false);
    
    const following = JSON.parse(localStorage.getItem('lokips_following') || '[]');
    const isCurrentlyFollowing = following.includes(post.authorId);
    
    if (isCurrentlyFollowing) {
      const updated = following.filter((id: string) => id !== post.authorId);
      localStorage.setItem('lokips_following', JSON.stringify(updated));
      showToast(`Unfollowed @${post.authorHandle || post.authorUsername || 'user'}`);
    } else {
      following.push(post.authorId);
      localStorage.setItem('lokips_following', JSON.stringify(following));
      showToast(`Following @${post.authorHandle || post.authorUsername || 'user'}`);
    }
  }

  const selfPostOptions = [
    {
      icon: Trash2,
      label: 'Delete post',
      color: '#F4212E',
      action: () => handleDeletePost(),
    },
    {
      icon: BarChart3,
      label: 'View post impressions',
      color: '#0F1419',
      action: () => handleViewImpressions(),
    },
    {
      icon: Pin,
      label: post.isPinned ? 'Unpin from profile' : 'Pin to profile',
      color: '#0F1419',
      action: () => handlePinPost(),
    },
    {
      icon: MessageSquare,
      label: 'Change who can reply',
      color: '#0F1419',
      action: () => handleChangeReply(),
    },
  ];

  const otherPostOptions = [
    {
      icon: EyeOff,
      label: 'Not interested',
      color: '#0F1419',
      action: () => handleNotInterested(),
    },
    {
      icon: Flag,
      label: 'Report post',
      color: '#0F1419',
      action: () => handleReportPost(),
    },
    {
      icon: CheckCircle,
      label: 'Request fact check',
      color: '#0F1419',
      action: () => handleFactCheck(),
    },
    {
      type: 'user-submenu',
      icon: 'chevron',
      label: `@${post.authorHandle || post.authorUsername || 'user'}`,
      color: '#0F1419',
      action: () => setShowUserSubmenu(!showUserSubmenu),
    },
  ];

  const userSubmenuOptions = [
    {
      icon: Ban,
      label: `Block @${post.authorHandle || post.authorUsername || 'user'}`,
      color: '#F4212E',
      action: () => handleBlockUser(),
    },
    {
      icon: VolumeX,
      label: `Mute @${post.authorHandle || post.authorUsername || 'user'}`,
      color: '#0F1419',
      action: () => handleMuteUser(),
    },
    {
      icon: isFollowing(post.authorId) ? UserMinus : UserPlus,
      label: isFollowing(post.authorId) 
        ? `Unfollow @${post.authorHandle || post.authorUsername || 'user'}` 
        : `Follow @${post.authorHandle || post.authorUsername || 'user'}`,
      color: '#0F1419',
      action: () => handleToggleFollow(),
    },
  ];

  return (
    <>
      <div style={{ position: 'relative' }}>
        {/* Meatball button ⋯ */}
        <button
          ref={buttonRef}
          onClick={handleOpen}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            fontSize: 18,
            color: '#536471',
            padding: '8px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'background 0.2s',
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(29,155,240,0.1)'}
          onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
        >
          ⋯
        </button>

        {/* Dropdown menu */}
        {isOpen && (
          <div
            ref={menuRef}
            className="meatball-dropdown"
            style={{
              position: 'fixed',
              [showAbove ? 'bottom' : 'top']: showAbove ? `calc(100vh - ${buttonRef.current?.getBoundingClientRect().top}px)` : `${buttonRef.current?.getBoundingClientRect().bottom}px`,
              right: `calc(100vw - ${buttonRef.current?.getBoundingClientRect().right}px)`,
              width: 280,
              background: '#FFFFFF',
              border: '1px solid #EFF3F4',
              borderRadius: 12,
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
              zIndex: 99999,
              animation: isClosing ? 'fadeOut 0.15s ease-out' : 'fadeIn 0.15s ease-out',
              overflow: 'hidden',
            }}
          >
            {(isSelfPost ? selfPostOptions : otherPostOptions).map((option: any, i) => {
              if (option.type === 'user-submenu') {
                return (
                  <div key={i}>
                    <button
                      onClick={(e) => { e.stopPropagation(); option.action(); }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        padding: '12px 16px',
                        border: 'none',
                        background: showUserSubmenu ? '#F7F9F9' : 'transparent',
                        cursor: 'pointer',
                        fontSize: 14,
                        color: option.color,
                        textAlign: 'left',
                        transition: 'background 0.1s',
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.background = '#F7F9F9'}
                      onMouseLeave={(e) => { if (!showUserSubmenu) e.currentTarget.style.background = 'transparent' }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: 15, fontWeight: 600 }}>{option.label}</span>
                      </span>
                      <span>›</span>
                    </button>
                    
                    {showUserSubmenu && (
                      <div style={{ background: '#F7F9F9' }}>
                        {userSubmenuOptions.map((sub, j) => (
                          <button
                            key={j}
                            onClick={(e) => { e.stopPropagation(); sub.action(); }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 12,
                              width: '100%',
                              padding: '10px 16px 10px 32px',
                              border: 'none',
                              background: 'transparent',
                              cursor: 'pointer',
                              fontSize: 14,
                              color: sub.color,
                              textAlign: 'left',
                              transition: 'background 0.1s',
                            }}
                            onMouseEnter={(e) => e.currentTarget.style.background = '#F0F0F0'}
                            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                          >
                            {React.createElement(sub.icon, { className: 'w-4 h-4', style: { flexShrink: 0 } })}
                            <span>{sub.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }
              
              return (
                <button
                  key={i}
                  onClick={(e) => { e.stopPropagation(); option.action(); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    width: '100%',
                    padding: '12px 16px',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    fontSize: 14,
                    color: option.color,
                    textAlign: 'left',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = '#F7F9F9'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                >
                  {React.createElement(option.icon, { className: 'w-4 h-4', style: { flexShrink: 0 } })}
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Toast notification */}
      {toast && (
        <div
          className="toast-notification"
          style={{
            position: 'fixed',
            bottom: 80,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#1D9BF0',
            color: '#FFFFFF',
            padding: '12px 20px',
            borderRadius: 9999,
            fontSize: 14,
            fontWeight: 600,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            animation: 'fadeIn 0.2s ease-out',
          }}
        >
          <span>{toast}</span>
          <button
            onClick={() => setToast(null)}
            style={{
              background: 'none',
              border: 'none',
              color: '#FFFFFF',
              cursor: 'pointer',
              fontSize: 16,
              padding: 0,
              marginLeft: 4,
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Report Modal */}
      {showReportModal && (
        <div
          onClick={() => setShowReportModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
            padding: 16,
          }}
        >
          <div
            className="report-modal"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: 16,
              maxWidth: 600,
              width: '100%',
              maxHeight: '80vh',
              overflow: 'auto',
            }}
          >
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              borderBottom: '1px solid #EFF3F4',
            }}>
              <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Report Post</h2>
              <button
                onClick={() => setShowReportModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: 18,
                  cursor: 'pointer',
                  color: '#536471',
                }}
              >
                ✕
              </button>
            </div>
            
            <div style={{ padding: '16px 20px', color: '#536471', fontSize: 14 }}>
              Help us understand the problem. What's going on with this post?
            </div>
            
            {[
              { id: 'spam', label: 'Spam', desc: "It's promoting something or is repetitive" },
              { id: 'abuse', label: 'Abuse & Harassment', desc: 'Directed hate, threats, or targeted harassment' },
              { id: 'harmful', label: 'Harmful or dangerous', desc: 'Promotes self-harm, violence, or dangerous activities' },
              { id: 'misleading', label: 'Misleading information', desc: 'False or misleading claims' },
              { id: 'privacy', label: 'Privacy violation', desc: "Shares someone's private information" },
              { id: 'ip', label: 'Intellectual property', desc: 'Copyright or trademark infringement' },
              { id: 'adult', label: 'Adult content', desc: 'Nudity or sexual content' },
              { id: 'hate', label: 'Hate speech', desc: 'Attacks based on race, religion, gender, etc.' },
              { id: 'impersonation', label: 'Impersonation', desc: 'Pretending to be someone else' },
              { id: 'other', label: 'Something else', desc: "It doesn't fit into the above categories" },
            ].map(option => (
              <button
                key={option.id}
                onClick={() => {
                  const reports = JSON.parse(localStorage.getItem('lokips_reports') || '[]');
                  reports.push({
                    postId: post.id,
                    reason: option.id,
                    reportedBy: currentUser.id,
                    reportedAt: Date.now(),
                  });
                  localStorage.setItem('lokips_reports', JSON.stringify(reports));
                  setShowReportModal(false);
                  showToast('Report submitted. We\'ll review it.');
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  padding: '14px 20px',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  textAlign: 'left',
                  borderBottom: '1px solid #EFF3F4',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = '#F7F9F9'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
              >
                <span style={{ fontSize: 15, fontWeight: 600, color: '#0F1419', marginBottom: 4 }}>
                  {option.label}
                </span>
                <span style={{ fontSize: 13, color: '#536471' }}>
                  {option.desc}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Impressions Modal */}
      {showImpressionsModal && impressionsData && (
        <div
          onClick={() => setShowImpressionsModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: 16,
              padding: 24,
              maxWidth: 400,
              width: '100%',
            }}
          >
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>Post Impressions</h2>
            
            {[
              { label: 'Impressions', value: impressionsData.views },
              { label: 'Engagements', value: impressionsData.engagements },
              { label: 'Detail expands', value: impressionsData.detailExpands },
              { label: 'Profile visits', value: impressionsData.profileVisits },
            ].map((stat, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 0',
                  borderBottom: i < 3 ? '1px solid #EFF3F4' : 'none',
                }}
              >
                <span style={{ fontSize: 15, color: '#536471' }}>
                  {stat.label}
                </span>
                <span style={{ fontSize: 18, fontWeight: 700, color: '#0F1419' }}>
                  {stat.value.toLocaleString()}
                </span>
              </div>
            ))}
            
            <button
              onClick={() => setShowImpressionsModal(false)}
              style={{
                width: '100%',
                padding: 12,
                marginTop: 16,
                borderRadius: 9999,
                background: '#0F1419',
                color: '#FFFFFF',
                fontSize: 15,
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Reply Settings Modal */}
      {showReplySettingsModal && (
        <div
          onClick={() => setShowReplySettingsModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999999,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: 16,
              padding: 24,
              maxWidth: 400,
              width: '100%',
            }}
          >
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 16 }}>Who can reply?</h2>
            
            {[
              { id: 'everyone', label: 'Everyone' },
              { id: 'following', label: 'People you follow' },
              { id: 'mentioned', label: 'Only people you mention' },
            ].map(option => (
              <button
                key={option.id}
                onClick={() => {
                  const allPosts = JSON.parse(localStorage.getItem('lokips_all_posts') || '[]');
                  const idx = allPosts.findIndex((p: any) => p.id === post.id);
                  if (idx >= 0) {
                    allPosts[idx].replyPermission = option.id;
                    localStorage.setItem('lokips_all_posts', JSON.stringify(allPosts));
                  }
                  setShowReplySettingsModal(false);
                  showToast(`Replies set to: ${option.label}`);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  width: '100%',
                  padding: 12,
                  border: 'none',
                  borderRadius: 10,
                  background: post.replyPermission === option.id ? '#F0F8FF' : 'transparent',
                  cursor: 'pointer',
                  fontSize: 15,
                  color: '#0F1419',
                  marginBottom: 4,
                  transition: 'background 0.1s',
                }}
              >
                <span style={{ flex: 1, textAlign: 'left' }}>{option.label}</span>
                {post.replyPermission === option.id && (
                  <span style={{ color: '#1D9BF0', fontWeight: 700 }}>✓</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
        
        @keyframes fadeOut {
          from { opacity: 1; transform: scale(1); }
          to { opacity: 0; transform: scale(0.95); }
        }
        
        @media (max-width: 768px) {
          .meatball-dropdown {
            width: 260px !important;
            right: 0 !important;
          }
          
          .report-modal {
            width: 100% !important;
            max-width: 100% !important;
            border-radius: 16px 16px 0 0 !important;
            position: fixed !important;
            bottom: 0 !important;
            top: auto !important;
            max-height: 80vh !important;
          }
          
          .toast-notification {
            left: 16px !important;
            right: 16px !important;
            transform: none !important;
          }
        }
      `}</style>

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this post?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. The post will be removed from your feed and from anyone who's saved or shared it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeletePost} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}