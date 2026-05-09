import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { PostCard } from '@/components/Cards';
import { fetchSavedPosts } from '@/lib/api/posts';
import type { Post } from '@/lib/index';

export default function Saved() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSavedPosts({ limit: 100 })
      .then((rows) => { if (!cancelled) setPosts(rows); })
      .catch((e: Error) => { if (!cancelled) setError(e.message || 'Failed to load saved posts'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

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

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="p-4">
          <h1 className="text-2xl font-bold">Saved ({posts.length})</h1>
          <p className="text-muted-foreground">Posts you've saved for later</p>
        </div>
      </div>

      <div className="p-4">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground">Loading…</div>
        ) : error ? (
          <div className="flex items-center justify-center py-20 text-destructive">{error}</div>
        ) : posts.length > 0 ? (
          <div className="space-y-4">
            {posts.map((p) => <PostCard key={p.id} post={p} />)}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Bookmark className="w-16 h-16 text-muted-foreground/30 mb-4" />
            <h2 className="text-xl font-semibold mb-2">No saved items yet</h2>
            <p className="text-muted-foreground max-w-md">
              When you save posts, they'll appear here. Save items by clicking the bookmark icon.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
