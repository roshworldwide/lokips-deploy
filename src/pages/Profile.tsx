import { track, trackOnce } from '@/lib/analytics/analytics';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useProfileData } from '@/hooks/useProfileData';
import {
  MapPin,
  Link as LinkIcon,
  CheckCircle2,
  Edit3,
  Mail,
  Plus,
  MoreHorizontal,
  Ban,
  Grid,
  MessageSquare,
  Layers,
  Heart,
  Repeat2,
  Share2,
  ExternalLink,
  ArrowLeft,
  Users,
  Crown,
  Shield,
  Bookmark,
  Building2,
  Briefcase,
  DollarSign,
  Lock,
} from 'lucide-react';
import { 
  User, 
  AITool, 
  Post, 
  formatCompactNumber, 
  getRelativeTime,
  ROUTE_PATHS, formatJoinedDate} from '@/lib/index';
import { demoUsers, demoAITools, demoPosts } from '@/data/index';
import { fetchTools, adaptApiTool } from '@/lib/api/tools';
import { AIToolCard, PostCard } from '@/components/Cards';
import { UniversalShareModal } from '@/components/UniversalShareModal';
import { VerifiedBadge, VerifySuccessAnimation, ShareProfileMenu, invalidateVerifiedCache, SubscriptionBadge, getUserSubscriptionTier, normalizeTier } from '@/components/VerifiedBadge';
import { trackProfileView } from '@/pages/EnhancedDashboard';
import { ProfessionalDetailsDropdown } from '@/components/ProfessionalDetailsDropdown';
import { useAuth } from '@/hooks/useAuth';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { useBlocks } from '@/contexts/BlocksContext';
import { apiErrorMessage } from '@/lib/apiClient';
import { useToast } from '@/hooks/use-toast';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { IMAGES } from '@/assets/images';

export default function Profile() {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const defaultTab = searchParams.get('tab') || 'posts';
  const { user: currentUser, isOwner, updateProfile } = useAuth();
  const { toast } = useToast();
  const {
    getAllLikedItems,
    getAllSavedItems,
    getAllRepostedItems,
    getSavedCount
  } = useUserInteractions();

  // ── API-backed profile + posts + follow state ──────────────────────────────
  const {
    profileUser,
    profileLoading,
    profileError,
    hasBlockedYou,
    isLocked,
    posts: apiPosts,
    postsLoading,
    hasMorePosts,
    loadMorePosts,
    isFollowing,
    followersCount,
    handleFollow,
    followPending,
  } = useProfileData(username, currentUser);

  // profile_viewed — once per profile, not once per re-render.
  useEffect(() => {
    if (!profileUser?.id) return;
    trackOnce('profile_viewed', profileUser.id, {
      self: profileUser.id === currentUser?.id,
      viewed_user_id: profileUser.id,
    });
  }, [profileUser?.id, currentUser?.id]);

  // Local state for real-time updates
  const [likedItems, setLikedItems] = useState(getAllLikedItems());
  const [savedItems, setSavedItems] = useState(getAllSavedItems());
  const [repostedItems, setRepostedItems] = useState(getAllRepostedItems());
  const { posts: contextPosts } = usePostDistribution();
  // Edit profile navigates to page now — no modal state needed
  const [showProfileOptions, setShowProfileOptions] = useState(false);
  // Shared block state: flips Block↔Unblock everywhere INSTANTLY and drives
  // the "You have blocked @user" banner over the profile's content sections.
  const { isBlocked: isBlockedByMe, block: blockUser, unblock: unblockUser } = useBlocks();
  const [showShareModal, setShowShareModal] = useState(false);
  const [showVerifySuccess, setShowVerifySuccess] = useState(false);
  const [verifiedState, setVerifiedState] = useState(() => {
    try {
      const cu = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
      return cu.isVerified === true;
    } catch { return false; }
  });
  
  
  // Handle verification
  const handleVerify = () => {
    const cu = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
    const updatedUser = { ...cu, isVerified: true, verifiedAt: Date.now() };
    localStorage.setItem('lokips_current_user', JSON.stringify(updatedUser));
    const users = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
    const idx = users.findIndex((u: any) => u.id === cu.id);
    if (idx >= 0) {
      users[idx].isVerified = true;
      users[idx].verifiedAt = Date.now();
      localStorage.setItem('lokips_all_users', JSON.stringify(users));
    }
    invalidateVerifiedCache();
    setVerifiedState(true);
    setShowVerifySuccess(true);
  };

  // Handle share profile functionality
  const handleShareProfile = async () => {
    const profileUrl = `${window.location.origin}/profile/${profileUser?.username}`;
    const shareData = {
      title: `${profileUser?.name} - Lokips Profile`,
      text: `Check out ${profileUser?.name}'s profile on Lokips`,
      url: profileUrl
    };
    
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        track('share_external', { dest: 'web_share_api' });
      } catch (error) {
        console.log('Share cancelled');
      }
    } else {
      // Fallback: copy to clipboard
      try {
        await navigator.clipboard.writeText(profileUrl);
        alert('Profile link copied to clipboard!');
      } catch (error) {
        console.error('Failed to copy link');
      }
    }
    setShowProfileOptions(false);
  };
  
  // Close dropdown when clicking outside
  const dropdownRef = useRef<HTMLDivElement>(null);
  
  // Listen for real-time interaction updates
  useEffect(() => {
    const handleInteractionsChange = () => {
      console.log('🔄 Profile: Updating interactions due to change');
      setLikedItems(getAllLikedItems());
      setSavedItems(getAllSavedItems());
      setRepostedItems(getAllRepostedItems());
    };

    // Listen for custom event from UserInteractionsContext
    window.addEventListener('userInteractionsChanged', handleInteractionsChange);
    
    // Initial load
    handleInteractionsChange();

    return () => {
      window.removeEventListener('userInteractionsChanged', handleInteractionsChange);
    };
  }, [getAllLikedItems, getAllSavedItems, getAllRepostedItems]);
  
  // Force re-render when profile is updated
  const [, forceUpdate] = useState({});
  const [toolsKey, setToolsKey] = useState(0);
  useEffect(() => {
    const handleStorageChange = () => {
      console.log('🔄 Profile: localStorage changed, forcing re-render');
      forceUpdate({});
      setToolsKey(k => k + 1);
    };

    const handlePostsChange = () => {
      console.log('🔄 Profile: Posts changed (likes/reposts), forcing re-render');
      forceUpdate({});
    };
    
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('lokips-posts-changed', handlePostsChange);
    // Reload when a tool is deleted or updated from ManageProjects
    window.addEventListener('tool-deleted', handleStorageChange);
    window.addEventListener('tool-updated', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('lokips-posts-changed', handlePostsChange);
      window.removeEventListener('tool-deleted', handleStorageChange);
      window.removeEventListener('tool-updated', handleStorageChange);
    };
  }, []);
  
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowProfileOptions(false);
      }
    };
    
    if (showProfileOptions) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showProfileOptions]);
  

  // The profile user's tools come from the backend now (the owner sees their
  // drafts too; visitors see only published ones — enforced server-side).
  const [apiUserTools, setApiUserTools] = useState<any[]>([]);
  useEffect(() => {
    if (!profileUser?.id) { setApiUserTools([]); return; }
    let cancelled = false;
    fetchTools({ ownerId: profileUser.id })
      .then((ts) => {
        if (cancelled) return;
        setApiUserTools(
          ts.map((t) => ({ ...adaptApiTool(t), isPublished: t.isPublished, listingType: t.isPublished ? 'live' : 'offline' })),
        );
      })
      .catch(() => { if (!cancelled) setApiUserTools([]); });
    return () => { cancelled = true; };
  }, [profileUser, toolsKey]);

  // Live tools (Web Network): demo tools for this user + published API tools.
  const userLiveTools = useMemo(() => {
    const demo = demoAITools.filter(t =>
      (t.sellerId === profileUser?.id || t.publisherId === profileUser?.id) &&
      (t.listingType === 'live' || !t.listingType),
    );
    return [...demo, ...apiUserTools.filter((t) => t.isPublished)];
  }, [profileUser, apiUserTools]);

  // Offline (private) tools: unpublished API tools.
  const userOfflineTools = useMemo(() => apiUserTools.filter((t) => !t.isPublished), [apiUserTools]);

  // Combined for backward compatibility
  const userTools = useMemo(() => [...userLiveTools, ...userOfflineTools], [userLiveTools, userOfflineTools]);

  // Posts come from the API hook (cursor-paginated). Hide thread continuation
  // posts so a thread shows up as a single entry (its head) on the profile,
  // matching how the social feed renders threads.
  // The profile's own posts, with the PINNED post (if any) lifted to the top
  // and flagged so the card can show the 📌 marker. One pin per profile —
  // `pinnedPostId` lives on the user row.
  const pinnedPostId = (profileUser as { pinnedPostId?: string | null } | null)?.pinnedPostId ?? null;
  const userPosts = (() => {
    const base = apiPosts.filter((p: any) => !p.threadId || p.isThreadHead);
    if (!pinnedPostId) return base;
    const idx = base.findIndex((p: any) => p.id === pinnedPostId);
    if (idx < 0) return base;
    const pinned = { ...(base[idx] as any), isPinned: true };
    return [pinned, ...base.slice(0, idx), ...base.slice(idx + 1)];
  })();

  // Load jobs posted by this user/company from localStorage
  const userJobs = useMemo(() => {
    if (!profileUser?.id) return [];
    try {
      const allJobs = JSON.parse(localStorage.getItem('lokips_jobs') || '[]');
      return allJobs
        .filter((j: any) => j.publisherId === profileUser.id)
        .sort((a: any, b: any) => {
          // Hot jobs first, then by date
          if (b.isHotJob && !a.isHotJob) return 1;
          if (a.isHotJob && !b.isHotJob) return -1;
          return b.createdAt - a.createdAt;
        });
    } catch { return []; }
  }, [profileUser?.id, toolsKey]);


  // Bug 3 fix: Track profile view in dedicated useEffect with 1-hour cooldown
  useEffect(() => {
    if (!profileUser?.id) return;
    const cu = (() => { try { return JSON.parse(localStorage.getItem('lokips_current_user') || '{}'); } catch { return {}; } })();
    // Only track views of OTHER people's profiles
    if (!cu.id || cu.id === profileUser.id) return;
    trackProfileView(profileUser.id);
    console.log('👁️ Profile view tracked:', { viewer: cu.username, viewed: profileUser.username });
  }, [profileUser?.id]);

  if (profileLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="mt-4 text-muted-foreground">Loading profile...</p>
      </div>
    );
  }

  if (profileError || !profileUser) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <h2 className="text-2xl font-bold mb-2">User not found</h2>
        <p className="text-muted-foreground mb-6">
          {profileError || `The account @${username} does not exist in the Lokips network.`}
        </p>
        <Button onClick={() => navigate(ROUTE_PATHS.HOME)}>Return Home</Button>
      </div>
    );
  }

  // Blocked by this account: the API only sends an id/name/username stub, so
  // show the notice and nothing else — no posts, tabs, stats or actions.
  if (hasBlockedYou) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <Lock className="w-12 h-12 mb-4 text-muted-foreground/40" />
        <h2 className="text-xl font-semibold mb-6">
          @{profileUser.username || username} has blocked you
        </h2>
        <Button variant="outline" onClick={() => navigate(-1)}>Go back</Button>
      </div>
    );
  }

  const isMe = isOwner(profileUser.id);

  return (
    <div className="max-w-[1400px] mx-auto w-full px-4 sm:px-6 lg:px-8">
      {/* Back Button */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-sm border-b border-border/50 px-4 py-3 mb-4">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span className="font-medium">Back</span>
        </button>
      </div>
      
      {/* Cover Image */}
      <div className="relative h-32 sm:h-48 md:h-64 w-full bg-gradient-to-r from-primary/20 via-primary/10 to-accent/20 overflow-hidden profile-banner">
        {profileUser.banner ? (
          <img 
            src={profileUser.banner} 
            className="w-full h-full object-cover"
            alt="Profile Cover"
          />
        ) : (
          <img 
            src={IMAGES.HERO_BG_4} 
            className="w-full h-full object-cover opacity-40 mix-blend-overlay"
            alt="Profile Cover"
          />
        )}
      </div>

      {/* Profile Header */}
      <div className="px-4 md:px-6 -mt-12 sm:-mt-16 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="relative">
            <ProfileAvatar
              src={profileUser.avatar}
              alt={profileUser.name}
              fallback={profileUser.name}
              className="w-24 h-24 sm:w-32 sm:h-32 md:w-40 md:h-40 border-4 border-background shadow-xl rounded-2xl profile-avatar"
              isHiring={(profileUser as any).isHiring || false}
              openToWork={(profileUser as any).openToWork || false}
              showOutline={true}
            />
            {(profileUser.isVerified || verifiedState) && (
              <div className="absolute bottom-2 right-2 bg-background rounded-full p-1">
                <VerifiedBadge size={24} userType={profileUser.type} />
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 sm:gap-3 pb-2 mt-2 sm:mt-0">
            {isMe ? (
              <Button
                variant="outline"
                className="rounded-full gap-2"
                onClick={() => navigate('/edit-profile', { replace: true })}
              >
                <Edit3 className="w-4 h-4" /> Edit Profile
              </Button>
            ) : (
              <>
                <Button
                  className={`rounded-full px-6 font-semibold ${
                    isFollowing ? 'bg-muted text-foreground hover:bg-destructive hover:text-destructive-foreground' : ''
                  }`}
                  variant={isFollowing ? 'outline' : 'default'}
                  onClick={handleFollow}
                  disabled={followPending}
                >
                  {followPending ? <Loader2 className="w-4 h-4 animate-spin" /> : isFollowing ? 'Following' : 'Follow'}
                </Button>
                <Button variant="outline" className="rounded-full" onClick={() => navigate(`${ROUTE_PATHS.MESSAGES}?user=${profileUser.id}&name=${encodeURIComponent(profileUser.name)}&username=${profileUser.username}&avatar=${encodeURIComponent(profileUser.avatar || '')}`)}>
                  <Mail className="w-4 h-4 mr-2" /> Message
                </Button>
              </>
            )}
            <div className="relative" ref={dropdownRef}>
              <Button 
                variant="outline" 
                size="icon" 
                className="rounded-full"
                onClick={() => setShowProfileOptions(!showProfileOptions)}
              >
                <MoreHorizontal className="w-4 h-4" />
              </Button>
              
              {/* Profile Options Dropdown */}
              {showProfileOptions && (
                <div className="absolute top-12 right-0 z-50 bg-background border border-border rounded-lg shadow-lg py-2 min-w-48">
                  <button
                    onClick={() => {
                      setShowShareModal(true);
                      setShowProfileOptions(false);
                    }}
                    className="w-full px-4 py-2 text-left hover:bg-muted transition-colors flex items-center gap-2"
                  >
                    <Share2 className="w-4 h-4" />
                    Share Profile
                  </button>
                  {/* Block — only on someone else's profile. Blocking is
                      immediate and mutual for visibility. */}
                  {!isMe && (
                    isBlockedByMe(profileUser.id) ? (
                      <button
                        onClick={async () => {
                          setShowProfileOptions(false);
                          const ok = await unblockUser(profileUser.id);
                          toast(ok
                            ? { title: `Unblocked @${profileUser.username}` }
                            : { title: 'Could not unblock', variant: 'destructive' });
                        }}
                        className="w-full px-4 py-2 text-left hover:bg-muted transition-colors flex items-center gap-2 text-red-600"
                      >
                        <Ban className="w-4 h-4" />
                        Unblock @{profileUser.username}
                      </button>
                    ) : (
                      <button
                        onClick={async () => {
                          setShowProfileOptions(false);
                          if (!window.confirm(`Block @${profileUser.username}? They won't be able to message you or see your posts.`)) return;
                          const ok = await blockUser({
                            id: profileUser.id,
                            name: profileUser.name,
                            username: profileUser.username,
                            avatar: profileUser.avatar ?? null,
                          });
                          toast(ok
                            ? { title: `Blocked @${profileUser.username}`, description: 'They can no longer message you or see your content.' }
                            : { title: 'Could not block', variant: 'destructive' });
                        }}
                        className="w-full px-4 py-2 text-left hover:bg-muted transition-colors flex items-center gap-2 text-red-600"
                      >
                        <Ban className="w-4 h-4" />
                        Block @{profileUser.username}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Profile Info */}
        <div className="mt-4 space-y-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2 flex-wrap">
              <span style={{ whiteSpace: 'pre' }}>{profileUser.name}</span>
              {profileUser.type === 'company' && <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">Organization</Badge>}
              {(() => { const t = normalizeTier((profileUser as any).subscriptionTier) ?? getUserSubscriptionTier(profileUser.id); return t ? <SubscriptionBadge tier={t} size={40} /> : null; })()}
              {(profileUser.isVerified || verifiedState) && <VerifiedBadge size={22} userType={profileUser.type} />}
              {isMe && !(profileUser.isVerified || verifiedState) && (
                <button
                  onClick={handleVerify}
                  style={{
                    padding: '3px 10px', borderRadius: 9999, fontSize: 12, fontWeight: 600,
                    background: '#FFFFFF', color: '#1D9BF0', border: '1px solid #1D9BF0',
                    cursor: 'pointer', marginLeft: 4, transition: 'all 0.2s',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#1D9BF0'; e.currentTarget.style.color = '#FFFFFF'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = '#FFFFFF'; e.currentTarget.style.color = '#1D9BF0'; }}
                >
                  Verify
                </button>
              )}
              {(profileUser as any).openToWork && (
                <span className="px-2 py-1 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs font-semibold flex items-center gap-1">
                  🟢 Open to Work
                </span>
              )}
              {(profileUser as any).isHiring && (
                <span className="px-2 py-1 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 text-xs font-semibold flex items-center gap-1">
                  🟣 Hiring
                </span>
              )}
            </h1>
            <p className="text-muted-foreground">@{profileUser.username}</p>
            {profileUser.type === 'company' && (profileUser as any).tagline && (
              <p className="text-lg font-medium text-foreground/80 mt-2">{(profileUser as any).tagline}</p>
            )}
          </div>

          {/* Only show bio for non-company profiles */}
          {profileUser.type !== 'company' && (
            <p className="text-foreground/90 max-w-2xl leading-relaxed whitespace-pre-wrap">
              {profileUser.bio}
            </p>
          )}

          {/* Company-specific information - Show at top like LinkedIn */}
          {profileUser.type === 'company' && (
            <div className="bg-muted/30 rounded-lg p-4 space-y-3 border border-border">
              <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Company Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                {(profileUser as any).industry && (
                  <div>
                    <span className="text-muted-foreground">Industry:</span>
                    <span className="ml-2 font-medium">{(profileUser as any).industry}</span>
                  </div>
                )}
                {(profileUser as any).companySize && (
                  <div>
                    <span className="text-muted-foreground">Company Size:</span>
                    <span className="ml-2 font-medium">{(profileUser as any).companySize}</span>
                  </div>
                )}
                {(profileUser as any).country && (
                  <div>
                    <span className="text-muted-foreground">Location:</span>
                    <span className="ml-2 font-medium">{(profileUser as any).city}, {(profileUser as any).country}</span>
                  </div>
                )}
                {(profileUser as any).phone && (
                  <div>
                    <span className="text-muted-foreground">Phone:</span>
                    <span className="ml-2 font-medium">{(profileUser as any).phone}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-y-2 gap-x-6 text-sm text-muted-foreground">
            {profileUser.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4" /> {profileUser.location}
              </span>
            )}
            {(profileUser as any).currentRole && (
              <span className="flex items-center gap-1.5">
                💼 {(profileUser as any).currentRole}{(profileUser as any).professionalCompany ? ` at ${(profileUser as any).professionalCompany}` : (profileUser.company ? ` at ${profileUser.company}` : '')}
              </span>
            )}
            {profileUser.company && !(profileUser as any).currentRole && (
              <span className="flex items-center gap-1.5">
                <Shield className="w-4 h-4" /> {profileUser.company}
                {profileUser.companyLink && (
                  <a 
                    href={profileUser.companyLink} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="text-primary hover:underline ml-1"
                  >
                    <ExternalLink className="w-3 h-3 inline" />
                  </a>
                )}
              </span>
            )}
            {(profileUser.website || (profileUser as any).website) && (
              <a 
                href={(profileUser.website || (profileUser as any).website)!} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="flex items-center gap-1.5 text-primary hover:underline"
              >
                <LinkIcon className="w-4 h-4" /> {((profileUser.website || (profileUser as any).website) || '').replace(/(https?:\/\/)/, '')}
              </a>
            )}
            {/* The company's PUBLISHED contact address, not the account login
                email — the API stopped exposing that on public profiles. */}
            {(profileUser as any).contactEmail && profileUser.type === 'company' && (
              <a 
                href={`mailto:${(profileUser as any).contactEmail}`}
                className="flex items-center gap-1.5 text-primary hover:underline"
              >
                <Mail className="w-4 h-4" /> {(profileUser as any).contactEmail}
              </a>
            )}
            <span className="flex items-center gap-1.5">
              Joined {formatJoinedDate(profileUser.joinedDate || (profileUser as any).createdAt)}
            </span>
          </div>

          <div className="flex gap-6 py-2 border-b border-border">
            <button 
              onClick={() => navigate(`/profile/${profileUser.username}/followers-following?tab=followers`)}
              className="flex gap-1.5 hover:underline cursor-pointer"
            >
              <span className="font-bold">{formatCompactNumber(followersCount)}</span>
              <span className="text-muted-foreground">Followers</span>
            </button>
            <button
              onClick={() => navigate(`/profile/${profileUser.username}/followers-following?tab=following`)}
              className="flex gap-1.5 hover:underline cursor-pointer"
            >
              <span className="font-bold">{formatCompactNumber(profileUser.following ?? 0)}</span>
              <span className="text-muted-foreground">Following</span>
            </button>
          </div>
        </div>
      </div>

      {/* Professional Details Dropdown - Only for individual users, not companies */}
      {profileUser.type !== 'company' && <ProfessionalDetailsDropdown user={profileUser} />}

      {/* Profile Content Tabs */}
      <div className="mt-2">
        <Tabs defaultValue={defaultTab} className="w-full">
          <TabsList className="w-full justify-start rounded-none border-b bg-transparent h-auto p-0 overflow-x-auto profile-tabs">
            <TabsTrigger 
              value="posts" 
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-3 md:px-6 py-4 flex-shrink-0"
            >
              <MessageSquare className="w-4 h-4 mr-1 md:mr-2" /> 
              <span className="text-sm md:text-base">Posts</span>
            </TabsTrigger>
            <TabsTrigger 
              value="tools" 
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-3 md:px-6 py-4 flex-shrink-0"
            >
              <Layers className="w-4 h-4 mr-1 md:mr-2" /> 
              <span className="text-sm md:text-base">Projects</span>
            </TabsTrigger>
            <TabsTrigger 
              value="reposts" 
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-3 md:px-6 py-4 flex-shrink-0"
            >
              <Repeat2 className="w-4 h-4 mr-1 md:mr-2" /> 
              <span className="text-sm md:text-base">Reposts</span>
            </TabsTrigger>

            <TabsTrigger 
              value="clubs" 
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-3 md:px-6 py-4 flex-shrink-0"
            >
              <Users className="w-4 h-4 mr-1 md:mr-2" /> 
              <span className="text-sm md:text-base">Clubs</span>
            </TabsTrigger>

            {/* Work tab - Only for company profiles (individuals can't post jobs) */}
            {profileUser.type === 'company' && (
            <TabsTrigger
              value="work"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-3 md:px-6 py-4 flex-shrink-0"
            >
              <Briefcase className="w-4 h-4 mr-1 md:mr-2" />
              <span className="text-sm md:text-base">Work</span>
              {userJobs.length > 0 && (
                <span className="ml-1.5 text-xs bg-primary/15 text-primary rounded-full px-1.5 py-0.5 font-semibold">{userJobs.length}</span>
              )}
            </TabsTrigger>
            )}

            {/* About Us tab - Only for company profiles */}
            {profileUser.type === 'company' && (
              <TabsTrigger
                value="about"
                className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-3 md:px-6 py-4 flex-shrink-0"
              >
                <Building2 className="w-4 h-4 mr-1 md:mr-2" />
                <span className="text-sm md:text-base">About Us</span>
              </TabsTrigger>
            )}
          </TabsList>

          <div className="py-6 px-4 md:px-0">
            {/* Viewer has blocked this account: every content section collapses
                to this banner. The red Unblock lands on Settings & Privacy →
                Blocked accounts, where unblocking updates instantly. */}
            {!isMe && isBlockedByMe(profileUser.id) && (
              <div className="py-16 text-center border rounded-xl bg-muted/20 max-w-2xl">
                <Ban className="w-12 h-12 mx-auto mb-4 text-red-500/60" />
                <h3 className="text-lg font-semibold mb-2">You have blocked @{profileUser.username}</h3>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">
                  Their posts, tools, clubs and reposts are hidden while they're blocked.
                </p>
                <button
                  onClick={() => navigate('/settings?section=privacy')}
                  className="px-5 py-2 rounded-full border border-red-500 text-red-600 font-semibold text-sm hover:bg-red-500/10 transition-colors"
                >
                  Unblock
                </button>
              </div>
            )}
            {(isMe || !isBlockedByMe(profileUser.id)) && (<>
            <TabsContent value="posts" className="m-0">
              <div className="space-y-4 max-w-2xl">
                {/* `isLocked` is the server's verdict (private + viewer doesn't
                    follow); the local check covers the pre-fetch/self cases. */}
                {(isLocked || ((profileUser as any).isPrivate && !isMe && !isFollowing)) ? (
                  <div className="py-16 text-center border rounded-xl bg-muted/20">
                    <Lock className="w-12 h-12 mx-auto mb-4 text-muted-foreground/40" />
                    <h3 className="text-lg font-semibold mb-2">This account is private</h3>
                    <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                      Follow @{profileUser.username} to see their posts.
                    </p>
                  </div>
                ) : postsLoading && userPosts.length === 0 ? (
                  <div className="py-12 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  </div>
                ) : userPosts.length > 0 ? (
                  <>
                    {userPosts.map(post => (
                      <PostCard key={post.id} post={post} onPostClick={() => {
                        sessionStorage.setItem('lokips_post_source', 'profile');
                        sessionStorage.setItem('lokips_post_source_url', window.location.hash.replace(/^#/, '') || window.location.pathname);
                        sessionStorage.setItem('lokips_scroll_before_post', (window.scrollY || document.documentElement.scrollTop || 0).toString());
                        navigate(`${ROUTE_PATHS.SOCIAL}?post=${post.id}`);
                      }} />
                    ))}
                    {hasMorePosts && (
                      <div className="flex justify-center pt-2 pb-4">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={loadMorePosts}
                          disabled={postsLoading}
                        >
                          {postsLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                          Load more posts
                        </Button>
                      </div>
                    )}
                    {!hasMorePosts && userPosts.length > 0 && (
                      <p className="text-center text-xs text-muted-foreground py-4">All posts loaded</p>
                    )}
                  </>
                ) : (
                  <div className="py-12 text-center border rounded-xl bg-muted/20">
                    <MessageSquare className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground">No posts yet.</p>
                    {/* Open the composer directly — navigating to the feed did
                        nothing visible, which read as a dead button. */}
                    {isMe && <Button variant="link" onClick={() => navigate(ROUTE_PATHS.MOBILE_CREATE_POST)}>Create your first post</Button>}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="tools" className="m-0">
              {/* Manage Projects Button - Only for profile owner - Blue rounded style */}
              {isMe && (
                <div className="mb-4 flex justify-end">
                  <Button 
                    onClick={() => navigate(ROUTE_PATHS.MANAGE_PROJECTS)}
                    className="bg-primary hover:bg-primary/90 text-white rounded-full px-6 py-2.5 flex items-center gap-2 shadow-sm hover:shadow-md transition-all"
                  >
                    <Grid className="w-4 h-4" />
                    <span className="font-medium">Manage Projects</span>
                  </Button>
                </div>
              )}

              {/* Sub-tabs for Live/Offline */}
              <Tabs defaultValue="live" className="w-full">
                <TabsList className="w-full grid grid-cols-2 mb-4 h-auto">
                  <TabsTrigger value="live" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm py-2">
                    <ExternalLink className="w-4 h-4" />
                    Web Network ({userLiveTools.length})
                  </TabsTrigger>
                  <TabsTrigger value="offline" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm py-2">
                    <Shield className="w-4 h-4" />
                    Offline ({userOfflineTools.length})
                  </TabsTrigger>
                </TabsList>

                {/* Live Tools Tab */}
                <TabsContent value="live" className="m-0">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {userLiveTools.length > 0 ? (
                      userLiveTools.map(tool => (
                        <AIToolCard key={tool.id} tool={tool} />
                      ))
                    ) : (
                      <div className="col-span-full py-12 text-center border rounded-xl bg-muted/20">
                        <ExternalLink className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                        <p className="text-muted-foreground">No live tools on Web Network yet.</p>
                        {isMe && <Button variant="link" onClick={() => navigate(ROUTE_PATHS.PUBLISH)}>Publish your first tool</Button>}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* Offline Tools Tab */}
                <TabsContent value="offline" className="m-0">
                  {/* Privacy Check - Only followers or owner can see */}
                  {!isMe && !isFollowing ? (
                    <div className="py-12 text-center border rounded-xl bg-muted/20">
                      <Shield className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                      <p className="text-lg font-semibold mb-2">Projects are private</p>
                      <p className="text-muted-foreground mb-4">
                        Follow @{profileUser?.username} to see their projects and request collaboration
                      </p>
                      <Button 
                        onClick={handleFollow}
                        variant="default"
                      >
                        Follow
                      </Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {userOfflineTools.length > 0 ? (
                        userOfflineTools.map((tool: any) => (
                          <AIToolCard key={tool.id} tool={tool} />
                        ))
                      ) : (
                        <div className="col-span-full py-12 text-center border rounded-xl bg-muted/20">
                          <Shield className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                          <p className="text-muted-foreground">No offline projects yet.</p>
                          {isMe && <Button variant="link" onClick={() => navigate(ROUTE_PATHS.PUBLISH)}>Create your first private project</Button>}
                        </div>
                      )}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </TabsContent>

            <TabsContent value="reposts" className="m-0">
              <div className="space-y-4">
                {repostedItems.map(item => (
                  item.itemType === 'post' ? (
                    <PostCard key={item.id} post={item} onPostClick={() => navigate(`${ROUTE_PATHS.SOCIAL}?post=${item.id}`)} />
                  ) : (
                    <AIToolCard key={item.id} tool={item} />
                  )
                ))}
                {repostedItems.length === 0 && (
                  <div className="py-12 text-center border rounded-xl bg-muted/20">
                    <Repeat2 className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground">No reposts yet.</p>
                  </div>
                )}
              </div>
            </TabsContent>

            
            <TabsContent value="clubs" className="m-0">
              <div className="space-y-4 max-w-2xl">
                {/* Load user clubs from both default data and localStorage */}
                {(() => {
                  // Get default clubs from mock data
                  const defaultClubs = [
                    {
                      id: 'ai-innovators',
                      name: 'AI Innovators Hub',
                      description: 'Connect with AI researchers, developers, and enthusiasts.',
                      category: 'Technology',
                      memberCount: 12500,
                      avatar: IMAGES.TECH_CLUB_1,
                      ownerId: 'u1',
                      adminIds: ['u1'],
                      isVerified: true
                    },
                    {
                      id: 'startup-founders',
                      name: 'Startup Founders Network',
                      description: 'A community for entrepreneurs and startup founders.',
                      category: 'Business',
                      memberCount: 8900,
                      avatar: IMAGES.STARTUP_CLUB_1,
                      ownerId: 'u2',
                      adminIds: ['u2'],
                      isVerified: true
                    },
                    {
                      id: 'design-collective',
                      name: 'Design Collective',
                      description: 'Creative professionals sharing design inspiration.',
                      category: 'Art',
                      memberCount: 15600,
                      avatar: IMAGES.DESIGN_CLUB_1,
                      ownerId: 'u3',
                      adminIds: ['u3'],
                      isVerified: false
                    }
                  ];

                  // Get user-created clubs from localStorage
                  const storedClubs = localStorage.getItem('lokips_clubs');
                  const createdClubs = storedClubs ? JSON.parse(storedClubs) : [];

                  // Combine both sources
                  const allClubs = [...createdClubs, ...defaultClubs];

                  // Remove duplicates by ID
                  const uniqueClubs: any[] = [];
                  const seenIds = new Set();
                  for (const club of allClubs) {
                    if (!seenIds.has(club.id)) {
                      seenIds.add(club.id);
                      uniqueClubs.push(club);
                    }
                  }

                  // Get current user ID
                  const currentUserId = currentUser?.id || 'u1';

                  // Get membership data from localStorage
                  const membershipData = JSON.parse(localStorage.getItem('lokips_club_memberships') || '{}');

                  // Filter to only clubs the user is a member of OR owns
                  const userClubs = uniqueClubs.filter(club => {
                    // User is the owner/creator
                    if (club.ownerId === currentUserId) return true;
                    if ((club as any).createdBy === currentUserId) return true;
                    
                    // User is in the members list
                    if (club.members && club.members.includes(currentUserId)) return true;
                    
                    // User is in adminIds
                    if (club.adminIds && club.adminIds.includes(currentUserId)) return true;
                    
                    // Check localStorage membership data
                    if (membershipData[club.id] === true) return true;
                    if (membershipData[club.id] === 'joined') return true;
                    
                    return false;
                  });

                  // Function to get club role
                  const getClubRole = (club: any) => {
                    if (club.ownerId === currentUserId || (club as any).createdBy === currentUserId) {
                      return 'Admin';  // Changed from 'Owner' to 'Admin'
                    }
                    if (club.adminIds && club.adminIds.includes(currentUserId)) {
                      return 'Admin';
                    }
                    if (club.admins && club.admins.some((admin: any) => admin.id === currentUserId)) {
                      return 'Admin';
                    }
                    return 'Member';
                  };

                  return userClubs.map((club) => {
                    const role = getClubRole(club);
                    return (
                      <div
                        key={club.id}
                        className="border border-border rounded-2xl p-4 hover:bg-muted/30 transition-colors cursor-pointer"
                        onClick={() => navigate(`/club/${club.id}`)}
                      >
                        <div className="flex items-start gap-4">
                          {/* Club Avatar */}
                          <Avatar className="w-12 h-12 flex-shrink-0">
                            <AvatarImage src={club.avatar} />
                            <AvatarFallback className="text-sm font-bold">
                              {club.name.split(' ').map((word: string) => word[0]).join('').slice(0, 2)}
                            </AvatarFallback>
                          </Avatar>

                          {/* Club Info */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <h3 className="font-bold text-base truncate">{club.name}</h3>
                              {club.isVerified && (
                                <Crown className="w-4 h-4 text-primary flex-shrink-0" />
                              )}
                              <Badge 
                                variant={role === 'Admin' ? 'default' : 'secondary'} 
                                className="text-xs flex-shrink-0"
                              >
                                {role === 'Admin' ? (
                                  <>
                                    <Shield className="w-3 h-3 mr-1" />
                                    Admin
                                  </>
                                ) : (
                                  'Member'
                                )}
                              </Badge>
                            </div>
                            
                            <div className="flex items-center gap-3 mb-2 text-sm text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Users className="w-4 h-4" />
                                {club.memberCount >= 1000 ? `${(club.memberCount / 1000).toFixed(1)}K` : club.memberCount} Members
                              </span>
                              <Badge variant="outline" className="text-xs">
                                {club.category}
                              </Badge>
                            </div>

                            <p className="text-sm text-muted-foreground line-clamp-2">
                              {club.description}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
                
                {/* Empty state if no clubs */}
                {false && (
                  <div className="py-12 text-center border rounded-xl bg-muted/20">
                    <Users className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground mb-2">No clubs joined yet.</p>
                    <Button 
                      variant="outline" 
                      onClick={() => navigate('/clubs')}
                      className="rounded-full"
                    >
                      Discover Clubs
                    </Button>
                  </div>
                )}
              </div>
            </TabsContent>

            {/* Work Tab — shows jobs posted by this user/company. Company only. */}
            {profileUser.type === 'company' && (
            <TabsContent value="work" className="m-0">
              <div className="space-y-4 max-w-2xl">
                {userJobs.length > 0 ? (
                  userJobs.map((job: any) => {
                    const timeAgo = (ts: number) => {
                      const s = Math.floor((Date.now() - ts) / 1000);
                      if (s < 60) return 'Just now';
                      if (s < 3600) return `${Math.floor(s / 60)}m ago`;
                      if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
                      return `${Math.floor(s / 86400)}d ago`;
                    };
                    const getInitials = (name: string) => name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
                    const isOwnerJob = job.publisherId === currentUser?.id;

                    return (
                      <div
                        key={job.id}
                        onClick={() => navigate(`/work?openJob=${job.id}&fromProfile=${profileUser.username || username}`)}
                        className={`border rounded-2xl p-5 cursor-pointer hover:shadow-md transition-shadow ${job.isHotJob ? 'border-orange-400 bg-orange-50/20 dark:bg-orange-950/10' : 'border-border'}`}
                      >
                        {/* HOT badge */}
                        {job.isHotJob && (
                          <div style={{ marginBottom: 8 }}>
                            <span style={{
                              display: 'inline-flex', alignItems: 'center', gap: 4,
                              padding: '3px 10px', borderRadius: 999,
                              background: 'linear-gradient(135deg, #FF6B35, #ef4444)',
                              color: '#fff', fontSize: 11, fontWeight: 800, letterSpacing: '0.05em',
                            }}>
                              🔥 HOT JOB
                            </span>
                          </div>
                        )}

                        {/* Header */}
                        <div className="flex items-start gap-3 mb-3">
                          <div className="w-11 h-11 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-semibold flex-shrink-0">
                            {job.companyLogo
                              ? <img src={job.companyLogo} alt={job.company} className="w-full h-full rounded-lg object-cover" />
                              : getInitials(job.company)
                            }
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 text-sm flex-wrap">
                              <span className="font-semibold truncate">{job.publisherName}</span>
                              <span className="text-muted-foreground">·</span>
                              <span className="text-muted-foreground">@{job.companyHandle}</span>
                              <span className="text-muted-foreground">·</span>
                              <span className="text-muted-foreground">{timeAgo(job.createdAt)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Title */}
                        <h3 className="text-lg font-bold mb-1">{job.title}</h3>

                        {/* Description preview */}
                        <p className="text-muted-foreground text-sm mb-3 line-clamp-2">{job.description}</p>

                        {/* Meta */}
                        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mb-3">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-4 h-4" />
                            {job.mode}{job.location ? ` · ${job.location}` : ''}
                          </span>
                          {job.type && (
                            <span className="flex items-center gap-1">
                              <Briefcase className="w-4 h-4" />
                              {job.type}
                            </span>
                          )}
                          {job.salary && (
                            <span className="flex items-center gap-1">
                              <DollarSign className="w-4 h-4" />
                              {job.salary}
                            </span>
                          )}
                        </div>

                        {/* Tags */}
                        {job.tags && job.tags.length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-4">
                            {job.tags.slice(0, 5).map((tag: string, idx: number) => (
                              <span key={idx} className="px-3 py-1 bg-muted rounded-full text-xs font-medium">{tag}</span>
                            ))}
                          </div>
                        )}

                        {/* Footer */}
                        <div className="flex items-center justify-between">
                          <div className="text-xs text-muted-foreground">
                            {job.applicants?.length || 0} applicant{job.applicants?.length !== 1 ? 's' : ''}
                          </div>
                          {!isOwnerJob && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/work?openJob=${job.id}&apply=true&fromProfile=${profileUser.username || username}`);
                              }}
                              className="px-5 py-2 bg-primary text-primary-foreground rounded-full text-sm font-semibold hover:bg-primary/90 transition-colors"
                            >
                              Apply Now →
                            </button>
                          )}
                          {isOwnerJob && (
                            <span className="px-3 py-1 bg-muted text-muted-foreground rounded-full text-xs font-medium">
                              Your Listing
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-12 text-center border rounded-xl bg-muted/20">
                    <Briefcase className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground mb-1">No job listings yet.</p>
                    {isMe && (
                      <Button variant="link" onClick={() => navigate('/work')}>
                        Post a job opportunity
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </TabsContent>
            )}

            {/* About Us Tab - Only for company profiles */}
            {profileUser.type === 'company' && (
              <TabsContent value="about" className="m-0">
                <div className="max-w-3xl">
                  {/* Company Description Only */}
                  <div className="bg-card rounded-lg p-6 border border-border">
                    <h3 className="text-xl font-semibold mb-4">About Us</h3>
                    <p className="text-foreground/90 leading-relaxed whitespace-pre-wrap">
                      {(profileUser as any).description || profileUser.bio || 'No description available.'}
                    </p>
                  </div>
                </div>
              </TabsContent>
            )}
            </>)}
          </div>
        </Tabs>
      </div>
      
      
      {/* Edit Profile is now a full page at /edit-profile */}
      
      {/* Share Profile Modal — replaced with ShareProfileMenu */}
      {showShareModal && (
        <ShareProfileMenu
          user={profileUser}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* Verification Success Overlay */}
      {showVerifySuccess && (
        <VerifySuccessAnimation onDone={() => setShowVerifySuccess(false)} />
      )}
      
    </div>
  );
}