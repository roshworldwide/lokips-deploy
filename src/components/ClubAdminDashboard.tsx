import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import type { ClubDetails } from '@/data/clubsData';
import {
  approveMember,
  denyMember,
  fetchClubMembers,
  type ApiClubMember,
} from '@/lib/api/clubs';
import { apiErrorMessage } from '@/lib/apiClient';
import { formatJoinedDate } from '@/lib/index';

interface Member {
  id: string;
  name: string;
  handle: string;
  role: string;
  joinedAt: string;
}

interface Report {
  id: string;
  postId: string;
  postContent: string;
  postAuthorName: string;
  postAuthorHandle: string;
  reportedBy: string;
  reportedByHandle: string;
  reason: string;
  notes: string;
  clubId: string;
  createdAt: number;
  status: 'pending' | 'reviewed' | 'removed' | 'dismissed';
}

export function ClubAdminDashboard({ club, initialTab }: { club: ClubDetails; initialTab: string }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [members, setMembers] = useState<Member[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [showAnnouncementComposer, setShowAnnouncementComposer] = useState(false);
  const [announcementText, setAnnouncementText] = useState('');
  // Pending join requests from GET /clubs/:id/members (admin-only `pending` array).
  const [pendingRequests, setPendingRequests] = useState<ApiClubMember[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestBusy, setRequestBusy] = useState<string | null>(null);
  const [showMemberMenu, setShowMemberMenu] = useState<string | null>(null);
  const [clubRules, setClubRules] = useState('');
  const [clubSettings, setClubSettings] = useState({
    name: club.name,
    description: club.description,
    visibility: club.isPrivate ? 'private' : 'public',
  });

  useEffect(() => {
    loadMembers();
    loadAnnouncements();
    loadReports();
    setClubRules(club.rules?.map(r => `${r.title}\n${r.description}`).join('\n\n') || '');
  }, [club]);

  // Load pending join requests from the server (the viewer is owner/admin here,
  // so the members endpoint includes the `pending` array).
  useEffect(() => {
    let cancelled = false;
    setRequestsLoading(true);
    fetchClubMembers(club.id)
      .then((r) => { if (!cancelled) setPendingRequests(r.pending); })
      .catch(() => { if (!cancelled) setPendingRequests([]); })
      .finally(() => { if (!cancelled) setRequestsLoading(false); });
    return () => { cancelled = true; };
  }, [club.id]);

  async function handleRequest(userId: string, action: 'approve' | 'deny') {
    if (requestBusy) return;
    setRequestBusy(userId);
    try {
      if (action === 'approve') await approveMember(club.id, userId);
      else await denyMember(club.id, userId);
      setPendingRequests((prev) => prev.filter((p) => p.user.id !== userId));
      toast({
        title: action === 'approve' ? 'Request approved' : 'Request declined',
      });
    } catch (err) {
      toast({ title: 'Action failed', description: apiErrorMessage(err), variant: 'destructive' });
    } finally {
      setRequestBusy(null);
    }
  }

  function generateDummyMembers(): Member[] {
    const names = [
      { first: 'Emma', last: 'Johnson' }, { first: 'Liam', last: 'Williams' },
      { first: 'Olivia', last: 'Brown' }, { first: 'Noah', last: 'Jones' },
      { first: 'Ava', last: 'Garcia' }, { first: 'Ethan', last: 'Miller' },
      { first: 'Sophia', last: 'Davis' }, { first: 'Mason', last: 'Rodriguez' },
      { first: 'Isabella', last: 'Martinez' }, { first: 'James', last: 'Anderson' },
      { first: 'Mia', last: 'Taylor' }, { first: 'Benjamin', last: 'Thomas' },
      { first: 'Charlotte', last: 'Moore' }, { first: 'Lucas', last: 'Jackson' },
      { first: 'Amelia', last: 'Martin' }, { first: 'Henry', last: 'Lee' },
      { first: 'Harper', last: 'Clark' }, { first: 'Alexander', last: 'Lewis' },
      { first: 'Evelyn', last: 'Walker' }, { first: 'Daniel', last: 'Young' },
      { first: 'Aria', last: 'King' }, { first: 'Michael', last: 'Wright' },
      { first: 'Ella', last: 'Scott' }, { first: 'Sebastian', last: 'Torres' },
      { first: 'Scarlett', last: 'Hill' }, { first: 'Jack', last: 'Green' },
      { first: 'Grace', last: 'Adams' }, { first: 'Owen', last: 'Nelson' },
      { first: 'Lily', last: 'Baker' }, { first: 'Ryan', last: 'Rivera' },
    ];
    return names.map((n, i) => ({
      id: `m-${i}`,
      name: `${n.first} ${n.last}`,
      handle: `@${n.first.toLowerCase()}${n.last.toLowerCase()}`,
      role: 'Member',
      joinedAt: new Date(Date.now() - Math.random() * 180 * 24 * 60 * 60 * 1000).toLocaleDateString(),
    }));
  }

  function loadMembers() {
    const stored = JSON.parse(localStorage.getItem(`club_members_${club.id}`) || '[]');
    if (stored.length > 0) {
      setMembers(stored);
      return;
    }
    
    // List of default/mock club IDs that should have dummy members
    const DEFAULT_CLUB_IDS = [
      'ai-innovators-hub',
      'ai-innovators',
      'startup-founders-network',
      'startup-founders',
      'design-collective',
      'crypto-trading-hub',
      'fitness-warriors',
      'gaming-guild',
    ];
    
    const isDefaultClub = DEFAULT_CLUB_IDS.includes(club.id);
    const isUserCreated = club.isUserCreated === true || !isDefaultClub;
    
    if (isDefaultClub && !club.isUserCreated) {
      // Default club - generate dummy members
      const dummy = generateDummyMembers();
      localStorage.setItem(`club_members_${club.id}`, JSON.stringify(dummy));
      setMembers(dummy);
    } else {
      // User-created club - start with ONLY the owner as a member
      const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || '{}');
      const ownerMember = {
        id: currentUser.id || 'owner',
        name: currentUser.name || 'You',
        handle: `@${currentUser.username || currentUser.handle || 'user'}`,
        role: 'Admin',
        joinedAt: new Date().toLocaleDateString(),
      };
      const members = [ownerMember];
      localStorage.setItem(`club_members_${club.id}`, JSON.stringify(members));
      setMembers(members);
    }
  }

  function loadAnnouncements() {
    setAnnouncements(JSON.parse(localStorage.getItem(`club_announcements_${club.id}`) || '[]'));
  }

  function loadReports() {
    setReports(JSON.parse(localStorage.getItem(`club_reports_${club.id}`) || '[]'));
  }

  function postAnnouncement() {
    if (!announcementText.trim()) return;
    const ann = {
      id: 'ann-' + Date.now(),
      content: announcementText,
      createdAt: Date.now(),
      likes: 0,
      comments: 0,
    };
    const updated = [ann, ...announcements];
    localStorage.setItem(`club_announcements_${club.id}`, JSON.stringify(updated));
    setAnnouncements(updated);
    setAnnouncementText('');
    setShowAnnouncementComposer(false);
  }

  function removeMember(memberId: string) {
    if (!confirm('Remove this member from the club?')) return;
    const updated = members.filter(m => m.id !== memberId);
    localStorage.setItem(`club_members_${club.id}`, JSON.stringify(updated));
    setMembers(updated);
  }

  function makeAdmin(member: Member) {
    if (!confirm(`Transfer admin role to ${member.name}? You will become a regular member.`)) return;
    alert(`Admin role transferred to ${member.name}. (In production this would update the database.)`);
  }

  function deleteAnnouncement(annId: string) {
    if (!confirm('Delete this announcement?')) return;
    const updated = announcements.filter(a => a.id !== annId);
    localStorage.setItem(`club_announcements_${club.id}`, JSON.stringify(updated));
    setAnnouncements(updated);
  }

  function removeReportedPost(report: Report) {
    if (!confirm('Remove this post from the club? This cannot be undone.')) return;
    
    // Remove the post from club posts
    const clubPosts = JSON.parse(localStorage.getItem(`club_posts_${club.id}`) || '[]');
    const updatedPosts = clubPosts.filter((p: any) => p.id !== report.postId);
    localStorage.setItem(`club_posts_${club.id}`, JSON.stringify(updatedPosts));
    
    // Update report status
    updateReportStatus(report.id, 'removed');
    
    toast({
      title: "Post removed",
      description: "The post has been removed from the club.",
    });
  }

  function dismissReport(reportId: string) {
    updateReportStatus(reportId, 'dismissed');
    toast({
      title: "Report dismissed",
      description: "The report has been marked as reviewed.",
    });
  }

  function updateReportStatus(reportId: string, status: Report['status']) {
    const updated = reports.map(r => r.id === reportId ? { ...r, status } : r);
    localStorage.setItem(`club_reports_${club.id}`, JSON.stringify(updated));
    setReports(updated);
  }

  const pendingReportsCount = reports.filter(r => r.status === 'pending').length;

  const tabs = [
    { id: 'members', label: '👥 Members' },
    { id: 'requests', label: '📩 Requests', count: pendingRequests.length },
    { id: 'announcements', label: '📢 Announcements' },
    { id: 'reported', label: '🚩 Reported', count: pendingReportsCount },
    { id: 'rules', label: '📋 Rules' },
    { id: 'settings', label: '⚙️ Settings' },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border p-4">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(`/club/${club.id}`)} className="text-primary hover:underline text-sm font-semibold">
            ← Back to Club
          </button>
          <div className="text-lg font-bold">Manage: {club.name}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border overflow-x-auto no-scrollbar">
        {tabs.map(tab => (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-5 py-3 cursor-pointer text-sm whitespace-nowrap border-b-2 transition-colors relative ${
              activeTab === tab.id 
                ? 'border-primary text-foreground font-semibold' 
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.label}
            {tab.count ? (
              <span className="absolute top-2 right-1 bg-destructive text-destructive-foreground text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                {tab.count}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      {/* ==================== MEMBERS TAB ==================== */}
      {activeTab === 'members' && (
        <div className="p-5">
          <div className="mb-6">
            <div className="text-xl font-bold mb-2">Members ({members.length})</div>
            <Input type="text" placeholder="Search members..." className="w-full rounded-full bg-muted/50" />
          </div>

          {/* Admin */}
          <div className="bg-card border border-border rounded-2xl p-4 mb-3">
            <div className="flex items-center gap-3">
              <Avatar className="w-12 h-12">
                <AvatarFallback className="bg-primary text-primary-foreground text-xl font-bold">
                  {(club.admins[0]?.name || 'A').charAt(0)}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{club.admins[0]?.name || 'Admin'}</span>
                  <Badge variant="default" className="text-[10px] px-2 py-0 h-5">Admin</Badge>
                </div>
                <div className="text-sm text-muted-foreground">@{club.admins[0]?.username || 'admin'}</div>
              </div>
            </div>
          </div>

          {/* Members list */}
          {members.map(member => (
            <div key={member.id} className="bg-card border border-border rounded-2xl p-4 mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar className="w-12 h-12">
                  <AvatarFallback className="bg-muted text-muted-foreground text-lg font-semibold">
                    {member.name.charAt(0)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <div className="font-semibold">{member.name}</div>
                  <div className="text-sm text-muted-foreground">{member.handle} · Joined {formatJoinedDate(member.joinedAt)}</div>
                </div>
              </div>
              <div className="relative">
                <button onClick={() => setShowMemberMenu(showMemberMenu === member.id ? null : member.id)} className="text-muted-foreground hover:text-foreground p-2 rounded-full hover:bg-muted/50 transition-colors">
                  ···
                </button>
                {showMemberMenu === member.id && (
                  <div className="absolute right-0 top-full mt-2 w-48 bg-popover border border-border rounded-xl overflow-hidden z-50 shadow-lg">
                    <div onClick={() => { makeAdmin(member); setShowMemberMenu(null); }} className="px-4 py-3 cursor-pointer text-sm text-primary hover:bg-muted/50 transition-colors">
                      Make Admin
                    </div>
                    <div onClick={() => setShowMemberMenu(null)} className="px-4 py-3 cursor-pointer text-sm text-foreground hover:bg-muted/50 transition-colors">
                      Mute
                    </div>
                    <div onClick={() => { removeMember(member.id); setShowMemberMenu(null); }} className="px-4 py-3 cursor-pointer text-sm text-destructive hover:bg-muted/50 transition-colors">
                      Remove
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ==================== REQUESTS TAB ==================== */}
      {activeTab === 'requests' && (
        <div className="p-5">
          <div className="text-xl font-bold mb-4">Join Requests</div>
          {requestsLoading ? (
            <div className="text-center p-10 text-muted-foreground bg-card border border-border rounded-2xl">
              Loading join requests…
            </div>
          ) : pendingRequests.length === 0 ? (
            <div className="text-center p-10 text-muted-foreground bg-card border border-border rounded-2xl">
              {club.joinPolicy === 'approval'
                ? 'No pending join requests right now.'
                : 'Members join automatically — no approval needed.'}
            </div>
          ) : (
            pendingRequests.map((req) => (
              <div key={req.user.id} className="bg-card border border-border rounded-2xl p-4 mb-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="w-12 h-12 flex-shrink-0">
                    {req.user.avatar ? <AvatarImage src={req.user.avatar} alt={req.user.name} /> : null}
                    <AvatarFallback className="bg-muted text-muted-foreground text-lg font-semibold">
                      {(req.user.name || '?').charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{req.user.name}</div>
                    <div className="text-sm text-muted-foreground truncate">@{req.user.username}</div>
                  </div>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  <Button
                    size="sm"
                    className="rounded-full font-semibold"
                    disabled={requestBusy !== null}
                    onClick={() => void handleRequest(req.user.id, 'approve')}
                  >
                    {requestBusy === req.user.id ? '…' : 'Approve'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full font-semibold border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
                    disabled={requestBusy !== null}
                    onClick={() => void handleRequest(req.user.id, 'deny')}
                  >
                    Deny
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== ANNOUNCEMENTS TAB ==================== */}
      {activeTab === 'announcements' && (
        <div className="p-5">
          <div className="flex justify-between items-center mb-5">
            <div className="text-xl font-bold">Announcements</div>
            <Button onClick={() => setShowAnnouncementComposer(true)} className="rounded-full font-semibold">
              + New Announcement
            </Button>
          </div>

          {announcements.length === 0 && (
            <div className="text-center p-10 text-muted-foreground bg-card border border-border rounded-2xl">
              No announcements yet. Click "+ New Announcement" to create one.
            </div>
          )}

          {announcements.map(ann => (
            <div key={ann.id} className="bg-card border border-border rounded-2xl p-5 mb-3">
              <div className="flex justify-between items-center mb-3">
                <Badge variant="default" className="text-[10px] px-2.5 py-1">📢 ANNOUNCEMENT</Badge>
                <div className="flex gap-3 items-center">
                  <span className="text-xs text-muted-foreground">{new Date(ann.createdAt).toLocaleDateString()}</span>
                  <button onClick={() => deleteAnnouncement(ann.id)} className="text-destructive hover:text-destructive/80 transition-colors">
                    🗑️
                  </button>
                </div>
              </div>
              <div className="text-sm leading-relaxed mb-3">{ann.content}</div>
              <div className="flex gap-4 text-xs text-muted-foreground">
                <span>💬 {ann.comments}</span>
                <span>❤️ {ann.likes}</span>
              </div>
            </div>
          ))}

          {/* Announcement Composer Popup */}
          {showAnnouncementComposer && (
            <div onClick={(e) => { if (e.target === e.currentTarget) { setShowAnnouncementComposer(false); setAnnouncementText(''); } }} className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-[9999] p-4">
              <div onClick={(e) => e.stopPropagation()} className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 shadow-xl">
                <div className="flex justify-between items-center mb-5">
                  <button onClick={() => { setShowAnnouncementComposer(false); setAnnouncementText(''); }} className="text-muted-foreground hover:text-foreground text-xl">
                    ✕
                  </button>
                  <span className="text-lg font-bold">New Announcement</span>
                  <Button onClick={postAnnouncement} className="rounded-full font-semibold">
                    Post
                  </Button>
                </div>
                <div>
                  <Textarea 
                    value={announcementText} 
                    onChange={(e) => setAnnouncementText(e.target.value)} 
                    placeholder="Write an announcement for your members..." 
                    maxLength={500} 
                    className="w-full bg-transparent border-none focus-visible:ring-0 resize-none min-h-[120px] text-base p-0" 
                  />
                  <div className="text-right text-xs text-muted-foreground mt-2">
                    {500 - announcementText.length} characters remaining
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== REPORTED TAB ==================== */}
      {activeTab === 'reported' && (
        <div className="p-5">
          <div className="text-xl font-bold mb-5">Reported Posts ({pendingReportsCount} pending)</div>
          
          {reports.length === 0 && (
            <div className="text-center p-10 text-muted-foreground bg-card border border-border rounded-2xl">
              No reported posts.
            </div>
          )}

          {/* Pending Reports */}
          {reports.filter(r => r.status === 'pending').map(report => (
            <div key={report.id} className="bg-card border border-border rounded-2xl p-5 mb-4">
              <div className="flex justify-between items-center mb-4">
                <div className="bg-destructive/10 text-destructive text-xs font-bold px-2.5 py-1 rounded-md flex items-center gap-1.5">
                  <span>🚩</span> REPORTED
                </div>
                <span className="text-amber-500 text-xs font-bold">Pending</span>
              </div>
              
              <div className="mb-4">
                <div className="text-sm text-muted-foreground mb-1">Post by: <span className="text-foreground font-semibold">{report.postAuthorName}</span> {report.postAuthorHandle}</div>
                <div className="text-sm border-l-2 border-border pl-3 py-1 italic text-foreground/90">
                  "{report.postContent}"
                </div>
              </div>
              
              <div className="bg-muted/30 rounded-xl p-3 mb-4 text-sm">
                <div className="mb-1"><span className="text-muted-foreground">Reported by:</span> <span className="font-semibold">{report.reportedBy}</span> {report.reportedByHandle}</div>
                <div className="mb-1"><span className="text-muted-foreground">Reason:</span> <span className="font-medium">{report.reason}</span></div>
                {report.notes && <div className="mb-1"><span className="text-muted-foreground">Notes:</span> "{report.notes}"</div>}
                <div className="text-xs text-muted-foreground mt-2">Reported: {new Date(report.createdAt).toLocaleString()}</div>
              </div>
              
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => removeReportedPost(report)} className="rounded-full font-semibold text-xs h-8 border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground">
                  🗑️ Remove Post
                </Button>
                <Button variant="outline" onClick={() => dismissReport(report.id)} className="rounded-full font-semibold text-xs h-8">
                  ✅ Dismiss Report
                </Button>
              </div>
            </div>
          ))}

          {/* Handled Reports */}
          {reports.filter(r => r.status !== 'pending').length > 0 && (
            <div className="mt-8">
              <div className="flex items-center gap-4 mb-4">
                <div className="h-px bg-border flex-1"></div>
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Previously handled</div>
                <div className="h-px bg-border flex-1"></div>
              </div>
              
              <div className="bg-card border border-border rounded-2xl overflow-hidden">
                {reports.filter(r => r.status !== 'pending').map((report, idx, arr) => (
                  <div key={report.id} className={`p-4 text-sm flex justify-between items-center ${idx !== arr.length - 1 ? 'border-b border-border' : ''}`}>
                    <div>
                      <span className="text-muted-foreground">Post by {report.postAuthorHandle} — </span>
                      <span className={report.status === 'removed' ? 'text-destructive font-medium' : 'text-muted-foreground font-medium'}>
                        {report.status === 'removed' ? 'Removed' : 'Dismissed'}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(report.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== RULES TAB ==================== */}
      {activeTab === 'rules' && (
        <div className="p-5">
          <div className="text-xl font-bold mb-4">Club Rules</div>
          <Textarea 
            value={clubRules} 
            onChange={(e) => setClubRules(e.target.value)} 
            placeholder="Enter club rules..." 
            className="w-full min-h-[300px] bg-card border-border rounded-xl text-sm resize-y" 
          />
          <Button onClick={() => toast({ title: "Rules saved!" })} className="mt-4 rounded-full font-semibold">
            Save Rules
          </Button>
        </div>
      )}

      {/* ==================== SETTINGS TAB ==================== */}
      {activeTab === 'settings' && (
        <div className="p-5">
          <div className="text-xl font-bold mb-5">Club Settings</div>
          <div className="max-w-2xl">
            <div className="mb-5">
              <label className="block mb-2 text-sm font-semibold">Club Name</label>
              <Input type="text" value={clubSettings.name} onChange={(e) => setClubSettings({ ...clubSettings, name: e.target.value })} className="bg-card border-border" />
            </div>
            <div className="mb-5">
              <label className="block mb-2 text-sm font-semibold">Club ID (cannot be changed)</label>
              <Input type="text" value={club.id} disabled className="bg-muted/50 border-border text-muted-foreground" />
            </div>
            <div className="mb-5">
              <label className="block mb-2 text-sm font-semibold">Description</label>
              <Textarea value={clubSettings.description} onChange={(e) => setClubSettings({ ...clubSettings, description: e.target.value })} className="min-h-[100px] bg-card border-border resize-y" />
            </div>
            <div className="mb-6">
              <label className="block mb-2 text-sm font-semibold">Visibility</label>
              <div className="flex gap-3">
                <button 
                  onClick={() => setClubSettings({ ...clubSettings, visibility: 'public' })} 
                  className={`flex-1 py-2.5 rounded-xl border font-semibold transition-colors ${clubSettings.visibility === 'public' ? 'bg-primary border-primary text-primary-foreground' : 'bg-card border-border text-foreground hover:bg-muted/50'}`}
                >
                  🌐 Public
                </button>
                <button 
                  onClick={() => setClubSettings({ ...clubSettings, visibility: 'private' })} 
                  className={`flex-1 py-2.5 rounded-xl border font-semibold transition-colors ${clubSettings.visibility === 'private' ? 'bg-primary border-primary text-primary-foreground' : 'bg-card border-border text-foreground hover:bg-muted/50'}`}
                >
                  🔒 Private
                </button>
              </div>
            </div>
            <Button onClick={() => toast({ title: "Settings saved!" })} className="rounded-full font-semibold px-6">
              Save Changes
            </Button>

            <div className="mt-10 p-5 bg-card border border-destructive/50 rounded-2xl">
              <div className="text-base font-bold text-destructive mb-3">Danger Zone</div>
              <Button 
                variant="outline" 
                className="rounded-full font-semibold border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground"
                onClick={() => { 
                  if (confirm('Delete this club permanently? This cannot be undone.')) { 
                    toast({ title: "Club deleted", description: "(In production this would remove from database.)" }); 
                    navigate('/clubs'); 
                  } 
                }}
              >
                🗑️ Delete Club
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}