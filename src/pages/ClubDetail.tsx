import { track } from '@/lib/analytics/analytics';
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { 
  ArrowLeft,
  Users, 
  Crown, 
  Lock,
  Globe,
  Calendar,
  Settings,
  MoreHorizontal,
  Heart,
  MessageCircle,
  Repeat2,
  Share,
  Bookmark,
  UserPlus,
  UserMinus,
  Shield,
  Clock,
  MapPin,
  Link as LinkIcon,
  Bell,
  BellOff,
  ExternalLink,
  UserX,
  Volume2,
  VolumeX,
  Flag,
  Edit3
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SEO } from '@/components/SEO';
import { ROUTE_PATHS, formatJoinedDate } from '@/lib/index';
import { IMAGES } from '@/assets/images';
import { UniversalShareModal } from '@/components/UniversalShareModal';
import { CommentModal } from '@/components/CommentModal';
import { PostDetailModal } from '@/components/PostDetailModal';
import { InlinePostDetail } from '@/components/InlinePostDetail';
import { ClubPostComposer } from '@/components/ClubPostComposer';
import { UniversalPostActions } from '@/components/UniversalPostActions';
import { PostCard } from '@/components/Cards';
import { useAuth } from '@/hooks/useAuth';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import type { Post } from '@/lib/index';
import { type ClubDetails, type ClubMember, type ClubPost } from '@/data/clubsData';
import { ClubAdminDashboard } from '@/components/ClubAdminDashboard';
import {
  fetchClub,
  fetchClubMembers,
  fetchClubPosts,
  joinClub as apiJoinClub,
  leaveClub as apiLeaveClub,
  type ApiClub,
  type ApiClubMember,
} from '@/lib/api/clubs';

/** Bridge the backend ApiClub + members to the legacy ClubDetails shape used by the UI. */
function adaptClub(api: ApiClub, members: ApiClubMember[]): ClubDetails {
  // Defence in depth: the server already returns only ACTIVE members in the
  // `members` array (pending requests live in a separate admin-only array),
  // but never render non-active entries even if one slips through.
  const activeMembers = members.filter((m) => m.status === 'active');
  const adminMembers: ClubMember[] = activeMembers
    .filter((m) => m.role === 'owner' || m.role === 'admin')
    .map((m) => ({
      id: m.user.id,
      name: m.user.name,
      username: m.user.username,
      avatar: m.user.avatar ?? '/api/placeholder/40/40',
      role: 'admin' as const,
      joinedDate: new Date(m.joinedAt).toISOString(),
    }));

  const recentMembers = activeMembers
    .slice(-6)
    .map((m) => ({
      id: m.user.id,
      name: m.user.name,
      username: m.user.username,
      avatar: m.user.avatar ?? '/api/placeholder/40/40',
      role: 'member' as const,
      joinedDate: new Date(m.joinedAt).toISOString(),
    }));

  return {
    id: api.id,
    name: api.name,
    description: api.description,
    category: api.category ?? 'General',
    memberCount: api.memberCount,
    isPrivate: api.isPrivate,
    coverImage: api.banner ?? undefined,
    avatar: api.avatar ?? '/api/placeholder/80/80',
    isJoined: api.isJoined,
    isVerified: api.isVerified,
    createdDate: new Date(api.createdAt).toISOString(),
    location: 'Global',
    website: undefined,
    joinPolicy: api.requiresApproval ? 'approval' : api.isPrivate ? 'invite' : 'everyone',
    tags: api.tags,
    rules: [],
    admins: adminMembers,
    recentMembers,
    topPosts: [],
    latestPosts: [],
    ownerId: api.ownerId,
    adminIds: api.adminIds,
  };
}

// Interfaces now imported from clubsData.ts

// Mock club data removed - now using clubsData.ts

export default function ClubDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addPost } = usePostDistribution();
  const [club, setClub] = useState<ClubDetails | null>(null);
  const [apiClub, setApiClub] = useState<ApiClub | null>(null);
  const [clubPosts, setClubPosts] = useState<Post[]>([]);
  const [isLoadingClub, setIsLoadingClub] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [activeTab, setActiveTab] = useState('posts');
  const [isNotificationsEnabled, setIsNotificationsEnabled] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [selectedPost, setSelectedPost] = useState<ClubPost | null>(null);
  const [showClubComposer, setShowClubComposer] = useState(false);
  const [showPostSuccessToast, setShowPostSuccessToast] = useState(false);

  // Check if current user is admin/owner
  const isAdmin =
    (apiClub && user && (apiClub.ownerId === user.id || apiClub.adminIds.includes(user.id))) ||
    club?.admins.some((a) => a.id === user?.id || a.username === user?.username) ||
    false;
  
  // NEW: Check if we're in manage mode
  const [clubSearchParams] = useSearchParams();
  const isManageMode = clubSearchParams.get('manage') === 'true';
  const initialTab = clubSearchParams.get('tab') || 'members';
  
  console.log('🔍 ClubDetail - URL:', window.location.href);
  console.log('🔍 ClubDetail - Club ID from URL:', id);
  console.log('🔍 ClubDetail - URL search:', window.location.search);
  console.log('🔍 ClubDetail - isManageMode:', isManageMode);
  console.log('🔍 ClubDetail - isAdmin:', isAdmin);
  console.log('🔍 ClubDetail - club:', club);
  
  // If manage mode but NOT admin → remove the query param and show normal page
  useEffect(() => {
    if (id) track('club_opened', { club_id: id });
  }, [id]);

  useEffect(() => {
    if (isManageMode && !isAdmin && club) {
      console.log('⚠️ Not admin, removing manage param');
      window.history.replaceState({}, '', `/club/${id}`);
    }
  }, [isManageMode, isAdmin, club, id]);
  
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (!id) return;

    setIsLoadingClub(true);
    Promise.all([fetchClub(id), fetchClubMembers(id), fetchClubPosts(id)])
      .then(([clubData, membersData, postsData]) => {
        setApiClub(clubData);
        setClub(adaptClub(clubData, membersData.members));
        setClubPosts(postsData);
      })
      .catch(() => {
        navigate(ROUTE_PATHS.CLUBS);
      })
      .finally(() => setIsLoadingClub(false));
  }, [id, navigate]);

  const formatMemberCount = (count: number) => {
    if (count >= 1000000) {
      return `${(count / 1000000).toFixed(1)}M`;
    } else if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}K`;
    }
    return count.toString();
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInHours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60));
    
    if (diffInHours < 1) {
      return 'Just now';
    } else if (diffInHours < 24) {
      return `${diffInHours}h`;
    } else {
      const diffInDays = Math.floor(diffInHours / 24);
      return `${diffInDays}d`;
    }
  };

  const handleJoinLeave = async () => {
    if (!club || !apiClub || !id || isJoining) return;

    if (club.isJoined && apiClub.ownerId === user?.id) {
      alert('You are the owner of this club. Transfer ownership before leaving.');
      return;
    }

    setIsJoining(true);
    const wasJoined = club.isJoined;

    try {
      if (wasJoined) {
        await apiLeaveClub(id);
        setClub((prev) => prev ? { ...prev, isJoined: false, memberCount: Math.max(0, prev.memberCount - 1) } : prev);
        setApiClub((prev) => prev
          ? { ...prev, isJoined: false, memberStatus: null, memberCount: Math.max(0, prev.memberCount - 1) }
          : prev);
      } else {
        // Also covers re-requesting after a declined request — the server
        // flips 'declined' back to 'pending'.
        const result = await apiJoinClub(id);
        const joined = result.status === 'active';
        setClub((prev) => prev
          ? { ...prev, isJoined: joined, memberCount: joined ? prev.memberCount + 1 : prev.memberCount }
          : prev);
        setApiClub((prev) => prev
          ? { ...prev, isJoined: joined, memberStatus: result.status, memberCount: joined ? prev.memberCount + 1 : prev.memberCount }
          : prev);
      }
    } catch {
      /* server state unchanged — leave the UI as it was */
    } finally {
      setIsJoining(false);
    }
  };

  // The viewer's server-persisted relationship with this club. Sourced from the
  // fetched club object (not ephemeral UI state) so it survives navigation.
  const memberStatus = apiClub?.memberStatus ?? null;

  const handlePostAction = (postId: string, action: 'like' | 'repost') => {
    if (!club) return;

    const updatePosts = (posts: ClubPost[]) => 
      posts.map(post => {
        if (post.id === postId) {
          if (action === 'like') {
            return {
              ...post,
              isLiked: !post.isLiked,
              likes: post.isLiked ? post.likes - 1 : post.likes + 1
            };
          } else if (action === 'repost') {
            return {
              ...post,
              isReposted: !post.isReposted,
              reposts: post.isReposted ? post.reposts - 1 : post.reposts + 1
            };
          }
        }
        return post;
      });

    setClub({
      ...club,
      topPosts: updatePosts(club.topPosts),
      latestPosts: updatePosts(club.latestPosts)
    });
  };

  const handleClubPost = async (postData: {
    content: string;
    images: string[];
    videos: string[];
    poll: string[] | null;
    location: string | null;
  }) => {
    if (!club || !user) return;

    const newPost: Post = {
      id: `club-post-${Date.now()}`,
      userId: user.id,
      authorName: user.name,
      authorHandle: user.username,
      authorAvatar: user.avatar || null,
      content: postData.content,
      timestamp: new Date().toISOString(),
      likes: 0,
      comments: 0,
      reposts: 0,
      shares: 0,
      isLiked: false,
      isReposted: false,
      isSaved: false,
      likedBy: [],
      repostedBy: [],
      savedBy: [],
      images: postData.images.length > 0 ? postData.images : undefined,
      videos: postData.videos.length > 0 ? postData.videos : undefined,
      hashtags: postData.content.match(/#\w+/g) || [],
      clubId: club.id,
      isClubPost: true,
    };

    // Optimistically prepend to club posts and also broadcast
    setClubPosts((prev) => [newPost, ...prev]);
    addPost(newPost);

    setShowClubComposer(false);
    setShowPostSuccessToast(true);
    setTimeout(() => setShowPostSuccessToast(false), 3000);
  };

  if (isLoadingClub) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Loading club...</p>
        </div>
      </div>
    );
  }

  if (!club) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">Club not found</h3>
          <p className="text-muted-foreground mb-4">The club you're looking for doesn't exist.</p>
          <Button onClick={() => navigate(ROUTE_PATHS.CLUBS)}>
            Back to Clubs
          </Button>
        </div>
      </div>
    );
  }

  // If manage mode AND admin → show admin dashboard instead of normal club page
  if (isManageMode && isAdmin && club) {
    return <ClubAdminDashboard club={club} initialTab={initialTab} />;
  }

  return (
    <div className="min-h-screen bg-background">
      <SEO 
        title={`${club.name} - Club`}
        description={club.description}
        keywords={`club, community, ${(club.category || '').toLowerCase()}, ${club.tags.join(', ')}`}
        canonical={`${window.location.origin}/club/${club.id}`}
      />
      
      {/* Post Detail View - Inline */}
      {selectedPost && (
        <div className="relative z-30">
          {/* Header */}
          <div className="sticky top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border">
            <div className="flex items-center gap-4 p-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedPost(null)}
                className="h-8 w-8 p-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <h2 className="text-lg font-semibold">Post</h2>
            </div>
          </div>
          
          {/* Post Detail Content */}
          <InlinePostDetail
            post={{
              id: selectedPost.id,
              userId: selectedPost.author.id,
              content: selectedPost.content,
              timestamp: selectedPost.timestamp,
              likes: selectedPost.likes,
              comments: selectedPost.comments,
              reposts: selectedPost.reposts,
              shares: 0,
              isLiked: selectedPost.isLiked,
              isReposted: selectedPost.isReposted,
              isSaved: false,
              media: selectedPost.images?.[0]
            }}
            onBack={() => setSelectedPost(null)}
            onLike={() => {
              console.log('❤️ Like post:', selectedPost.id);
              handlePostAction(selectedPost.id, 'like');
            }}
            onRepost={() => {
              console.log('🔁 Repost:', selectedPost.id);
              handlePostAction(selectedPost.id, 'repost');
            }}
            onShare={() => {
              console.log('📤 Share:', selectedPost.id);
              // Add visual feedback
              const shareBtn = document.querySelector('[data-action="share"]');
              if (shareBtn) {
                shareBtn.classList.add('text-blue-500');
                setTimeout(() => shareBtn.classList.remove('text-blue-500'), 2000);
              }
            }}
            onComment={(content: string) => {
              console.log('💬 Comment:', content);
              // Clear the comment input after posting
              const commentInput = document.querySelector('textarea[placeholder*="reply"]') as HTMLTextAreaElement;
              if (commentInput) {
                commentInput.value = '';
                commentInput.style.height = 'auto';
              }
            }}
          />
        </div>
      )}

      {/* Main Club Content */}
      <div className={`min-h-screen bg-background ${
        selectedPost ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
      }`}>
      {/* Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border">
        <div className="flex items-center gap-4 p-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(ROUTE_PATHS.CLUBS)}
            className="h-8 w-8 p-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          
          <div className="flex-1">
            <h1 className="text-xl font-bold truncate">{club.name}</h1>
            <p 
              className="text-sm text-muted-foreground"
              onClick={() => {
                if (isAdmin) {
                  console.log('👥 Member count clicked, navigating to:', `/club/${club.id}?manage=true&tab=members`);
                  navigate(`/club/${club.id}?manage=true&tab=members`);
                }
              }}
              style={{
                cursor: isAdmin ? 'pointer' : 'default',
              }}
              title={isAdmin ? 'Click to view members' : undefined}
            >
              <Users className="inline w-4 h-4 mr-1" />
              {formatMemberCount(club.memberCount)} members
            </p>
          </div>
          
          {/* Post Button - Only visible if user has joined */}
          {club.isJoined && (
            <Button
              onClick={() => setShowClubComposer(true)}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-full text-sm font-semibold hover:opacity-90 transition-opacity"
            >
              <Edit3 className="h-4 w-4" />
              <span className="hidden sm:inline">Post</span>
            </Button>
          )}
          
          {/* Admin Settings Gear Icon - Only visible to admin */}
          {isAdmin && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                console.log('⚙️ Settings icon clicked, navigating to:', `/club/${club.id}?manage=true`);
                navigate(`/club/${club.id}?manage=true`);
              }}
              className="h-8 w-8 p-0"
              title="Manage Club"
            >
              <Settings className="h-4 w-4" />
            </Button>
          )}
          
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsNotificationsEnabled(!isNotificationsEnabled)}
            className="h-8 w-8 p-0"
          >
            {isNotificationsEnabled ? (
              <Bell className="h-4 w-4" />
            ) : (
              <BellOff className="h-4 w-4" />
            )}
          </Button>
          
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Club Banner & Info */}
      <div className="relative">
        {/* Cover Image */}
        <div className="h-48 bg-gradient-to-r from-blue-500 to-purple-600 relative overflow-hidden">
          <img 
            src={club.coverImage} 
            alt={`${club.name} cover`}
            className="w-full h-full object-cover opacity-60"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
        </div>
        
        {/* Club Info */}
        <div className="px-4 pb-4">
          <div className="flex flex-col gap-4 -mt-8 relative z-10">
            <div className="flex items-end gap-4">
              <Avatar className="w-20 h-20 border-4 border-background flex-shrink-0">
                <AvatarImage src={club.avatar} />
                <AvatarFallback className="text-2xl font-bold">
                  {club.name.split(' ').map(word => word[0]).join('').slice(0, 2)}
                </AvatarFallback>
              </Avatar>
              
              <div className="flex gap-2 pt-4">
                {club.isJoined ? (
                  <Button
                    variant="outline"
                    onClick={handleJoinLeave}
                    disabled={isJoining}
                    className="rounded-full"
                  >
                    <UserMinus className="w-4 h-4 mr-2" />
                    Leave
                  </Button>
                ) : memberStatus === 'pending' ? (
                  <Button variant="outline" disabled className="rounded-full">
                    <Clock className="w-4 h-4 mr-2" />
                    Requested · Pending approval
                  </Button>
                ) : (
                  <Button
                    variant="default"
                    onClick={handleJoinLeave}
                    disabled={isJoining}
                    className="rounded-full"
                  >
                    <UserPlus className="w-4 h-4 mr-2" />
                    {apiClub?.requiresApproval ? 'Request to Join' : 'Join'}
                  </Button>
                )}

                <Button
                  variant="outline"
                  onClick={() => setShowShareModal(true)}
                  className="rounded-full"
                  size="icon"
                >
                  <Share className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Declined request notice — re-requesting flips the status back to pending */}
            {!club.isJoined && memberStatus === 'declined' && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                <p className="text-sm font-medium text-destructive mb-3">
                  Your request to join this club was declined.
                </p>
                <Button
                  size="sm"
                  onClick={handleJoinLeave}
                  disabled={isJoining}
                  className="rounded-full"
                >
                  <UserPlus className="w-4 h-4 mr-2" />
                  Request to Join
                </Button>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold">{club.name}</h2>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {club.isVerified && (
                    <Crown className="w-5 h-5 text-primary" />
                  )}
                  {club.isPrivate && (
                    <Lock className="w-4 h-4 text-muted-foreground" />
                  )}
                </div>
              </div>
              
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-2">
                <span className="flex items-center gap-1">
                  <Users className="w-4 h-4" />
                  {formatMemberCount(club.memberCount)} members
                </span>
                <Badge variant="secondary">{club.category}</Badge>
                <span className="flex items-center gap-1">
                  <Calendar className="w-4 h-4" />
                  Created {formatDate(club.createdDate)}
                </span>
              </div>
            </div>
          </div>
          
          <div className="mt-4">
            <p className="text-sm text-muted-foreground mb-4">{club.description}</p>
            
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              {club.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-4 h-4" />
                  {club.location}
                </span>
              )}
              {club.website && (
                <a 
                  href={club.website} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 hover:text-primary transition-colors"
                >
                  <LinkIcon className="w-4 h-4" />
                  Website
                </a>
              )}
              <span className="flex items-center gap-1">
                <Globe className="w-4 h-4" />
                {club.joinPolicy === 'everyone' ? 'Anyone can join' : 
                 club.joinPolicy === 'approval' ? 'Join with approval' : 'Invite only'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="w-full justify-start rounded-none border-b border-border bg-transparent h-auto p-0">
          <TabsTrigger 
            value="posts" 
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-6 py-3 hover:bg-transparent focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            Posts
          </TabsTrigger>
          <TabsTrigger 
            value="announcements" 
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-6 py-3 hover:bg-transparent focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            Announcements
          </TabsTrigger>
          <TabsTrigger 
            value="about" 
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-6 py-3 hover:bg-transparent focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            About
          </TabsTrigger>
        </TabsList>

        <TabsContent value="posts" className="mt-0">
          <div className="divide-y divide-border">
            {clubPosts.length > 0 ? (
              clubPosts.map((post) => (
                <PostCard key={post.id} post={post} hideRepost={true} />
              ))
            ) : (
              <div className="p-8 text-center text-muted-foreground">
                <p>No posts yet. Be the first to post in this club!</p>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="announcements" className="mt-0">
          <div className="divide-y divide-border">
            {(() => {
              // Load announcements from localStorage
              const announcements = JSON.parse(
                localStorage.getItem(`club_announcements_${id}`) || '[]'
              );

              if (announcements.length > 0) {
                return announcements.map((announcement: any) => (
                  <div key={announcement.id} className="p-4 border-b border-border">
                    <div className="flex items-start gap-3">
                      <Avatar className="w-10 h-10">
                        <AvatarFallback>{announcement.authorName.charAt(0)}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <Badge variant="default" className="text-xs">
                            📢 ANNOUNCEMENT
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2 mb-2">
                          <span className="font-semibold">{announcement.authorName}</span>
                          <span className="text-sm text-muted-foreground">{announcement.authorHandle}</span>
                          <span className="text-sm text-muted-foreground">·</span>
                          <span className="text-sm text-muted-foreground">
                            {(() => {
                              const date = new Date(announcement.createdAt);
                              const now = new Date();
                              const diffMs = now.getTime() - date.getTime();
                              const diffMins = Math.floor(diffMs / 60000);
                              const diffHours = Math.floor(diffMs / 3600000);
                              const diffDays = Math.floor(diffMs / 86400000);

                              if (diffMins < 60) return `${diffMins}m`;
                              if (diffHours < 24) return `${diffHours}h`;
                              if (diffDays < 7) return `${diffDays}d`;
                              return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                            })()}
                          </span>
                        </div>
                        <p className="text-base mb-3">{announcement.content}</p>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span>💬 {announcement.comments || 0}</span>
                          <span>❤️ {announcement.likes || 0}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ));
              } else {
                return (
                  <div className="p-8 text-center text-muted-foreground">
                    <p>No announcements yet.</p>
                  </div>
                );
              }
            })()}
          </div>
        </TabsContent>

        <TabsContent value="about" className="mt-0 p-4">
          <div className="space-y-6">
            {/* Club Rules */}
            <div>
              <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                <Shield className="w-5 h-5" />
                Club Rules
              </h3>
              <div className="space-y-3">
                {club.rules.map((rule, index) => (
                  <div key={rule.id} className="border border-border rounded-lg p-4">
                    <h4 className="font-medium mb-1">
                      {index + 1}. {rule.title}
                    </h4>
                    <p className="text-sm text-muted-foreground">{rule.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Admins */}
            <div>
              <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                <Crown className="w-5 h-5" />
                Admins
              </h3>
              <div className="space-y-3">
                {club.admins.map((admin) => (
                  <div key={admin.id} className="flex items-center gap-3 p-3 rounded-lg border border-border">
                    <Avatar className="w-12 h-12">
                      <AvatarImage src={admin.avatar} />
                      <AvatarFallback>{admin.name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{admin.name}</span>
                        {admin.isVerified && (
                          <Crown className="w-4 h-4 text-primary" />
                        )}
                        <Badge variant={admin.role === 'admin' ? 'default' : 'secondary'} className="text-xs">
                          Admin
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">@{admin.username}</p>
                      <p className="text-xs text-muted-foreground">
                        Joined {formatJoinedDate(admin.joinedDate)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Members */}
            <div>
              <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                <Users className="w-5 h-5" />
                Recent Members
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {club.recentMembers.map((member) => (
                  <div key={member.id} className="flex items-center gap-3 p-3 rounded-lg border border-border">
                    <Avatar className="w-10 h-10">
                      <AvatarImage src={member.avatar} />
                      <AvatarFallback>{member.name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{member.name}</p>
                      <p className="text-sm text-muted-foreground truncate">@{member.username}</p>
                      <p className="text-xs text-muted-foreground">
                        Joined {formatJoinedDate(member.joinedDate)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Club Details */}
            <div>
              <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                <Clock className="w-5 h-5" />
                Club Details
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Created</span>
                  <span>{formatDate(club.createdDate)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Category</span>
                  <Badge variant="secondary">{club.category}</Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Privacy</span>
                  <span className="flex items-center gap-1">
                    {club.isPrivate ? (
                      <>
                        <Lock className="w-4 h-4" />
                        Private
                      </>
                    ) : (
                      <>
                        <Globe className="w-4 h-4" />
                        Public
                      </>
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Join Policy</span>
                  <span>
                    {club.joinPolicy === 'everyone' ? 'Anyone can join' : 
                     club.joinPolicy === 'approval' ? 'Join with approval' : 'Invite only'}
                  </span>
                </div>
                {club.location && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Location</span>
                    <span>{club.location}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
      
      {/* Universal Share Modal */}
      <UniversalShareModal 
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        item={club}
        itemType="post"
        title={club.name}
      />

      {/* Club Post Composer */}
      {showClubComposer && (
        <ClubPostComposer
          clubId={club.id}
          clubName={club.name}
          onClose={() => setShowClubComposer(false)}
          onPost={handleClubPost}
        />
      )}

      {/* Success Toast */}
      {showPostSuccessToast && (
        <div className="fixed bottom-20 left-1/2 transform -translate-x-1/2 z-[4000] animate-in fade-in slide-in-from-bottom-4">
          <div className="bg-primary text-primary-foreground px-6 py-3 rounded-full shadow-lg flex items-center gap-2">
            <span className="text-sm font-medium">Posted in {club.name}</span>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}