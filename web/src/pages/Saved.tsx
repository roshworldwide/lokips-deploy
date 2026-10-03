import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import { AIToolCard, PostCard } from '@/components/Cards';
import { SavedOpinions } from '@/components/opinions/OpinionsUI';
import { useOpinions } from '@/components/opinions/store';
import { useAuth } from '@/hooks/useAuth';
import { apiErrorMessage } from '@/lib/apiClient';
import { fetchSavedPosts } from '@/lib/api/posts';
import { adaptApiTool, fetchSavedTools } from '@/lib/api/tools';
import type { AITool, Post } from '@/lib/index';

type SavedTab = 'posts' | 'tools' | 'opinions';

export default function Saved() {
  // The tab lives in the URL (`?tab=opinions`), so Back from a saved topic or
  // opinion lands on the Opinions tab again instead of resetting to Posts.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: SavedTab = tabParam === 'tools' || tabParam === 'opinions' ? tabParam : 'posts';
  const setTab = (next: SavedTab) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'posts') params.delete('tab');
        else params.set('tab', next);
        return params;
      },
      { replace: true },
    );
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tools, setTools] = useState<AITool[]>([]);
  const [toolsLoading, setToolsLoading] = useState(true);
  const [toolsError, setToolsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSavedPosts({ limit: 100 })
      .then((rows) => { if (!cancelled) setPosts(rows); })
      .catch((e: Error) => { if (!cancelled) setError(e.message || 'Failed to load saved posts'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Saved tools load alongside posts so both tab counts are accurate up front.
  useEffect(() => {
    let cancelled = false;
    setToolsLoading(true);
    fetchSavedTools()
      .then((rows) => { if (!cancelled) setTools(rows.map(adaptApiTool)); })
      .catch((e: Error) => { if (!cancelled) setToolsError(e.message || 'Failed to load saved tools'); })
      .finally(() => { if (!cancelled) setToolsLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // Saved L.Topics + opinions live in the Opinions store, so (un)saving one
  // anywhere updates this tab and its count.
  const loadSavedOpinions = useOpinions((s) => s.loadSaved);
  const bindOpinionsAccount = useOpinions((s) => s.bindAccount);
  const [saved, setSaved] = useState<{ topicIds: string[]; opinionIds: string[] }>({ topicIds: [], opinionIds: [] });
  const [opinionsLoading, setOpinionsLoading] = useState(true);
  const [opinionsError, setOpinionsError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    // The store must belong to this account before its saves go in (see bindAccount).
    bindOpinionsAccount(userId);
    setOpinionsLoading(true);
    setOpinionsError(null);
    loadSavedOpinions()
      .then((ids) => { if (!cancelled) setSaved(ids); })
      .catch((e) => { if (!cancelled) setOpinionsError(apiErrorMessage(e)); })
      .finally(() => { if (!cancelled) setOpinionsLoading(false); });
    return () => { cancelled = true; };
  }, [loadSavedOpinions, bindOpinionsAccount, userId]);
  const opinionsCount = useOpinions(
    (s) =>
      saved.topicIds.filter((id) => s.topics[id]?.isSaved).length +
      saved.opinionIds.filter((id) => s.opinions[id]?.isSaved).length,
  );

  // Drop a post from the list when the bookmark is toggled off elsewhere.
  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ postId: string; saved: boolean }>).detail;
      if (!detail || detail.saved !== false) return;
      setPosts((prev) => prev.filter((p) => p.id !== detail.postId));
    };
    window.addEventListener('lokips-post-saved-changed', onChange);
    return () => window.removeEventListener('lokips-post-saved-changed', onChange);
  }, []);

  const tabs: { id: SavedTab; label: string; count: number }[] = [
    { id: 'posts', label: 'Posts', count: posts.length },
    { id: 'tools', label: 'Tools', count: tools.length },
    { id: 'opinions', label: 'Opinions', count: opinionsCount },
  ];

  return (
    <div className="min-h-screen">
      {/* `backdrop-blur`, not `-sm`: with `-sm` these classes matched a legacy
          ≤768px rule that pins the header 80px down, and the list scrolled
          into the gap above it. `top-0` is right on phones too: the scroll
          container's 52px padding (for the top bar) already offsets it. */}
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur border-b border-border">
        <div className="p-4">
          <h1 className="text-2xl font-bold">Saved ({posts.length + tools.length + opinionsCount})</h1>
          <p className="text-muted-foreground">Posts, tools and opinions you've saved for later</p>
        </div>
        <div className="flex px-4">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-3 -mb-px border-b-2 font-medium transition-colors ${
                tab === t.id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label} ({t.count})
            </button>
          ))}
        </div>
      </div>

      <div className="p-4">
        {tab === 'posts' ? (
          loading ? (
            <div className="flex items-center justify-center py-20 text-muted-foreground">Loading…</div>
          ) : error ? (
            <div className="flex items-center justify-center py-20 text-destructive">{error}</div>
          ) : posts.length > 0 ? (
            <div className="space-y-4">
              {posts.map((p) => <PostCard key={p.id} post={p} />)}
            </div>
          ) : (
            <EmptyState
              title="No saved posts yet"
              body="When you save posts, they'll appear here. Save items by clicking the bookmark icon."
            />
          )
        ) : tab === 'opinions' ? (
          opinionsLoading ? (
            <div className="flex items-center justify-center py-20 text-muted-foreground">Loading…</div>
          ) : opinionsError ? (
            <div className="flex items-center justify-center py-20 text-destructive">{opinionsError}</div>
          ) : opinionsCount > 0 ? (
            <SavedOpinions topicIds={saved.topicIds} opinionIds={saved.opinionIds} />
          ) : (
            <EmptyState
              title="No saved opinions yet"
              body="Save an L.Topic or an opinion with its bookmark and it'll show up here."
            />
          )
        ) : toolsLoading ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground">Loading…</div>
        ) : toolsError ? (
          <div className="flex items-center justify-center py-20 text-destructive">{toolsError}</div>
        ) : tools.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tools.map((t) => <AIToolCard key={t.id} tool={t} />)}
          </div>
        ) : (
          <EmptyState
            title="No saved tools yet"
            body="Save a tool from Web Network and it'll show up here."
          />
        )}
      </div>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <Bookmark className="w-16 h-16 text-muted-foreground/30 mb-4" />
      <h2 className="text-xl font-semibold mb-2">{title}</h2>
      <p className="text-muted-foreground max-w-md">{body}</p>
    </div>
  );
}
