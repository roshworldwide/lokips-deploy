import { track } from '@/lib/analytics/analytics';
import React, { useState, useEffect } from 'react';
import { Search, ArrowLeft, Users, Hash, Zap, Briefcase, MapPin, Clock, DollarSign } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import { PostCard, AIToolCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { searchAll, type SearchResults } from '@/lib/api/search';
import { adaptApiPost } from '@/lib/api/posts';
import { adaptApiTool } from '@/lib/api/tools';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import type { Post } from '@/lib/index';
import { SubscriptionBadge, normalizeTier, getUserSubscriptionTier } from '@/components/VerifiedBadge';

interface SearchResult {
  id: string;
  type: 'account' | 'post' | 'aitool';
  content: any;
}

interface Account {
  id: string;
  name: string;
  username: string;
  avatar: string;
  bio: string;
  followers: number;
  isVerified: boolean;
  isFollowing: boolean;
}


interface AITool {
  id: string;
  name: string;
  description: string;
  category: string;
  rating: number;
  users: number;
  isPremium: boolean;
  logo: string;
}

const SearchResultsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  
  // ✅ FIX: Default to 'posts' tab when query is a hashtag (starts with #)
  const isHashtagSearch = query.startsWith('#') || query.startsWith('%23');
  const [activeTab, setActiveTab] = useState<'accounts' | 'posts' | 'aitools' | 'work' | 'whoToFollow'>(isHashtagSearch ? 'posts' : 'accounts');
  const [searchQuery, setSearchQuery] = useState(query);
  const [filter, setFilter] = useState<'top' | 'latest'>('top');

  // Sync searchQuery and tab when URL query param changes (e.g., hashtag click navigates here)
  useEffect(() => {
    setSearchQuery(query);
    if (query.startsWith('#') || query.startsWith('%23')) {
      setActiveTab('posts');
    }
  }, [query]);

  // Fetch EVERYTHING (posts, people, tools, jobs) from the backend whenever
  // the query changes — the tabs below render real results, not mocks.
  const [apiResults, setApiResults] = useState<SearchResults | null>(null);
  const [apiPosts, setApiPosts] = useState<Post[]>([]);
  const [apiPostsLoading, setApiPostsLoading] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!q) { setApiPosts([]); setApiResults(null); return; }
    let cancelled = false;
    setApiPostsLoading(true);
    searchAll(q, 'all', 25)
      .then((r) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const combined = [...(r.posts ?? []), ...(r.hashtagPosts ?? [])]
          .filter((p) => { if (seen.has(p.id)) return false; seen.add(p.id); return true; })
          .map(adaptApiPost);
        setApiPosts(combined);
        setApiResults(r);
      })
      .catch(() => { if (!cancelled) { setApiPosts([]); setApiResults(null); } })
      .finally(() => { if (!cancelled) setApiPostsLoading(false); });
    return () => { cancelled = true; };
  }, [query]);

  // Local follow state for the People tab (userId → following?).
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});




  // Who to Follow — real accounts relevant to the query (the backend matches
  // profiles plus authors/likers of keyword posts), most-followed first.
  const whoToFollowUsers = React.useMemo(() => {
    return (apiResults?.users ?? [])
      .filter((u) => u.id !== user?.id)
      .slice()
      .sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0))
      .slice(0, 20);
  }, [apiResults, user]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      // query_len only — same redaction rule as the Web Network search.
      track('global_search_submitted', {
        query_len: searchQuery.trim().length,
        tab: activeTab === 'aitools' ? 'web_network' : activeTab === 'accounts' ? 'people' : activeTab,
      });
      navigate(`/search/results?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleFollowToggle = (accountId: string) => {
    const isFollowing = !!followingMap[accountId];
    // Optimistic flip; revert on API failure.
    setFollowingMap((m) => ({ ...m, [accountId]: !isFollowing }));
    const req: Promise<unknown> = isFollowing ? unfollowUserApi(accountId) : followUserApi(accountId);
    req.catch(() => setFollowingMap((m) => ({ ...m, [accountId]: isFollowing })));
  };

  const tabs = [
    { id: 'accounts', label: 'People', icon: Users },
    { id: 'posts', label: 'Posts', icon: Hash },
    { id: 'aitools', label: 'Web Network', icon: Zap },
    { id: 'work', label: 'Work', icon: Briefcase },
    { id: 'whoToFollow', label: 'Who to Follow', icon: Users }
  ];

  // People tab — real users whose profile matches OR who posted/liked posts
  // containing the keyword (backend upgraded 2026-07-27).
  const renderAccounts = () => {
    if (apiPostsLoading) {
      return <div className="text-center py-12 text-muted-foreground">Searching…</div>;
    }
    const users = (apiResults?.users ?? []).filter((u) => u.id !== user?.id);
    if (users.length === 0) {
      return (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No people found for '{query}'</p>
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {users.map((account) => {
          const isFollowing = !!followingMap[account.id];
          return (
            <div key={account.id} className="bg-card rounded-lg border p-4">
              <div className="flex items-start justify-between">
                <button
                  onClick={() => {
                track('search_result_clicked', { tab: 'people', object_id: account.username });
                navigate(`/profile/${account.username}`);
              }}
                  className="flex items-start gap-3 flex-1 text-left"
                >
                  <UserAvatar
                    name={account.name}
                    imageUrl={account.avatar ?? undefined}
                    size="md"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-semibold truncate">{account.name}</span>
                      {account.isVerified && (
                        <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                          <span className="text-white text-xs">✓</span>
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">@{account.username}</p>
                    {account.bio && <p className="text-sm mt-1 line-clamp-2">{account.bio}</p>}
                  </div>
                </button>
                {user && (
                  <button
                    onClick={() => handleFollowToggle(account.id)}
                    className={cn(
                      "px-4 py-1.5 rounded-full text-sm font-medium transition-colors",
                      isFollowing
                        ? "bg-muted text-foreground hover:bg-muted/80"
                        : "bg-primary text-primary-foreground hover:bg-primary/90"
                    )}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderPosts = () => {
    if (apiPostsLoading) {
      return <div className="text-center py-12 text-muted-foreground">Searching…</div>;
    }
    if (apiPosts.length === 0) {
      return (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No posts found for '{query}'</p>
        </div>
      );
    }
    // Top = most engaged first; Latest = newest first.
    const sorted = [...apiPosts].sort((a, b) =>
      filter === 'top'
        ? (b.likes + b.comments) - (a.likes + a.comments)
        : new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    return (
      <div className="space-y-0">
        {sorted.map((post) => <PostCard key={post.id} post={post} />)}
      </div>
    );
  };

  // Web Network tab — FULL tool cards from the real catalogue (was: demo-data
  // name filtering). Backend /search now returns decorated ApiTool rows.
  const renderAITools = () => {
    if (apiPostsLoading) {
      return <div className="text-center py-12 text-muted-foreground">Searching…</div>;
    }
    const tools = (apiResults?.tools ?? []).map(adaptApiTool);
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tools.length > 0 ? (
          tools.map((tool) => (
            <AIToolCard key={tool.id} tool={tool} />
          ))
        ) : (
          <div className="col-span-2 text-center py-12">
            <p className="text-muted-foreground">No Web Network tools found for '{query}'</p>
          </div>
        )}
      </div>
    );
  };

  const renderWhoToFollow = () => (
    <div className="space-y-4">
      {whoToFollowUsers.length > 0 ? (
        whoToFollowUsers.map((user) => (
        <div key={user.id} className="bg-card rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate(`/profile/${user.username}`)}
              className="flex items-center gap-3 flex-1 text-left"
            >
              <UserAvatar 
                name={user.name}
                imageUrl={user.avatar ?? undefined}
                size="md"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-medium truncate">{user.name}</span>
                  {user.isVerified && (
                    <div className="w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                      <span className="text-white text-xs">✓</span>
                    </div>
                  )}
                  {(() => {
                    const t = normalizeTier((user as any).subscriptionTier) ?? getUserSubscriptionTier((user as any).id ?? '');
                    return t ? <SubscriptionBadge tier={t} size={13} /> : null;
                  })()}
                </div>
                <p className="text-sm text-muted-foreground truncate">@{user.username}</p>
                <p className="text-xs text-muted-foreground truncate">{user.bio}</p>
                <p className="text-xs text-muted-foreground">{user.followers.toLocaleString()} followers</p>
              </div>
            </button>
            <button
              onClick={() => handleFollowToggle(user.id)}
              className="px-4 py-1.5 bg-primary text-primary-foreground rounded-full text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              Follow
            </button>
          </div>
        </div>
      ))
      ) : (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No recommendations found for '{query}'. Try a different search.</p>
        </div>
      )}
    </div>
  );

  // ── Work / Jobs tab — real jobs from the backend search (was localStorage
  // mocks, removed per the "no mock jobs" directive) ───────────────────────
  const renderWork = () => {
    if (apiPostsLoading) {
      return <div className="text-center py-12 text-muted-foreground">Searching…</div>;
    }
    const jobs = apiResults?.jobs ?? [];

    const modeColor = (mode: string | null) => {
      if (mode === 'Remote') return 'bg-green-100 text-green-700';
      if (mode === 'Hybrid') return 'bg-blue-100 text-blue-700';
      return 'bg-gray-100 text-gray-700';
    };

    return (
      <div className="space-y-3">
        {jobs.length === 0 ? (
          <div className="text-center py-12">
            <Briefcase className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <p className="text-muted-foreground">No jobs found matching your search</p>
          </div>
        ) : (
          jobs.map((job) => (
            <div
              key={job.id}
              onClick={() => navigate('/work')}
              className="bg-card border border-border rounded-2xl p-4 hover:bg-muted/30 transition-colors cursor-pointer"
            >
              <div className="flex items-start gap-3">
                {/* Company icon */}
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                  <Briefcase className="w-5 h-5 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  {/* Title */}
                  <h3 className="font-bold text-base mb-0.5 truncate">{job.title}</h3>
                  {/* Company */}
                  {job.company && <p className="text-sm font-medium text-muted-foreground mb-2">{job.company}</p>}
                  {/* Meta row */}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground mb-2">
                    {job.location && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{job.location}</span>}
                    {job.type && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{job.type}</span>}
                  </div>
                  {/* Footer */}
                  {job.mode && (
                    <div className="flex items-center justify-end mt-1">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${modeColor(job.mode)}`}>{job.mode}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    );
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'accounts':
        return renderAccounts();
      case 'posts':
        return renderPosts();
      case 'aitools':
        return renderAITools();
      case 'work':
        return renderWork();
      case 'whoToFollow':
        return renderWhoToFollow();
      default:
        return renderAccounts();
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-50 bg-background/80 backdrop-blur border-b">
        <div className="flex items-center gap-4 p-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-muted rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1">
            <form onSubmit={handleSearch}>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-muted rounded-full border-0 focus:ring-2 focus:ring-primary focus:outline-none"
                />
              </div>
            </form>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  const name = (t: string) =>
                    t === 'aitools' ? 'web_network' : t === 'accounts' ? 'people' : t;
                  if (tab.id !== activeTab) {
                    track('search_tab_changed', {
                      from_tab: name(activeTab),
                      to_tab: name(String(tab.id)),
                    });
                  }
                  setActiveTab(tab.id as any);
                }}
                className={cn(
                  "flex-1 flex items-center justify-center gap-2 py-3 text-sm font-medium transition-colors relative",
                  activeTab === tab.id
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {activeTab === tab.id && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                )}
              </button>
            );
          })}
        </div>
        
        {/* Filter Pills (for Posts and AI Tools tabs only) */}
        {(activeTab === 'posts' || activeTab === 'aitools') && (
          <div className="flex gap-3 px-4 py-3 border-b border-border">
            <button
              onClick={() => setFilter('top')}
              className={cn(
                "inline-flex items-center justify-center px-5 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
                filter === 'top'
                  ? "bg-foreground text-background"
                  : "bg-transparent border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              Top
            </button>
            <button
              onClick={() => setFilter('latest')}
              className={cn(
                "inline-flex items-center justify-center px-5 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap",
                filter === 'latest'
                  ? "bg-foreground text-background"
                  : "bg-transparent border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              Latest
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto p-4">
        {query && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold mb-2">
              Search results for "{query}"
            </h2>
            <p className="text-sm text-muted-foreground">
              Showing results in {tabs.find(t => t.id === activeTab)?.label}
            </p>
          </div>
        )}
        
        {renderContent()}
      </div>
    </div>
  );
};

export default SearchResultsPage;