import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Users, Lock, Check, X, Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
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
  removeFollowerApi,
  unfollowUserApi,
  type FollowRequester,
} from '@/lib/api/follows';
import { apiErrorMessage, apiGet } from '@/lib/apiClient';
import { SubscriptionBadge, normalizeTier, getUserSubscriptionTier } from '@/components/VerifiedBadge';

interface UserListItem {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  bio: string;
  isVerified: boolean;
}

interface FollowsListResponse {
  users: Array<{ id: string; name: string; username: string; avatar: string | null; bio: string; isVerified: boolean }>;
}

async function fetchFollowers(userId: string): Promise<UserListItem[]> {
  try {
    const r = await apiGet<FollowsListResponse>(`/users/${encodeURIComponent(userId)}/followers`);
    return r.users;
  } catch {
    return [];
  }
}

async function fetchFollowing(userId: string): Promise<UserListItem[]> {
  try {
    const r = await apiGet<FollowsListResponse>(`/users/${encodeURIComponent(userId)}/following`);
    return r.users;
  } catch {
    return [];
  }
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
  /** id of the row whose Remove/Unfollow request is in flight. */
  const [busyId, setBusyId] = useState<string | null>(null);
  const { toast } = useToast();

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

  async function handleAccept(req: FollowRequester) {
    setPendingBusy((b) => ({ ...b, [req.id]: true }));
    try {
      await acceptFollowRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      // The newly accepted user is now a follower — refresh that list.
      if (profileUser) setFollowers(await fetchFollowers(profileUser.id));
    } finally {
      setPendingBusy((b) => ({ ...b, [req.id]: false }));
    }
  }

  async function handleDecline(req: FollowRequester) {
    setPendingBusy((b) => ({ ...b, [req.id]: true }));
    try {
      await declineFollowRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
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

  /**
   * On your OWN lists you can manage the relationship inline:
   *  • Followers  → "Remove" drops their follow of you.
   *  • Following  → "Unfollow" stops following them.
   * Both update the list instantly (optimistic removal) and roll back if the
   * request fails, instead of waiting for a refetch.
   */
  const isMyList = currentUser?.id === profileUser.id;

  const removeFollower = async (target: UserListItem) => {
    setFollowers((prev) => prev.filter((u) => u.id !== target.id));
    setBusyId(target.id);
    try {
      await removeFollowerApi(target.id);
      toast({ title: `Removed @${target.username}`, description: 'They no longer follow you.' });
    } catch (e) {
      setFollowers((prev) => [target, ...prev]); // rollback
      toast({ title: 'Error', description: apiErrorMessage(e), variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const unfollow = async (target: UserListItem) => {
    setFollowing((prev) => prev.filter((u) => u.id !== target.id));
    setBusyId(target.id);
    try {
      await unfollowUserApi(target.id);
      toast({ title: `Unfollowed @${target.username}` });
    } catch (e) {
      setFollowing((prev) => [target, ...prev]); // rollback
      toast({ title: 'Error', description: apiErrorMessage(e), variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const renderUserCard = (user: UserListItem, listKind: 'followers' | 'following' = 'followers') => (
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
            {(() => {
              const t = normalizeTier((user as any).subscriptionTier) ?? getUserSubscriptionTier(user.id);
              return t ? <SubscriptionBadge tier={t} size={13} /> : null;
            })()}
          </div>
          <p className="text-sm text-muted-foreground">@{user.username}</p>
          {user.bio && <p className="text-sm mt-1 line-clamp-2">{user.bio}</p>}
        </div>
        {isMyList && user.id !== currentUser?.id && (
          <Button
            variant="outline"
            size="sm"
            className="flex-shrink-0"
            disabled={busyId === user.id}
            onClick={(e) => {
              e.stopPropagation();
              if (listKind === 'followers') void removeFollower(user);
              else void unfollow(user);
            }}
          >
            {busyId === user.id
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : listKind === 'followers' ? 'Remove' : 'Unfollow'}
          </Button>
        )}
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
                followers.map((u) => renderUserCard(u, 'followers'))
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
                following.map((u) => renderUserCard(u, 'following'))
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
