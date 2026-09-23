import React, { useState } from 'react';
import { 
  X, 
  Users, 
  UserCheck, 
  UserX, 
  Flag, 
  Trash2, 
  Eye,
  Settings,
  Crown,
  Shield,
  AlertTriangle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

interface Club {
  id: string;
  name: string;
  description: string;
  category: string;
  memberCount: number;
  isPrivate: boolean;
  requiresApproval: boolean;
  coverImage?: string;
  avatar: string;
  isJoined: boolean;
  isVerified?: boolean;
  ownerId: string;
  adminIds: string[];
  pendingRequests?: string[];
  reportedPosts?: string[];
  recentMembers: Array<{
    id: string;
    name: string;
    avatar: string;
  }>;
  tags: string[];
  activityLevel: 'high' | 'medium' | 'low';
}

interface ManageClubModalProps {
  isOpen: boolean;
  onClose: () => void;
  clubs: Club[];
}

// Mock data for pending requests and reported posts
const mockPendingUsers = [
  { id: 'u5', name: 'John Doe', username: 'johndoe', avatar: '/api/placeholder/40/40', requestDate: '2026-02-15' },
  { id: 'u6', name: 'Jane Smith', username: 'janesmith', avatar: '/api/placeholder/40/40', requestDate: '2026-02-14' },
  { id: 'u7', name: 'Mike Johnson', username: 'mikej', avatar: '/api/placeholder/40/40', requestDate: '2026-02-13' },
];

const mockReportedPosts = [
  { 
    id: 'post1', 
    content: 'This is a reported post that violates community guidelines...', 
    author: 'BadUser123',
    reportReason: 'Spam',
    reportDate: '2026-02-15',
    reportCount: 3
  },
  { 
    id: 'post2', 
    content: 'Another inappropriate post that needs moderation...', 
    author: 'TrollUser456',
    reportReason: 'Harassment',
    reportDate: '2026-02-14',
    reportCount: 5
  },
];

export function ManageClubModal({ isOpen, onClose, clubs }: ManageClubModalProps) {
  const [selectedClub, setSelectedClub] = useState<Club | null>(clubs[0] || null);
  const [activeTab, setActiveTab] = useState('requests');

  if (!isOpen) return null;

  const handleApproveRequest = (userId: string) => {
    console.log('Approving join request for user:', userId);
    // In real app, this would be an API call
    alert(`Approved join request for user ${userId}`);
  };

  const handleRejectRequest = (userId: string) => {
    console.log('Rejecting join request for user:', userId);
    // In real app, this would be an API call
    alert(`Rejected join request for user ${userId}`);
  };

  const handleRemovePost = (postId: string) => {
    console.log('Removing reported post:', postId);
    // In real app, this would be an API call
    alert(`Removed post ${postId} from club`);
  };

  const handleDismissReport = (postId: string) => {
    console.log('Dismissing report for post:', postId);
    // In real app, this would be an API call
    alert(`Dismissed report for post ${postId}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border">
          <div className="flex items-center gap-3">
            <Settings className="w-6 h-6 text-primary" />
            <h2 className="text-2xl font-bold">Manage Clubs</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-8 w-8 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex h-[calc(90vh-120px)]">
          {/* Club Selection Sidebar */}
          <div className="w-80 border-r border-border p-4 overflow-y-auto">
            <h3 className="font-semibold mb-4 flex items-center gap-2">
              <Crown className="w-4 h-4 text-primary" />
              Your Clubs
            </h3>
            <div className="space-y-2">
              {clubs.map((club) => (
                <div
                  key={club.id}
                  className={`p-3 rounded-lg cursor-pointer transition-colors ${
                    selectedClub?.id === club.id ? 'bg-primary/10 border border-primary/20' : 'hover:bg-muted/50'
                  }`}
                  onClick={() => setSelectedClub(club)}
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="w-10 h-10">
                      <AvatarImage src={club.avatar} />
                      <AvatarFallback>{club.name.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium truncate">{club.name}</h4>
                      <p className="text-sm text-muted-foreground">
                        {club.memberCount} members
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    {club.pendingRequests && club.pendingRequests.length > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {club.pendingRequests.length} pending
                      </Badge>
                    )}
                    {club.reportedPosts && club.reportedPosts.length > 0 && (
                      <Badge variant="destructive" className="text-xs">
                        {club.reportedPosts.length} reports
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 overflow-y-auto">
            {selectedClub ? (
              <div className="p-6">
                {/* Club Header */}
                <div className="flex items-center gap-4 mb-6">
                  <Avatar className="w-16 h-16">
                    <AvatarImage src={selectedClub.avatar} />
                    <AvatarFallback className="text-lg">{selectedClub.name.charAt(0)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      {selectedClub.name}
                      {selectedClub.isVerified && <Crown className="w-5 h-5 text-primary" />}
                    </h3>
                    <p className="text-muted-foreground">{selectedClub.memberCount} members</p>
                  </div>
                </div>

                {/* Management Tabs */}
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="requests" className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4" />
                      Join Requests
                      {mockPendingUsers.length > 0 && (
                        <Badge variant="secondary" className="ml-1 text-xs">
                          {mockPendingUsers.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="reports" className="flex items-center gap-2">
                      <Flag className="w-4 h-4" />
                      Reported Posts
                      {mockReportedPosts.length > 0 && (
                        <Badge variant="destructive" className="ml-1 text-xs">
                          {mockReportedPosts.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                    <TabsTrigger value="settings" className="flex items-center gap-2">
                      <Settings className="w-4 h-4" />
                      Settings
                    </TabsTrigger>
                  </TabsList>

                  {/* Join Requests Tab */}
                  <TabsContent value="requests" className="mt-6">
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <UserCheck className="w-5 h-5" />
                          Pending Join Requests
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        {mockPendingUsers.length > 0 ? (
                          <div className="space-y-4">
                            {mockPendingUsers.map((user) => (
                              <div key={user.id} className="flex items-center justify-between p-4 border border-border rounded-lg">
                                <div className="flex items-center gap-3">
                                  <Avatar className="w-10 h-10">
                                    <AvatarImage src={user.avatar} />
                                    <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <h4 className="font-medium">{user.name}</h4>
                                    <p className="text-sm text-muted-foreground">@{user.username}</p>
                                    <p className="text-xs text-muted-foreground">Requested on {user.requestDate}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleRejectRequest(user.id)}
                                  >
                                    <UserX className="w-4 h-4 mr-1" />
                                    Reject
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => handleApproveRequest(user.id)}
                                  >
                                    <UserCheck className="w-4 h-4 mr-1" />
                                    Approve
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-8">
                            <UserCheck className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                            <p className="text-muted-foreground">No pending join requests</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* Reported Posts Tab */}
                  <TabsContent value="reports" className="mt-6">
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Flag className="w-5 h-5" />
                          Reported Posts
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        {mockReportedPosts.length > 0 ? (
                          <div className="space-y-4">
                            {mockReportedPosts.map((post) => (
                              <div key={post.id} className="p-4 border border-border rounded-lg">
                                <div className="flex items-start justify-between mb-3">
                                  <div className="flex items-center gap-2">
                                    <Badge variant="destructive" className="text-xs">
                                      {post.reportReason}
                                    </Badge>
                                    <span className="text-sm text-muted-foreground">
                                      {post.reportCount} reports
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      {post.reportDate}
                                    </span>
                                  </div>
                                </div>
                                <div className="mb-3">
                                  <p className="text-sm font-medium mb-1">@{post.author}</p>
                                  <p className="text-sm text-muted-foreground line-clamp-2">
                                    {post.content}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleDismissReport(post.id)}
                                  >
                                    <Eye className="w-4 h-4 mr-1" />
                                    Dismiss Report
                                  </Button>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    onClick={() => handleRemovePost(post.id)}
                                  >
                                    <Trash2 className="w-4 h-4 mr-1" />
                                    Remove Post
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-8">
                            <Flag className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                            <p className="text-muted-foreground">No reported posts</p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* Settings Tab */}
                  <TabsContent value="settings" className="mt-6">
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Settings className="w-5 h-5" />
                          Club Settings
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-6">
                          <div>
                            <h4 className="font-medium mb-2">Privacy Settings</h4>
                            <div className="space-y-2">
                              <label className="flex items-center gap-2">
                                <input 
                                  type="checkbox" 
                                  checked={selectedClub.isPrivate}
                                  className="rounded"
                                />
                                <span className="text-sm">Private Club</span>
                              </label>
                              <label className="flex items-center gap-2">
                                <input 
                                  type="checkbox" 
                                  checked={selectedClub.requiresApproval}
                                  className="rounded"
                                />
                                <span className="text-sm">Require approval to join</span>
                              </label>
                            </div>
                          </div>
                          
                          <Separator />
                          
                          <div>
                            <h4 className="font-medium mb-2 text-destructive flex items-center gap-2">
                              <AlertTriangle className="w-4 h-4" />
                              Danger Zone
                            </h4>
                            <Button variant="destructive" size="sm">
                              Delete Club
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>
                </Tabs>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <Crown className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
                  <p className="text-muted-foreground">Select a club to manage</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}