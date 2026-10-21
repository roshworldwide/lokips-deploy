import { SITE } from '@/seo/home';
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
  MessageCircle,
  Shield,
  Bookmark,
  Building2,
  DollarSign,
  Lock,
} from 'lucide-react';
import {
  User,
  AITool,
  Post,
  formatCompactNumber,
  formatJoinedDate,
  ROUTE_PATHS
} from '@/lib/index';
import { demoUsers, demoAITools, demoPosts } from '@/data/index';
import { fetchTools, adaptApiTool } from '@/lib/api/tools';
import { AIToolCard, PostCard } from '@/components/Cards';
import { UniversalShareModal } from '@/components/UniversalShareModal';
import { VerifiedBadge, ShareProfileMenu, SubscriptionBadge, getUserSubscriptionTier, normalizeTier } from '@/components/VerifiedBadge';
import { trackProfileView } from '@/pages/EnhancedDashboard';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/contexts/LanguageContext';
import { useUserInteractions } from '@/contexts/UserInteractionsContext';
import { useBlocks } from '@/contexts/BlocksContext';
import { apiErrorMessage } from '@/lib/apiClient';
import { useToast } from '@/hooks/use-toast';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { ImageViewer } from '@/components/ImageViewer';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserLTopics } from '@/components/opinions/OpinionsUI';

import { IMAGES } from '@/assets/images';

export default function Profile() {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const defaultTab = searchParams.get('tab') || 'posts';
  const { user: currentUser, isOwner, updateProfile } = useAuth();
  const { t } = useLanguage();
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
  const [avatarOpen, setAvatarOpen] = useState(false);
  const verifiedState = useMemo(() => {
    try {
      const cu = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
      return cu.isVerified === true;
    } catch { return false; }
  }, []);

  // Handle verification — feature isn't live yet.
  const handleVerify = () => {
    toast({ title: 'Verification coming soon' });
  };

  // Handle share profile functionality
  const handleShareProfile = async () => {
    // The canonical origin, not window.location.origin: a share from a Netlify
    // preview deploy (or localhost) would otherwise hand out a URL nobody else
    // can open. Handles are stored lowercase, so that is the canonical casing
    // (spec sections 3.4 and 9.9).
    const profileUrl = `${SITE}/profile/${(profileUser?.username ?? '').toLowerCase()}`;
    const shareData = {
      title: `${profileUser?.name} - Lokips Profile`,
      text: `Check out ${profileUser?.name}'s profile on Lokips`,
      url: profileUrl
    };
    
    if (navigator.share) {
      try {
        await navigator.share(shareData);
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
  const bigAvatar = (
    <ProfileAvatar
      src={profileUser.avatar}
      alt={profileUser.name}
      fallback={profileUser.name}
      className="w-24 h-24 sm:w-[134px] sm:h-[134px] border-4 border-background rounded-full profile-avatar"
    />
  );

  return (
    <div className="w-full max-w-[640px] min-h-screen border-x border-border bg-background">
      {/* Sticky header, X-style: back, name, post count. Solid background —
          the old 80%-opaque blur let the tabs ghost through behind "Back". */}
      <div className="sticky top-[52px] lg:top-0 z-20 flex items-center gap-6 border-b border-border bg-background px-4 py-1.5">
        <button
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="-ml-2 rounded-full p-2 text-foreground transition-colors hover:bg-muted"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="truncate text-xl font-bold leading-6">{profileUser.name}</div>
          <div className="text-[13px] leading-4 text-muted-foreground">
            {formatCompactNumber(userPosts.length)}{hasMorePosts ? '+' : ''} {userPosts.length === 1 ? 'post' : 'posts'}
          </div>
        </div>
      </div>
      
      {/* Cover Image */}
      <div className="relative aspect-[3/1] w-full bg-gradient-to-r from-primary/20 via-primary/10 to-accent/20 overflow-hidden profile-banner">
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
      <div className="px-4 -mt-12 sm:-mt-[67px] relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          {/* lk-reset: a bare <button> gets the legacy 10px 16px padding on
              phones, which would shift the photo inside its border. */}
          <div className="relative lk-reset">
            {profileUser.avatar ? (
              // Instagram: tapping the profile picture shows it enlarged.
              <button
                type="button"
                onClick={() => setAvatarOpen(true)}
                aria-label={`View ${profileUser.name}'s profile photo`}
                className="block rounded-full"
              >
                {bigAvatar}
              </button>
            ) : bigAvatar}
            <ImageViewer
              src={avatarOpen ? profileUser.avatar : null}
              alt={profileUser.name}
              round
              onClose={() => setAvatarOpen(false)}
            />
            {(profileUser.isVerified || verifiedState) && (
              <div className="absolute bottom-1 right-1 bg-background rounded-full p-1">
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
                <Edit3 className="w-4 h-4" /> {t('profile.edit_profile', 'Edit Profile')}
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
                  {followPending ? <Loader2 className="w-4 h-4 animate-spin" /> : isFollowing ? t('nav.following', 'Following') : t('nav.follow', 'Follow')}
                </Button>
                <Button variant="outline" className="rounded-full" onClick={() => navigate(`${ROUTE_PATHS.MESSAGES}?user=${profileUser.id}&name=${encodeURIComponent(profileUser.name)}&username=${profileUser.username}&avatar=${encodeURIComponent(profileUser.avatar || '')}`)}>
                  <Mail className="w-4 h-4 mr-2" /> {t('nav.messages', 'Message')}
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
        <div className="mt-3 space-y-3">
          <div>
            <h1 className="text-xl font-extrabold leading-6 flex items-center gap-2 flex-wrap">
              <span style={{ whiteSpace: 'pre' }}>{profileUser.name}</span>
              {profileUser.type === 'company' && <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">Organization</Badge>}
              {(() => { const t = normalizeTier((profileUser as any).subscriptionTier) ?? getUserSubscriptionTier(profileUser.id); return t ? <SubscriptionBadge tier={t} size={24} /> : null; })()}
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
            </h1>
            <p className="text-[15px] text-muted-foreground">@{profileUser.username}</p>
            {profileUser.type === 'company' && (profileUser as any).tagline && (
              <p className="text-lg font-medium text-foreground/80 mt-2">{(profileUser as any).tagline}</p>
            )}
          </div>

          {/* Only show bio for non-company profiles */}
          {profileUser.type !== 'company' && (
            <p className="text-[15px] text-foreground leading-5 whitespace-pre-wrap">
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

          <div className="flex flex-wrap gap-y-1 gap-x-4 text-[15px] text-muted-foreground">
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
            {/* A company's PUBLISHED contact address — the one entered on the
                company record for the public to use. Reads `contactEmail`, not
                `email`: public profiles no longer carry the account's login
                email at all (backend security audit, checklist 2.3, which
                found GET /users/:username handing every account's login
                address to unauthenticated callers). `email` falls back only so
                an older cached payload still renders. */}
            {((profileUser as any).contactEmail || (profileUser as any).email) && profileUser.type === 'company' && (
              <a
                href={`mailto:${(profileUser as any).contactEmail || (profileUser as any).email}`}
                className="flex items-center gap-1.5 text-primary hover:underline"
              >
                <Mail className="w-4 h-4" /> {(profileUser as any).contactEmail || (profileUser as any).email}
              </a>
            )}
            <span className="flex items-center gap-1.5">
              {t('profile.joined', 'Joined')} {formatJoinedDate(profileUser.joinedDate || (profileUser as any).createdAt)}
            </span>
          </div>

          <div className="flex gap-5 pb-3 text-[15px]">
            <button 
              onClick={() => navigate(`/profile/${profileUser.username}/followers-following?tab=followers`)}
              className="flex gap-1.5 hover:underline cursor-pointer"
            >
              <span className="font-bold">{formatCompactNumber(followersCount)}</span>
              <span className="text-muted-foreground">{t('profile.followers', 'Followers')}</span>
            </button>
            <button
              onClick={() => navigate(`/profile/${profileUser.username}/followers-following?tab=following`)}
              className="flex gap-1.5 hover:underline cursor-pointer"
            >
              <span className="font-bold">{formatCompactNumber(profileUser.following ?? 0)}</span>
              <span className="text-muted-foreground">{t('profile.following', 'Following')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Profile Content Tabs */}
      <div>
        <Tabs defaultValue={defaultTab} className="w-full">
          <TabsList className="flex w-full justify-start rounded-none border-b border-border bg-transparent h-auto p-0 overflow-x-auto profile-tabs">
            <TabsTrigger 
              value="posts" 
              className="flex-1 justify-center rounded-none border-b-[3px] border-transparent px-4 py-3.5 text-[15px] font-medium text-muted-foreground hover:bg-muted/50 data-[state=active]:border-[#1D9BF0] data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              
              <span>{t('profile.posts', 'Posts')}</span>
            </TabsTrigger>
            <TabsTrigger 
              value="tools" 
              className="flex-1 justify-center rounded-none border-b-[3px] border-transparent px-4 py-3.5 text-[15px] font-medium text-muted-foreground hover:bg-muted/50 data-[state=active]:border-[#1D9BF0] data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              
              <span>{t('profile.projects', 'Projects')}</span>
            </TabsTrigger>
            <TabsTrigger 
              value="reposts" 
              className="flex-1 justify-center rounded-none border-b-[3px] border-transparent px-4 py-3.5 text-[15px] font-medium text-muted-foreground hover:bg-muted/50 data-[state=active]:border-[#1D9BF0] data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              
              <span>{t('profile.reposts', 'Reposts')}</span>
            </TabsTrigger>

            <TabsTrigger 
              value="ltopics" 
              className="flex-1 justify-center rounded-none border-b-[3px] border-transparent px-4 py-3.5 text-[15px] font-medium text-muted-foreground hover:bg-muted/50 data-[state=active]:border-[#1D9BF0] data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none"
            >
              
              <span>L.Topics</span>
            </TabsTrigger>

            {/* About Us tab - Only for company profiles */}
            {profileUser.type === 'company' && (
              <TabsTrigger
                value="about"
                className="flex-1 justify-center rounded-none border-b-[3px] border-transparent px-4 py-3.5 text-[15px] font-medium text-muted-foreground hover:bg-muted/50 data-[state=active]:border-[#1D9BF0] data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-foreground data-[state=active]:shadow-none"
              >
                
                <span>{t('profile.about_us', 'About Us')}</span>
              </TabsTrigger>
            )}
          </TabsList>

          <div>
            {/* Viewer has blocked this account: every content section collapses
                to this banner. The red Unblock lands on Settings & Privacy →
                Blocked accounts, where unblocking updates instantly. */}
            {!isMe && isBlockedByMe(profileUser.id) && (
              <div className="m-4 py-16 text-center border rounded-xl bg-muted/20">
                <Ban className="w-12 h-12 mx-auto mb-4 text-red-500/60" />
                <h3 className="text-lg font-semibold mb-2">You have blocked @{profileUser.username}</h3>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5">
                  Their posts, tools, L.Topics and reposts are hidden while they're blocked.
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
              <div className="divide-y divide-border">
                {/* `isLocked` is the server's verdict (private + viewer doesn't
                    follow); the local check covers the pre-fetch/self cases. */}
                {(isLocked || ((profileUser as any).isPrivate && !isMe && !isFollowing)) ? (
                  <div className="m-4 py-16 text-center border rounded-xl bg-muted/20">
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
                        sessionStorage.setItem('lokips_post_source_url', window.location.pathname + window.location.search);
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
                  <div className="m-4 py-12 text-center border rounded-xl bg-muted/20">
                    <MessageSquare className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground">No posts yet.</p>
                    {/* Open the composer directly — navigating to the feed did
                        nothing visible, which read as a dead button. */}
                    {isMe && <Button variant="link" onClick={() => navigate(ROUTE_PATHS.MOBILE_CREATE_POST)}>Create your first post</Button>}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="tools" className="m-0 p-4">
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
              <div className="divide-y divide-border">
                {repostedItems.map(item => (
                  item.itemType === 'post' ? (
                    <PostCard key={item.id} post={item} onPostClick={() => navigate(`${ROUTE_PATHS.SOCIAL}?post=${item.id}`)} />
                  ) : (
                    <AIToolCard key={item.id} tool={item} />
                  )
                ))}
                {repostedItems.length === 0 && (
                  <div className="m-4 py-12 text-center border rounded-xl bg-muted/20">
                    <Repeat2 className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground">No reposts yet.</p>
                  </div>
                )}
              </div>
            </TabsContent>

            
            <TabsContent value="ltopics" className="m-0 p-4">
              <UserLTopics userId={profileUser.id} />
            </TabsContent>

            {/* About Us Tab - Only for company profiles */}
            {profileUser.type === 'company' && (
              <TabsContent value="about" className="m-0 p-4">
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

    </div>
  );
}