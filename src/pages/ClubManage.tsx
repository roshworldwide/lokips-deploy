import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { 
  ArrowLeft, 
  Users, 
  Search, 
  MoreHorizontal, 
  Shield, 
  UserX, 
  VolumeX, 
  Crown,
  X,
  Check,
  AlertTriangle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { getClubById } from '@/data/clubsData';
import { useAuth } from '@/hooks/useAuth';

// Generate dummy members for a club
function generateDummyMembers(clubId: string, clubMemberCount: number): Member[] {
  const firstNames = ['Emma', 'Liam', 'Olivia', 'Noah', 'Ava', 'Ethan', 'Sophia', 'Mason', 'Isabella', 'James', 'Mia', 'Benjamin', 'Charlotte', 'Lucas', 'Amelia', 'Henry', 'Harper', 'Alexander', 'Evelyn', 'Daniel', 'Aria', 'Michael', 'Ella', 'Sebastian', 'Scarlett', 'Jack', 'Grace', 'Owen', 'Lily', 'Ryan', 'Zoe', 'Nathan', 'Nora', 'Caleb', 'Riley', 'Leo', 'Chloe', 'Aaron', 'Layla', 'Eli'];
  const lastNames = ['Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Anderson', 'Taylor', 'Thomas', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White', 'Harris', 'Clark', 'Lewis', 'Robinson', 'Walker', 'Young', 'King', 'Wright', 'Scott', 'Torres', 'Hill'];

  // Generate members based on club's member count (but cap at 50 for performance)
  const count = Math.min(clubMemberCount - 1, 50); // -1 for admin
  const dummyMembers: Member[] = [];

  for (let i = 0; i < count; i++) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    const handle = (firstName + lastName).toLowerCase().replace(/\s/g, '') + Math.floor(Math.random() * 99);

    dummyMembers.push({
      id: `member-${clubId}-${i}`,
      name: `${firstName} ${lastName}`,
      handle: `@${handle}`,
      avatar: null,
      role: 'Member',
      joinedAt: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString(),
    });
  }

  return dummyMembers;
}

interface Member {
  id: string;
  name: string;
  handle: string;
  avatar: string | null;
  role: 'Admin' | 'Member';
  joinedAt: string;
}

interface Announcement {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  content: string;
  clubId: string;
  type: 'announcement';
  createdAt: number;
  likes: number;
  comments: number;
}

export default function ClubManage() {
  const { clubId } = useParams<{ clubId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  
  console.log('🔥 ClubManage component loaded!');
  console.log('📍 clubId from URL params:', clubId);
  console.log('👤 Current user:', user);
  
  
  const [manageSearchParams] = useSearchParams();
  const [club, setClub] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('members');
  const [showAnnouncementComposer, setShowAnnouncementComposer] = useState(false);
  const [announcementText, setAnnouncementText] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [showMemberMenu, setShowMemberMenu] = useState<string | null>(null);
  const [showToast, setShowToast] = useState<string | null>(null);
  
  // Settings tab states
  const [clubName, setClubName] = useState('');
  const [clubDescription, setClubDescription] = useState('');
  const [clubCategory, setClubCategory] = useState('');
  const [clubVisibility, setClubVisibility] = useState<'public' | 'private'>('public');
  const [clubRules, setClubRules] = useState('');

  useEffect(() => {
    if (!clubId) {
      navigate('/clubs');
      return;
    }
    loadClubData();
    loadMembers();
    loadAnnouncements();
    
    // Check for tab query parameter
    // Check for tab query parameter
    const tab = manageSearchParams.get('tab');
    if (tab && ['members', 'requests', 'announcements', 'rules', 'settings'].includes(tab)) {
      setActiveTab(tab);
    }
  }, [clubId, navigate]);

  function loadClubData() {
    console.log('🔍 loadClubData called with clubId:', clubId);
    if (!clubId) {
      console.log('❌ No clubId, returning');
      return;
    }
    
    const clubData = getClubById(clubId);
    console.log('📦 Club data retrieved:', clubData);
    
    if (!clubData) {
      console.log('❌ Club not found, redirecting to /clubs');
      navigate('/clubs');
      return;
    }

    // Check if current user is admin
    const isAdmin = clubData.admins?.some(
      (admin: any) => admin.id === user?.id || admin.username === user?.username
    );
    console.log('🔐 Is user admin?', isAdmin);
    console.log('👥 Club admins:', clubData.admins);

    if (!isAdmin) {
      // Non-admin trying to access manage page - redirect to club page
      console.log('❌ User is not admin, redirecting to club page');
      navigate(`/club/${clubId}`);
      return;
    }

    setClub(clubData);
    setClubName(clubData.name);
    setClubDescription(clubData.description);
    setClubCategory(clubData.category);
    setClubVisibility(clubData.isPrivate ? 'private' : 'public');
    setClubRules(clubData.rules?.map((r: any) => `${r.title}\n${r.description}`).join('\n\n') || '');
  }

  function loadMembers() {
    if (!clubId) return;
    
    const storedMembers = localStorage.getItem(`club_members_${clubId}`);
    
    if (storedMembers) {
      setMembers(JSON.parse(storedMembers));
    } else {
      // Generate dummy members
      const clubData = getClubById(clubId);
      if (clubData) {
        const dummyMembers = generateDummyMembers(clubId, clubData.memberCount || 20);
        localStorage.setItem(`club_members_${clubId}`, JSON.stringify(dummyMembers));
        setMembers(dummyMembers);
      }
    }
  }

  function loadAnnouncements() {
    if (!clubId) return;
    const stored = localStorage.getItem(`club_announcements_${clubId}`);
    setAnnouncements(stored ? JSON.parse(stored) : []);
  }

  function handlePostAnnouncement() {
    if (!announcementText.trim() || !clubId) return;

    const announcement: Announcement = {
      id: 'ann-' + Date.now(),
      authorId: user?.id || 'u1',
      authorName: user?.name || 'Admin',
      authorHandle: user?.username || '@admin',
      content: announcementText,
      clubId: clubId,
      type: 'announcement',
      createdAt: Date.now(),
      likes: 0,
      comments: 0,
    };

    const existing = announcements;
    existing.unshift(announcement);
    localStorage.setItem(`club_announcements_${clubId}`, JSON.stringify(existing));

    setAnnouncements(existing);
    setAnnouncementText('');
    setShowAnnouncementComposer(false);
    showToastMessage('Announcement posted!');
  }

  function handleMakeAdmin(memberId: string) {
    const member = members.find(m => m.id === memberId);
    if (!member) return;

    const confirmed = window.confirm(
      `Transfer admin role to ${member.name}? You will become a regular member.`
    );

    if (confirmed) {
      // Update member to admin
      const updatedMembers = members.map(m => 
        m.id === memberId ? { ...m, role: 'Admin' as const } : m
      );
      
      // Add current admin as regular member
      const currentAdmin: Member = {
        id: user?.id || 'u1',
        name: user?.name || 'You',
        handle: user?.username || '@you',
        avatar: null,
        role: 'Member',
        joinedAt: new Date().toISOString(),
      };
      
      updatedMembers.push(currentAdmin);
      
      localStorage.setItem(`club_members_${clubId}`, JSON.stringify(updatedMembers));
      setMembers(updatedMembers);
      showToastMessage(`Admin role transferred to ${member.name}`);
      
      // Redirect to club page since user is no longer admin
      setTimeout(() => {
        navigate(`/club/${clubId}`);
      }, 2000);
    }
  }

  function handleMuteMember(memberId: string) {
    const member = members.find(m => m.id === memberId);
    if (!member) return;
    
    showToastMessage(`${member.name} has been muted`);
    setShowMemberMenu(null);
  }

  function handleRemoveMember(memberId: string) {
    const member = members.find(m => m.id === memberId);
    if (!member) return;

    const confirmed = window.confirm(`Remove ${member.name} from the club?`);
    
    if (confirmed) {
      const updatedMembers = members.filter(m => m.id !== memberId);
      localStorage.setItem(`club_members_${clubId}`, JSON.stringify(updatedMembers));
      setMembers(updatedMembers);
      showToastMessage(`${member.name} has been removed`);
    }
    setShowMemberMenu(null);
  }

  function handleDeleteAnnouncement(announcementId: string) {
    const confirmed = window.confirm('Delete this announcement?');
    
    if (confirmed) {
      const updated = announcements.filter(a => a.id !== announcementId);
      localStorage.setItem(`club_announcements_${clubId}`, JSON.stringify(updated));
      setAnnouncements(updated);
      showToastMessage('Announcement deleted');
    }
  }

  function handleSaveSettings() {
    // Save settings to localStorage
    showToastMessage('Settings saved successfully!');
  }

  function showToastMessage(message: string) {
    setShowToast(message);
    setTimeout(() => setShowToast(null), 3000);
  }

  function formatDate(dateString: string | number) {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  if (!club) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  const tabs = [
    { id: 'members', label: 'Members' },
    { id: 'requests', label: 'Requests' },
    { id: 'announcements', label: 'Announcements' },
    { id: 'rules', label: 'Rules' },
    { id: 'settings', label: 'Settings' },
  ];

  const filteredMembers = members.filter(m =>
    m.name.toLowerCase().includes(memberSearch.toLowerCase()) ||
    m.handle.toLowerCase().includes(memberSearch.toLowerCase())
  );

  // Get admin member
  const adminMember: Member = {
    id: user?.id || 'u1',
    name: user?.name || 'You',
    handle: user?.username || '@admin',
    avatar: null,
    role: 'Admin',
    joinedAt: club.createdDate || new Date().toISOString(),
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border">
        <div className="flex items-center justify-between p-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(`/club/${clubId}`)}
              className="h-8 w-8 p-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-xl font-bold">Manage: {club.name}</h1>
              <p className="text-sm text-muted-foreground">Club Admin Dashboard</p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-border overflow-x-auto scrollbar-hide">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="px-6 py-3 text-sm font-medium transition-colors whitespace-nowrap"
              style={{
                color: activeTab === tab.id ? '#E7E9EA' : '#71767B',
                borderBottom: activeTab === tab.id ? '3px solid #1D9BF0' : '3px solid transparent',
                fontWeight: activeTab === tab.id ? 600 : 400,
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content Area */}
      <div className="max-w-4xl mx-auto p-4">
        {/* MEMBERS TAB */}
        {activeTab === 'members' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">Members ({members.length + 1})</h2>
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search members..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            {/* Admin Section */}
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground mb-2">ADMIN</h3>
              <div className="border border-border rounded-xl p-4 bg-muted/20">
                <div className="flex items-center gap-3">
                  <Avatar className="w-12 h-12">
                    <AvatarFallback className="text-lg font-bold">
                      {adminMember.name.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{adminMember.name}</span>
                      <span className="text-sm text-muted-foreground">{adminMember.handle}</span>
                      <Badge variant="default" className="text-xs">
                        <Shield className="w-3 h-3 mr-1" />
                        Admin
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Joined {new Date(adminMember.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Members Section */}
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground mb-2">MEMBERS</h3>
              <div className="space-y-2">
                {filteredMembers.map(member => (
                  <div key={member.id} className="border border-border rounded-xl p-4 hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-3">
                      <Avatar className="w-12 h-12">
                        <AvatarFallback className="text-lg font-bold">
                          {member.name.charAt(0)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{member.name}</span>
                          <span className="text-sm text-muted-foreground">{member.handle}</span>
                          <Badge variant="secondary" className="text-xs">Member</Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Joined {new Date(member.joinedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </p>
                      </div>
                      <div className="relative">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowMemberMenu(showMemberMenu === member.id ? null : member.id)}
                          className="h-8 w-8 p-0"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                        
                        {showMemberMenu === member.id && (
                          <div className="absolute right-0 top-full mt-1 w-48 bg-background border border-border rounded-lg shadow-lg overflow-hidden z-50">
                            <button
                              onClick={() => handleMakeAdmin(member.id)}
                              className="w-full px-4 py-2 text-left text-sm hover:bg-muted/30 flex items-center gap-2"
                            >
                              <Crown className="w-4 h-4" />
                              Make Admin
                            </button>
                            <button
                              onClick={() => handleMuteMember(member.id)}
                              className="w-full px-4 py-2 text-left text-sm hover:bg-muted/30 flex items-center gap-2"
                            >
                              <VolumeX className="w-4 h-4" />
                              Mute
                            </button>
                            <button
                              onClick={() => handleRemoveMember(member.id)}
                              className="w-full px-4 py-2 text-left text-sm hover:bg-muted/30 flex items-center gap-2 text-red-500"
                            >
                              <UserX className="w-4 h-4" />
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Admin Transfer Warning */}
            <div className="border border-amber-500/50 bg-amber-500/10 rounded-xl p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-amber-500">Transfer Admin Role</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    If you want to leave this club, you must first transfer the admin role to another member. 
                    Click the ··· menu next to any member and select "Make Admin".
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* REQUESTS TAB */}
        {activeTab === 'requests' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">Join Requests</h2>
            {club.isPrivate ? (
              <div className="border border-border rounded-xl p-8 text-center">
                <p className="text-muted-foreground">
                  Pending join requests will appear here.
                </p>
                <p className="text-sm text-muted-foreground mt-2">
                  No pending requests at the moment.
                </p>
              </div>
            ) : (
              <div className="border border-border rounded-xl p-8 text-center">
                <p className="text-muted-foreground">
                  This is a public club. Members join automatically — no approval needed.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ANNOUNCEMENTS TAB */}
        {activeTab === 'announcements' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold">Announcements</h2>
              <Button
                onClick={() => setShowAnnouncementComposer(true)}
                className="rounded-full"
              >
                + New Announcement
              </Button>
            </div>

            {announcements.length === 0 ? (
              <div className="border border-border rounded-xl p-8 text-center">
                <p className="text-muted-foreground">No announcements yet.</p>
                <p className="text-sm text-muted-foreground mt-2">
                  Create your first announcement to notify all members.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {announcements.map(announcement => (
                  <div key={announcement.id} className="border border-border rounded-xl p-4">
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
                            {formatDate(announcement.createdAt)}
                          </span>
                        </div>
                        <p className="text-base mb-3">{announcement.content}</p>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span>💬 {announcement.comments}</span>
                          <span>❤️ {announcement.likes}</span>
                          <button
                            onClick={() => handleDeleteAnnouncement(announcement.id)}
                            className="ml-auto text-red-500 hover:text-red-600"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* RULES TAB */}
        {activeTab === 'rules' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold">Club Rules</h2>
            <div className="space-y-4">
              <Textarea
                value={clubRules}
                onChange={(e) => setClubRules(e.target.value)}
                placeholder="Enter club rules (one per line)..."
                className="min-h-[300px]"
              />
              <Button onClick={handleSaveSettings} className="rounded-full">
                Save Rules
              </Button>
            </div>
          </div>
        )}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold">Club Settings</h2>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Club Name</label>
                <Input
                  value={clubName}
                  onChange={(e) => setClubName(e.target.value)}
                  placeholder="Club name"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Description</label>
                <Textarea
                  value={clubDescription}
                  onChange={(e) => setClubDescription(e.target.value)}
                  placeholder="Club description"
                  className="min-h-[100px]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Category</label>
                <Input
                  value={clubCategory}
                  onChange={(e) => setClubCategory(e.target.value)}
                  placeholder="Category"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Visibility</label>
                <div className="flex gap-4">
                  <Button
                    variant={clubVisibility === 'public' ? 'default' : 'outline'}
                    onClick={() => setClubVisibility('public')}
                    className="flex-1"
                  >
                    Public
                  </Button>
                  <Button
                    variant={clubVisibility === 'private' ? 'default' : 'outline'}
                    onClick={() => setClubVisibility('private')}
                    className="flex-1"
                  >
                    Private
                  </Button>
                </div>
              </div>

              <Button onClick={handleSaveSettings} className="w-full rounded-full">
                Save Changes
              </Button>
            </div>

            {/* Danger Zone */}
            <div className="border border-red-500/50 bg-red-500/10 rounded-xl p-4 mt-8">
              <h3 className="font-semibold text-red-500 mb-2">Danger Zone</h3>
              <p className="text-sm text-muted-foreground mb-4">
                Once you delete a club, there is no going back. Please be certain.
              </p>
              <Button variant="destructive" className="rounded-full">
                🗑️ Delete Club
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Announcement Composer Modal */}
      {showAnnouncementComposer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowAnnouncementComposer(false);
              setAnnouncementText('');
            }
          }}
        >
          <div
            className="bg-background border border-border rounded-2xl w-full max-w-2xl mx-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-border">
              <button
                onClick={() => {
                  setShowAnnouncementComposer(false);
                  setAnnouncementText('');
                }}
                className="text-foreground hover:text-muted-foreground"
              >
                <X className="h-5 w-5" />
              </button>
              <h3 className="text-lg font-bold">New Announcement</h3>
              <Button
                onClick={handlePostAnnouncement}
                disabled={!announcementText.trim()}
                className="rounded-full"
              >
                Post
              </Button>
            </div>
            <div className="p-4">
              <Textarea
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                placeholder="Write an announcement for your members..."
                maxLength={500}
                className="min-h-[120px] border-none focus-visible:ring-0 resize-none"
              />
              <div className="text-sm text-muted-foreground text-right mt-2">
                {announcementText.length}/500
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {showToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-bottom-4">
          <div className="bg-primary text-primary-foreground px-6 py-3 rounded-full shadow-lg">
            <span className="text-sm font-medium">{showToast}</span>
          </div>
        </div>
      )}
    </div>
  );
}