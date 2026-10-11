import React, { useState, useEffect, useRef } from 'react';
import { Search, ArrowLeft, Users, Hash, Globe, Clapperboard } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
// `requestAuthPrompt`, not `useAuthGate`: SearchPage's tests render this page
// on its own, without the provider, and the hook throws outside it. The window
// event works either way.
import { requestAuthPrompt } from '@/contexts/AuthGateContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { PostCard, AIToolCard } from '@/components/Cards';
import { Button } from '@/components/ui/button';
import { searchAll, type SearchResults } from '@/lib/api/search';
import { adaptApiPost } from '@/lib/api/posts';
import { adaptApiTool } from '@/lib/api/tools';
import { followUserApi, unfollowUserApi } from '@/lib/api/follows';
import { ClipGrid } from '@/components/feed/ClipGrid';
import type { Post } from '@/lib/index';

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

type ResultsTab = 'posts' | 'accounts' | 'aitools' | 'clips';

const SearchResultsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';

  // Posts is first and the default. The tab lives in the URL (`&tab=clips`)
  // so coming Back from a clip lands on the Clips tab again; a new search
  // navigates without it and starts on Posts.
  const tabParam = searchParams.get('tab');
  const activeTab: ResultsTab = tabParam === 'accounts' || tabParam === 'aitools' || tabParam === 'clips' ? tabParam : 'posts';
  const setActiveTab = (tab: ResultsTab) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === 'posts') next.delete('tab');
      else next.set('tab', tab);
      return next;
    }, { replace: true });
  const [searchQuery, setSearchQuery] = useState(query);
  const [filter, setFilter] = useState<'top' | 'latest'>('top');

  // Sync the input when the URL query changes (e.g. a hashtag click navigates here).
  useEffect(() => {
    setSearchQuery(query);
  }, [query]);

  // Fetch EVERYTHING (posts, people, tools) from the backend whenever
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

  // Clips tab — its own request, `GET /search?type=clips`: video posts whose
  // caption has the query as a keyword or a #hashtag, most watched first.
  // Fetched when the tab is open (once per query), so it neither slows the
  // other tabs down nor empties when another bucket of `type=all` fails.
  const [clipsFor, setClipsFor] = useState<{ q: string; posts: Post[] } | null>(null);
  const [clipsLoading, setClipsLoading] = useState(false);
  const clipsQuery = useRef<string | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (activeTab !== 'clips' || !q || clipsQuery.current === q) return;
    clipsQuery.current = q;
    let cancelled = false;
    let done = false;
    setClipsLoading(true);
    searchAll(q, 'clips', 30)
      .then((r) => { if (!cancelled) setClipsFor({ q, posts: (r.clips ?? []).map(adaptApiPost) }); })
      .catch(() => { if (!cancelled) setClipsFor({ q, posts: [] }); })
      .finally(() => {
        done = true;
        if (!cancelled) setClipsLoading(false);
      });
    return () => {
      cancelled = true;
      // Interrupted before the answer (the tab or the query changed): ask again next time.
      if (!done && clipsQuery.current === q) clipsQuery.current = null;
    };
  }, [activeTab, query]);

  // Local follow state for the People tab (userId → following?).
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});


  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search/results?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  // Search is public; following from the People tab is not.
  const handleFollowToggle = (accountId: string) => {
    if (!user) {
      requestAuthPrompt('follow people');
      return;
    }
    const isFollowing = !!followingMap[accountId];
    // Optimistic flip; revert on API failure.
    setFollowingMap((m) => ({ ...m, [accountId]: !isFollowing }));
    const req: Promise<unknown> = isFollowing ? unfollowUserApi(accountId) : followUserApi(accountId);
    req.catch(() => setFollowingMap((m) => ({ ...m, [accountId]: isFollowing })));
  };

  const tabs: { id: ResultsTab; label: string; icon: typeof Users }[] = [
    { id: 'posts', label: t('search.posts', 'Posts'), icon: Hash },
    { id: 'accounts', label: t('search.people', 'People'), icon: Users },
    { id: 'aitools', label: t('search.tools', 'Tools'), icon: Globe },
    { id: 'clips', label: t('search.clips', 'Clips'), icon: Clapperboard },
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
                  onClick={() => navigate(`/profile/${account.username}`)}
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

  // Tools tab — FULL tool cards from the real catalogue (was: demo-data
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
            <p className="text-muted-foreground">No tools found for '{query}'</p>
          </div>
        )}
      </div>
    );
  };

  // Clips tab — the grid; a tap opens the Clips player on that clip.
  const renderClips = () => {
    const clips = clipsFor?.q === query.trim() ? clipsFor.posts : null;
    if (clipsLoading || !clips) {
      return <div className="text-center py-12 text-muted-foreground">Searching…</div>;
    }
    if (clips.length === 0) {
      return (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No clips found for '{query}'</p>
        </div>
      );
    }
    return <ClipGrid posts={clips} />;
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'accounts':
        return renderAccounts();
      case 'posts':
        return renderPosts();
      case 'aitools':
        return renderAITools();
      case 'clips':
        return renderClips();
      default:
        return renderPosts();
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
                  placeholder={t('search.search_lokips', 'Search Lokips')}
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
                onClick={() => setActiveTab(tab.id)}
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