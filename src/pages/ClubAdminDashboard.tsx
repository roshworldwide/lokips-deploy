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
  TrendingUp,
  MessageCircle,
  Heart,
  Edit3,
  Bell,
  Trash2,
  AlertTriangle,
  Save,
  Upload,
  Shield,
  UserCog,
  Search,
  MoreHorizontal,
  UserX,
  UserMinus,
  VolumeX,
  Flag,
  Check,
  X,
  Ban
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SEO } from '@/components/SEO';
import { ROUTE_PATHS } from '@/lib/index';
import { useAuth } from '@/hooks/useAuth';
import { usePostDistribution } from '@/contexts/PostDistributionContext';
import { getClubById, type ClubDetails, type ClubMember } from '@/data/clubsData';
import type { Post } from '@/lib/index';
import { PostCard } from '@/components/Cards';

export default function ClubAdminDashboard() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [adminSearchParams] = useSearchParams();
  const [club, setClub] = useState<ClubDetails | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  // Form states for Settings tab
  const [clubName, setClubName] = useState('');
  const [clubDescription, setClubDescription] = useState('');
  const [clubCategory, setClubCategory] = useState('');
  const [clubTags, setClubTags] = useState<string[]>([]);
  const [clubPrivacy, setClubPrivacy] = useState<'public' | 'private'>('public');
  const [clubRules, setClubRules] = useState('');
  
  // Members tab states
  const [memberSearch, setMemberSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState<'all' | 'recent' | 'active'>('all');
  const [showMemberMenu, setShowMemberMenu] = useState<string | null>(null);
  
  // Join Requests tab states
  const [requestFilter, setRequestFilter] = useState<'pending' | 'approved' | 'denied'>('pending');
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  
  // Reported Posts tab states
  const [reportedPosts, setReportedPosts] = useState<any[]>([]);
  
  // Get posts from context
  const { posts: allPosts, deletePost } = usePostDistribution();

  useEffect(() => {
    console.log('🛠️ ClubAdminDashboard mounted with ID:', id);
    
    if (!id) {
      console.log('❌ No club ID provided, redirecting to clubs');
      navigate(ROUTE_PATHS.CLUBS);
      return;
    }

    const clubData = getClubById(id);
    console.log('📋 Club data loaded:', clubData?.name);
    
    if (!clubData) {
      console.log('❌ Club not found, redirecting to clubs');
      navigate(ROUTE_PATHS.CLUBS);
      return;
    }

    // Check if current user is the admin (creator)
    const isAdmin = clubData.admins.some(
      admin => admin.role === 'admin' && (admin.id === user?.id || admin.username === user?.username)
    );
    
    console.log('👤 Current user:', user);
    console.log('👥 Club admins:', clubData.admins);
    console.log('✅ Is admin?', isAdmin);

    if (!isAdmin) {
      console.log('❌ User is not admin, redirecting to club page');
      // Redirect non-admins back to club page
      navigate(`/club/${id}`);
      return;
    }
    
    console.log('✅ Admin access granted!');

    setClub(clubData);
    
    // Initialize form states
    setClubName(clubData.name);
    setClubDescription(clubData.description);
    setClubCategory(clubData.category);
    setClubTags(clubData.tags);
    setClubPrivacy(clubData.isPrivate ? 'private' : 'public');
    setClubRules(clubData.rules.map(r => `${r.title}\n${r.description}`).join('\n\n'));
    
    // Load join requests from localStorage
    const storedRequests = localStorage.getItem(`club_join_requests_${id}`);
    if (storedRequests) {
      try {
        const requests = JSON.parse(storedRequests);
        setJoinRequests(requests);
      } catch (e) {
        console.error('Failed to parse join requests:', e);
      }
    }

    // Check for tab query parameter
    const tab = adminSearchParams.get('tab');
    if (tab && ['overview', 'members', 'requests', 'settings', 'posts', 'analytics'].includes(tab)) {
      setActiveTab(tab);
    }
  }, [id, user, navigate]);

  if (!club) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  const formatMemberCount = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const handleSaveClubInfo = () => {
    // Save club info to localStorage or backend
    console.log('Saving club info:', { clubName, clubDescription, clubCategory, clubTags });
    alert('Club information saved!');
  };

  const handleSavePrivacy = () => {
    console.log('Saving privacy:', clubPrivacy);
    alert('Privacy settings saved!');
  };

  const handleSaveRules = () => {
    console.log('Saving rules:', clubRules);
    alert('Club rules saved!');
  };

  const handleDeleteClub = () => {
    if (deleteConfirmText === club.name) {
      console.log('Deleting club:', club.id);
      alert('Club deleted!');
      navigate(ROUTE_PATHS.CLUBS);
    } else {
      alert('Club name does not match. Please type the exact club name to confirm.');
    }
  };

  const handleTransferAdmin = () => {
    alert('Transfer Admin feature - Select a member to transfer admin role');
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO 
        title={`Manage ${club.name} - Admin Dashboard`}
        description={`Admin dashboard for ${club.name}`}
        keywords={`club management, admin, ${club.category.toLowerCase()}`}
      />

      <div className="admin-dashboard max-w-[900px] mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/club/${club.id}`)}
            className="mb-4 -ml-2"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to {club.name}
          </Button>

          <div className="flex items-center gap-4 mb-4">
            <Avatar className="w-16 h-16">
              <AvatarImage src={club.avatar} />
              <AvatarFallback>{club.name[0]}</AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-2xl font-bold">{club.name}</h1>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>@{club.id}</span>
                <span>·</span>
                <span>{formatMemberCount(club.memberCount)} members</span>
                <span>·</span>
                <span className="flex items-center gap-1">
                  {club.isPrivate ? (
                    <>
                      <Lock className="w-3 h-3" />
                      Private
                    </>
                  ) : (
                    <>
                      <Globe className="w-3 h-3" />
                      Public
                    </>
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="w-full justify-start rounded-none border-b border-border bg-transparent h-auto p-0 mb-6">
            <TabsTrigger 
              value="overview"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
            >
              Overview
            </TabsTrigger>
            <TabsTrigger 
              value="members"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
            >
              Members
            </TabsTrigger>
            {club?.isPrivate && (
              <TabsTrigger 
                value="requests"
                className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
              >
                Join Requests
              </TabsTrigger>
            )}
            <TabsTrigger 
              value="reported"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
            >
              Reported Posts
            </TabsTrigger>
            <TabsTrigger 
              value="settings"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
            >
              Settings
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: OVERVIEW */}
          <TabsContent value="overview" className="mt-0">
            <div className="space-y-6">
              {/* Club Statistics */}
              <div>
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  Club Statistics
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="stat-card bg-card border border-border rounded-xl p-5 text-center">
                    <div className="stat-number text-3xl font-bold">{formatMemberCount(club.memberCount)}</div>
                    <div className="stat-label text-sm text-muted-foreground mt-1">Members</div>
                  </div>
                  <div className="stat-card bg-card border border-border rounded-xl p-5 text-center">
                    <div className="stat-number text-3xl font-bold">{club.topPosts.length + club.latestPosts.length}</div>
                    <div className="stat-label text-sm text-muted-foreground mt-1">Posts</div>
                  </div>
                  <div className="stat-card bg-card border border-border rounded-xl p-5 text-center">
                    <div className="stat-number text-3xl font-bold">0</div>
                    <div className="stat-label text-sm text-muted-foreground mt-1">Pending</div>
                  </div>
                  <div className="stat-card bg-card border border-border rounded-xl p-5 text-center">
                    <div className="stat-number text-3xl font-bold">0</div>
                    <div className="stat-label text-sm text-muted-foreground mt-1">Reported</div>
                  </div>
                </div>
              </div>

              {/* Activity This Week */}
              <div>
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Calendar className="w-5 h-5" />
                  Activity This Week
                </h2>
                <div className="bg-card border border-border rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-3 text-sm">
                    <Users className="w-4 h-4 text-primary" />
                    <span><strong>156</strong> new members joined</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <MessageCircle className="w-4 h-4 text-primary" />
                    <span><strong>89</strong> new posts created</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <Heart className="w-4 h-4 text-primary" />
                    <span><strong>1.2K</strong> likes across all posts</span>
                  </div>
                  <div className="flex items-center gap-3 text-sm">
                    <MessageCircle className="w-4 h-4 text-primary" />
                    <span><strong>234</strong> comments made</span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div>
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <Settings className="w-5 h-5" />
                  Quick Actions
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Button
                    variant="outline"
                    className="justify-start h-auto py-4"
                    onClick={() => setActiveTab('settings')}
                  >
                    <Edit3 className="w-4 h-4 mr-2" />
                    Edit Club Info
                  </Button>
                  <Button
                    variant="outline"
                    className="justify-start h-auto py-4"
                    onClick={() => alert('Create Announcement feature coming soon')}
                  >
                    <Bell className="w-4 h-4 mr-2" />
                    Create Announcement
                  </Button>
                  <Button
                    variant="outline"
                    className="justify-start h-auto py-4"
                    onClick={() => alert('View Members feature - Tab 2')}
                  >
                    <Users className="w-4 h-4 mr-2" />
                    View Members
                  </Button>
                  <Button
                    variant="outline"
                    className="justify-start h-auto py-4"
                    onClick={() => setActiveTab('settings')}
                  >
                    <Settings className="w-4 h-4 mr-2" />
                    Club Settings
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* TAB 2: MEMBERS */}
          <TabsContent value="members" className="mt-0">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Users className="w-5 h-5" />
                  Members ({club?.memberCount.toLocaleString()})
                </h2>
              </div>

              {/* Search and Filter */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search members..."
                    className="pl-10"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    variant={memberFilter === 'all' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setMemberFilter('all')}
                  >
                    All
                  </Button>
                  <Button
                    variant={memberFilter === 'recent' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setMemberFilter('recent')}
                  >
                    Recent
                  </Button>
                  <Button
                    variant={memberFilter === 'active' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setMemberFilter('active')}
                  >
                    Most Active
                  </Button>
                </div>
              </div>

              {/* Members List */}
              <div className="space-y-0 border border-border rounded-lg overflow-hidden">
                {club?.admins.map((admin) => (
                  <div
                    key={admin.id}
                    className="member-card flex items-center gap-3 p-4 border-b border-border last:border-b-0 hover:bg-muted/30 transition-colors"
                  >
                    <Avatar className="w-12 h-12">
                      <AvatarImage src={admin.avatar} />
                      <AvatarFallback>{admin.name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold truncate">{admin.name}</span>
                        {admin.isVerified && (
                          <Crown className="w-4 h-4 text-primary flex-shrink-0" />
                        )}
                        <Badge variant="default" className="text-xs">
                          Admin 👑
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">@{admin.username}</p>
                      <p className="text-xs text-muted-foreground">
                        Joined {new Date(admin.joinedDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · 0 posts
                      </p>
                    </div>
                  </div>
                ))}

                {club?.recentMembers.slice(0, 10).map((member) => (
                  <div
                    key={member.id}
                    className="member-card flex items-center gap-3 p-4 border-b border-border last:border-b-0 hover:bg-muted/30 transition-colors"
                  >
                    <Avatar className="w-12 h-12">
                      <AvatarImage src={member.avatar} />
                      <AvatarFallback>{member.name[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold truncate">{member.name}</span>
                        {(member as any).isVerified && (
                          <Crown className="w-4 h-4 text-primary flex-shrink-0" />
                        )}
                        <Badge variant="secondary" className="text-xs">
                          Member
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">@{member.username}</p>
                      <p className="text-xs text-muted-foreground">
                        Joined {new Date(member.joinedDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · 0 posts
                      </p>
                    </div>
                    <div className="relative">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowMemberMenu(showMemberMenu === member.id ? null : member.id)}
                        className="h-8 w-8 p-0"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                      {showMemberMenu === member.id && (
                        <div className="absolute right-0 top-full mt-1 bg-background border border-border rounded-lg shadow-lg py-1 z-10 min-w-[180px]">
                          <button
                            onClick={() => {
                              navigate(`/profile/${member.username}`);
                              setShowMemberMenu(null);
                            }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-muted flex items-center gap-2"
                          >
                            <Users className="w-4 h-4" />
                            View Profile
                          </button>
                          <button
                            onClick={() => {
                              console.log('Mute member:', member.username);
                              alert(`Muted @${member.username}`);
                              setShowMemberMenu(null);
                            }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-muted flex items-center gap-2"
                          >
                            <VolumeX className="w-4 h-4" />
                            Mute Member
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Ban @${member.username} from ${club?.name}? They won't be able to rejoin.`)) {
                                console.log('Ban member:', member.username);
                                alert(`Banned @${member.username}`);
                              }
                              setShowMemberMenu(null);
                            }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-muted flex items-center gap-2 text-destructive"
                          >
                            <Ban className="w-4 h-4" />
                            Ban Member
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Remove @${member.username} from ${club?.name}? They will lose access to the club.`)) {
                                console.log('Remove member:', member.username);
                                alert(`Removed @${member.username}`);
                              }
                              setShowMemberMenu(null);
                            }}
                            className="w-full px-3 py-2 text-left text-sm hover:bg-muted flex items-center gap-2 text-destructive"
                          >
                            <UserMinus className="w-4 h-4" />
                            Remove Member
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="text-center">
                <Button variant="outline" onClick={() => alert('Load more members')}>
                  Load more...
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* TAB 3: JOIN REQUESTS (Only for Private Clubs) */}
          {club?.isPrivate && (
            <TabsContent value="requests" className="mt-0">
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <Bell className="w-5 h-5" />
                    Join Requests (0 pending)
                  </h2>
                </div>

                {/* Filter Tabs */}
                <div className="flex gap-2">
                  <Button
                    variant={requestFilter === 'pending' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setRequestFilter('pending')}
                  >
                    Pending
                  </Button>
                  <Button
                    variant={requestFilter === 'approved' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setRequestFilter('approved')}
                  >
                    Approved
                  </Button>
                  <Button
                    variant={requestFilter === 'denied' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setRequestFilter('denied')}
                  >
                    Denied
                  </Button>
                </div>

                {/* Join Requests List */}
                <div className="space-y-4">
                  {joinRequests.length === 0 ? (
                    <div className="text-center py-12 bg-card border border-border rounded-lg">
                      <Bell className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                      <p className="text-muted-foreground">No {requestFilter} join requests</p>
                    </div>
                  ) : (
                    joinRequests.map((request) => (
                      <div
                        key={request.id}
                        className="bg-card border border-border rounded-lg p-4"
                      >
                        <div className="flex items-start gap-3">
                          <Avatar className="w-12 h-12">
                            <AvatarImage src={request.avatar} />
                            <AvatarFallback>{request.name[0]}</AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold">{request.name}</span>
                              <span className="text-sm text-muted-foreground">@{request.username}</span>
                            </div>
                            {request.bio && (
                              <p className="text-sm text-muted-foreground mb-2">
                                Bio: {request.bio}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Requested {request.requestedAt}
                            </p>
                          </div>
                        </div>
                        {requestFilter === 'pending' && (
                          <div className="flex gap-2 mt-4">
                            <Button
                              size="sm"
                              onClick={() => {
                                console.log('Approve request:', request.username);
                                alert(`Approved @${request.username}`);
                              }}
                              className="flex-1"
                            >
                              <Check className="w-4 h-4 mr-1" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                console.log('Deny request:', request.username);
                                alert(`Denied @${request.username}'s request`);
                              }}
                              className="flex-1"
                            >
                              <X className="w-4 h-4 mr-1" />
                              Deny
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </TabsContent>
          )}

          {/* TAB 4: REPORTED POSTS */}
          <TabsContent value="reported" className="mt-0">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Flag className="w-5 h-5" />
                  Reported Posts (0)
                </h2>
              </div>

              {/* Reported Posts List */}
              <div className="space-y-4">
                {reportedPosts.length === 0 ? (
                  <div className="text-center py-12 bg-card border border-border rounded-lg">
                    <Flag className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground">No reported posts</p>
                    <p className="text-sm text-muted-foreground mt-2">
                      When members report posts, they will appear here for review
                    </p>
                  </div>
                ) : (
                  reportedPosts.map((report) => (
                    <div
                      key={report.id}
                      className="bg-card border border-border rounded-lg p-4 space-y-4"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium">
                            Reported by: {report.reporters.join(', ')} ({report.reportCount} reports)
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Reason: {report.reason}
                          </p>
                        </div>
                      </div>

                      {/* Post Preview */}
                      <div className="border border-border rounded-lg p-4 bg-background">
                        <div className="flex items-center gap-3 mb-3">
                          <Avatar className="w-10 h-10">
                            <AvatarImage src={report.post.author.avatar} />
                            <AvatarFallback>{report.post.author.name[0]}</AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-semibold">{report.post.author.name}</p>
                            <p className="text-sm text-muted-foreground">@{report.post.author.username} · {report.post.timestamp}</p>
                          </div>
                        </div>
                        <p className="text-sm">{report.post.content}</p>
                      </div>

                      {/* Actions */}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            if (confirm('Delete this post permanently?')) {
                              console.log('Delete post:', report.post.id);
                              alert('Post deleted');
                            }
                          }}
                        >
                          <Trash2 className="w-4 h-4 mr-1" />
                          Delete Post
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            if (confirm(`Ban @${report.post.author.username} and delete this post?`)) {
                              console.log('Ban author:', report.post.author.username);
                              alert(`Banned @${report.post.author.username}`);
                            }
                          }}
                        >
                          <Ban className="w-4 h-4 mr-1" />
                          Ban Author
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            console.log('Dismiss report:', report.id);
                            alert('Report dismissed');
                          }}
                        >
                          <Check className="w-4 h-4 mr-1" />
                          Dismiss
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </TabsContent>

          {/* TAB 5: SETTINGS */}
          <TabsContent value="settings" className="mt-0">
            <div className="space-y-8">
              {/* Club Information */}
              <div>
                <h2 className="text-lg font-semibold mb-4">Club Information</h2>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">Club Name</label>
                    <Input
                      value={clubName}
                      onChange={(e) => setClubName(e.target.value)}
                      placeholder="Enter club name"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Club ID (cannot be changed)</label>
                    <Input
                      value={`@${club.id}`}
                      disabled
                      className="bg-muted"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Description</label>
                    <Textarea
                      value={clubDescription}
                      onChange={(e) => setClubDescription(e.target.value)}
                      placeholder="Enter club description"
                      rows={4}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Category</label>
                    <select
                      value={clubCategory}
                      onChange={(e) => setClubCategory(e.target.value)}
                      className="w-full px-3 py-2 bg-background border border-border rounded-md"
                    >
                      <option value="Technology">Technology</option>
                      <option value="Business">Business</option>
                      <option value="Design">Design</option>
                      <option value="Gaming">Gaming</option>
                      <option value="Fitness">Fitness</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Tags</label>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {clubTags.map((tag, index) => (
                        <Badge key={index} variant="secondary" className="px-3 py-1">
                          {tag}
                          <button
                            onClick={() => setClubTags(clubTags.filter((_, i) => i !== index))}
                            className="ml-2 text-muted-foreground hover:text-foreground"
                          >
                            ✕
                          </button>
                        </Badge>
                      ))}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const newTag = prompt('Enter new tag:');
                          if (newTag) setClubTags([...clubTags, newTag]);
                        }}
                      >
                        + Add tag
                      </Button>
                    </div>
                  </div>

                  <Button onClick={handleSaveClubInfo} className="w-full md:w-auto">
                    <Save className="w-4 h-4 mr-2" />
                    Save Changes
                  </Button>
                </div>
              </div>

              {/* Club Rules */}
              <div>
                <h2 className="text-lg font-semibold mb-4">Club Rules</h2>
                <Textarea
                  value={clubRules}
                  onChange={(e) => setClubRules(e.target.value)}
                  placeholder="Enter club rules (one per line)"
                  rows={6}
                  className="mb-4"
                />
                <Button onClick={handleSaveRules} className="w-full md:w-auto">
                  <Save className="w-4 h-4 mr-2" />
                  Save Rules
                </Button>
              </div>

              {/* Privacy */}
              <div>
                <h2 className="text-lg font-semibold mb-4">Privacy</h2>
                <div className="space-y-3 mb-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name="privacy"
                      value="public"
                      checked={clubPrivacy === 'public'}
                      onChange={(e) => setClubPrivacy(e.target.value as 'public' | 'private')}
                      className="w-4 h-4"
                    />
                    <div>
                      <div className="font-medium">Public Club</div>
                      <div className="text-sm text-muted-foreground">Anyone can join and view posts</div>
                    </div>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name="privacy"
                      value="private"
                      checked={clubPrivacy === 'private'}
                      onChange={(e) => setClubPrivacy(e.target.value as 'public' | 'private')}
                      className="w-4 h-4"
                    />
                    <div>
                      <div className="font-medium">Private Club</div>
                      <div className="text-sm text-muted-foreground">Members must request to join</div>
                    </div>
                  </label>
                </div>
                <Button onClick={handleSavePrivacy} className="w-full md:w-auto">
                  <Save className="w-4 h-4 mr-2" />
                  Save Privacy
                </Button>
              </div>

              {/* Club Appearance */}
              <div>
                <h2 className="text-lg font-semibold mb-4">Club Appearance</h2>
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium mb-2">Avatar</label>
                    <Button variant="outline">
                      <Upload className="w-4 h-4 mr-2" />
                      Change Avatar
                    </Button>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">Banner</label>
                    <Button variant="outline">
                      <Upload className="w-4 h-4 mr-2" />
                      Change Banner
                    </Button>
                  </div>
                </div>
              </div>

              {/* Danger Zone */}
              <div className="danger-zone border-2 border-destructive rounded-xl p-6 space-y-6">
                <h2 className="text-lg font-semibold text-destructive flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5" />
                  Danger Zone
                </h2>

                {/* Transfer Admin */}
                <div className="space-y-2">
                  <h3 className="font-medium flex items-center gap-2">
                    <UserCog className="w-4 h-4" />
                    Transfer Admin
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Transfer admin role to another member. You will become a regular member.
                  </p>
                  <Button
                    variant="outline"
                    onClick={handleTransferAdmin}
                    className="border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
                  >
                    Transfer Admin
                  </Button>
                </div>

                {/* Delete Club */}
                <div className="space-y-2">
                  <h3 className="font-medium flex items-center gap-2">
                    <Trash2 className="w-4 h-4" />
                    Delete Club
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Permanently delete this club and all its posts. This action cannot be undone.
                  </p>
                  {!showDeleteConfirm ? (
                    <Button
                      variant="destructive"
                      onClick={() => setShowDeleteConfirm(true)}
                    >
                      Delete Club
                    </Button>
                  ) : (
                    <div className="space-y-3 p-4 bg-destructive/10 rounded-lg border border-destructive">
                      <p className="text-sm font-medium">
                        Type the club name "<strong>{club.name}</strong>" to confirm deletion:
                      </p>
                      <Input
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="Enter club name"
                        className="border-destructive"
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="destructive"
                          onClick={handleDeleteClub}
                          disabled={deleteConfirmText !== club.name}
                        >
                          Confirm Delete
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setShowDeleteConfirm(false);
                            setDeleteConfirmText('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
