import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Users, Lock, Check, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fetchUserByUsername } from '@/lib/api/users';
import { ApiUser } from '@/lib/api/auth';
import {
  acceptFollowRequest,
  declineFollowRequest,
  fetchPendingFollowRequests,
  isFollowerOf,
  type FollowRequester,
} from '@/lib/api/follows';
import { supabase } from '@/lib/supabaseClient';

interface UserListItem {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  bio: string;
  isVerified: boolean;
}

async function fetchFollowers(userId: string): Promise<UserListItem[]> {
  const { data, error } = await supabase
    .from('follows')
    .select('follower:users!follows_follower_id_fkey(id, name, username, avatar_url, bio, is_verified)')
    .eq('followed_id', userId)
    .eq('status', 'accepted')
    .order('created_at', { ascending: false });
  if (error) return [];
  return ((data ?? []) as unknown as Array<{
    follower: { id: string; name: string; username: string; avatar_url: string | null; bio: string; is_verified: boolean };
  }>).map((r) => ({
    id: r.follower.id,
    name: r.follower.name,
    username: r.follower.username,
    avatar: r.follower.avatar_url,
    bio: r.follower.bio,
    isVerified: r.follower.is_verified,
  }));
}

async function fetchFollowing(userId: string): Promise<UserListItem[]> {
  const { data, error } = await supabase
    .from('follows')
    .select('followed:users!follows_followed_id_fkey(id, name, username, avatar_url, bio, is_verified)')
    .eq('follower_id', userId)
    .eq('status', 'accepted')
    .order('created_at', { ascending: false });
  if (error) return [];
  return ((data ?? []) as unknown as Array<{
    followed: { id: string; name: string; username: string; avatar_url: string | null; bio: string; is_verified: boolean };
  }>).map((r) => ({
    id: r.followed.id,
    name: r.followed.name,
    username: r.followed.username,
    avatar: r.followed.avatar_url,
    bio: r.followed.bio,
    isVerified: r.followed.is_verified,
  }));
}

export default function FollowersFollowing() {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') || 'followers';
  const { user: currentUser } = useAuth();

  const [profileUser, setProfileUser] = useState<ApiUser | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [followers, setFollowers] = useState<UserListItem[]>([]);
  const [following, setFollowing] = useState<UserListItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<FollowRequester[]>([]);
  const [viewerIsFollower, setViewerIsFollower] = useState<boolean>(false);
  const [pendingBusy, setPendingBusy] = useState<Record<string, boolean>>({});

  const isOwnProfile = !!(currentUser && profileUser && currentUser.id === profileUser.id);
  const profileIsPrivate = !!profileUser?.isPrivate;
  const canSeeLists = !profileIsPrivate || isOwnProfile || viewerIsFollower;
  // Show Requests tab when the owner's account is private OR when stale pending
  // requests still exist (e.g. account just toggled back to public).
  const showRequestsTab = isOwnProfile && (profileIsPrivate || pendingRequests.length > 0);

  // The active tab: if user requested 'requests' but isn't allowed, fall back to followers.
  const activeTab = requestedTab === 'requests' && !showRequestsTab ? 'followers' : requestedTab;

  const loadAll = useCallback(async () => {
    if (!username) return;
    setProfileLoading(true);
    try {
      const u = await fetchUserByUsername(username);
      setProfileUser(u);
      const isPrivate = u.isPrivate;
      const ownProfile = currentUser?.id === u.id;
      const viewerFollows = currentUser && !ownProfile
        ? await isFollowerOf(currentUser.id, u.id)
        : false;
      setViewerIsFollower(viewerFollows);
      const allowed = !isPrivate || ownProfile || viewerFollows;
      if (allowed) {
        const [fers, fing] = await Promise.all([fetchFollowers(u.id), fetchFollowing(u.id)]);
        setFollowers(fers);
        setFollowing(fing);
      } else {
        setFollowers([]);
        setFollowing([]);
      }
      if (ownProfile && isPrivate) {
        const reqs = await fetchPendingFollowRequests();
        setPendingRequests(reqs);
      } else {
        setPendingRequests([]);
      }
    } catch {
      setProfileUser(null);
    } finally {
      setProfileLoading(false);
    }
  }, [username, currentUser]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function markFollowRequestNotifRead(actorId: string) {
    if (!currentUser?.id) return;
    try {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', currentUser.id)
        .eq('actor_id', actorId)
        .eq('type', 'follow_request')
        .eq('is_read', false);
    } catch {
      /* non-critical */
    }
  }

  async function handleAccept(req: FollowRequester) {
    setPendingBusy((b) => ({ ...b, [req.id]: true }));
    try {
      await acceptFollowRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      // The newly accepted user is now a follower — refresh that list.
      if (profileUser) setFollowers(await fetchFollowers(profileUser.id));
      void markFollowRequestNotifRead(req.id);
    } finally {
      setPendingBusy((b) => ({ ...b, [req.id]: false }));
    }
  }

  async function handleDecline(req: FollowRequester) {
    setPendingBusy((b) => ({ ...b, [req.id]: true }));
    try {
      await declineFollowRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      void markFollowRequestNotifRead(req.id);
    } finally {
      setPendingBusy((b) => ({ ...b, [req.id]: false }));
    }
  }

  if (profileLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Loading…</p>
      </div>
    );
  }
  if (!profileUser) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">User not found</p>
      </div>
    );
  }

  const renderUserCard = (user: UserListItem) => (
    <div
      key={user.id}
      className="p-4 hover:bg-muted/50 cursor-pointer transition-colors"
      onClick={() => navigate(`/profile/${user.username}`)}
    >
      <div className="flex items-start gap-3">
        <Avatar className="w-12 h-12">
          <AvatarImage src={user.avatar ?? undefined} />
          <AvatarFallback>{user.name[0]}</AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1">
            <span className="font-semibold truncate">{user.name}</span>
            {user.isVerified && <CheckCircle2 className="w-4 h-4 text-[#1D9BF0] flex-shrink-0" />}
          </div>
          <p className="text-sm text-muted-foreground">@{user.username}</p>
          {user.bio && <p className="text-sm mt-1 line-clamp-2">{user.bio}</p>}
        </div>
      </div>
    </div>
  );

  const privateGate = (
    <div className="py-16 text-center px-6">
      <Lock className="w-12 h-12 mx-auto mb-4 text-muted-foreground/40" />
      <h3 className="text-lg font-semibold mb-2">This account is private</h3>
      <p className="text-sm text-muted-foreground max-w-sm mx-auto">
        Follow @{profileUser.username} to see their followers and following.
      </p>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)} className="p-2 hover:bg-muted rounded-full">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-xl font-bold">{profileUser.name}</h1>
            <p className="text-sm text-muted-foreground">@{profileUser.username}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-2xl mx-auto">
        <Tabs defaultValue={activeTab} className="w-full">
          <TabsList className="w-full justify-start rounded-none border-b bg-transparent h-auto p-0">
            <TabsTrigger
              value="followers"
              className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent py-4"
            >
              <span className="font-semibold">{profileUser.followers} Followers</span>
            </TabsTrigger>
            <TabsTrigger
              value="following"
              className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent py-4"
            >
              <span className="font-semibold">{profileUser.following} Following</span>
            </TabsTrigger>
            {showRequestsTab && (
              <TabsTrigger
                value="requests"
                className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent py-4"
              >
                <span className="font-semibold">
                  Requests{pendingRequests.length > 0 ? ` · ${pendingRequests.length}` : ''}
                </span>
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="followers" className="m-0">
            <div className="divide-y">
              {!canSeeLists ? (
                privateGate
              ) : followers.length > 0 ? (
                followers.map(renderUserCard)
              ) : (
                <div className="py-16 text-center">
                  <Users className="w-16 h-16 mx-auto mb-4 text-muted-foreground/30" />
                  <h3 className="text-xl font-semibold mb-2">No followers</h3>
                  <p className="text-muted-foreground">
                    When someone follows this account, they'll show up here.
                  </p>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="following" className="m-0">
            <div className="divide-y">
              {!canSeeLists ? (
                privateGate
              ) : following.length > 0 ? (
                following.map(renderUserCard)
              ) : (
                <div className="py-16 text-center">
                  <Users className="w-16 h-16 mx-auto mb-4 text-muted-foreground/30" />
                  <h3 className="text-xl font-semibold mb-2">Not following anyone</h3>
                  <p className="text-muted-foreground">
                    When this account follows someone, they'll show up here.
                  </p>
                </div>
              )}
            </div>
          </TabsContent>

          {showRequestsTab && (
            <TabsContent value="requests" className="m-0">
              <div className="divide-y">
                {pendingRequests.length === 0 ? (
                  <div className="py-16 text-center">
                    <Users className="w-16 h-16 mx-auto mb-4 text-muted-foreground/30" />
                    <h3 className="text-xl font-semibold mb-2">No pending requests</h3>
                    <p className="text-muted-foreground">When someone asks to follow you, they'll show up here.</p>
                  </div>
                ) : (
                  pendingRequests.map((req) => (
                    <div key={req.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <Avatar className="w-12 h-12 cursor-pointer" onClick={() => navigate(`/profile/${req.username}`)}>
                          <AvatarImage src={req.avatar ?? undefined} />
                          <AvatarFallback>{req.name[0]}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => navigate(`/profile/${req.username}`)}>
                          <div className="flex items-center gap-1">
                            <span className="font-semibold truncate">{req.name}</span>
                            {req.isVerified && <CheckCircle2 className="w-4 h-4 text-[#1D9BF0] flex-shrink-0" />}
                          </div>
                          <p className="text-sm text-muted-foreground">@{req.username}</p>
                          {req.bio && <p className="text-sm mt-1 line-clamp-2">{req.bio}</p>}
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          <button
                            aria-label="Accept and follow back"
                            title="Accept & follow back"
                            onClick={() => handleAccept(req)}
                            disabled={!!pendingBusy[req.id]}
                            className="w-9 h-9 rounded-full bg-[#1D9BF0] text-white flex items-center justify-center disabled:opacity-50 hover:bg-[#1a8cd8] transition-colors"
                          >
                            <Check className="w-5 h-5" />
                          </button>
                          <button
                            aria-label="Decline"
                            title="Decline"
                            onClick={() => handleDecline(req)}
                            disabled={!!pendingBusy[req.id]}
                            className="w-9 h-9 rounded-full bg-muted text-foreground flex items-center justify-center disabled:opacity-50 hover:bg-muted/70 transition-colors"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  );
}
