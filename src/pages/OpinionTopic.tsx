import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LTopicCard } from '@/components/LTopicCard';
import { useAuth } from '@/hooks/useAuth';
import { apiErrorMessage } from '@/lib/apiClient';
import { getTimeAgo } from '@/lib/notifications';
import {
  deleteLTopic,
  deleteOpinion,
  fetchLTopic,
  fetchMyOpinions,
  postOpinion,
  reportOpinion,
  type ApiLTopic,
  type ApiOpinion,
} from '@/lib/api/opinions';

/** One L.Topic and its anonymous opinions. */
export default function OpinionTopic() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [topic, setTopic] = useState<ApiLTopic | null>(null);
  const [opinions, setOpinions] = useState<ApiOpinion[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [opinionId, setOpinionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchLTopic(id), fetchMyOpinions()])
      .then(([t, me]) => {
        if (cancelled) return;
        setTopic(t.topic);
        setOpinions(t.opinions);
        setCursor(t.nextCursor);
        setOpinionId(me.opinionId);
      })
      .catch((e) => { if (!cancelled) setError(apiErrorMessage(e)); });
    return () => { cancelled = true; };
  }, [id]);

  const submit = async () => {
    setPosting(true);
    try {
      const o = await postOpinion(id, draft.trim());
      setOpinions((prev) => [o, ...prev]);
      setTopic((t) => (t ? { ...t, opinionsCount: t.opinionsCount + 1 } : t));
      setDraft('');
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setPosting(false);
    }
  };

  const remove = async (o: ApiOpinion) => {
    try {
      await deleteOpinion(o.id);
      setOpinions((prev) => prev.filter((x) => x.id !== o.id));
      setTopic((t) => (t ? { ...t, opinionsCount: Math.max(0, t.opinionsCount - 1) } : t));
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  const report = async (o: ApiOpinion) => {
    try {
      await reportOpinion(o.id, 'inappropriate');
      toast.success('Reported. Thanks for letting us know.');
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  const removeTopic = async () => {
    try {
      await deleteLTopic(id);
      navigate('/opinions', { replace: true });
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  const loadMore = async () => {
    if (!cursor) return;
    try {
      const r = await fetchLTopic(id, cursor);
      setOpinions((prev) => [...prev, ...r.opinions]);
      setCursor(r.nextCursor);
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border p-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} aria-label="Back" className="p-1 rounded-full hover:bg-accent/50">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-xl font-bold flex-1">L.Topic</h1>
        {topic && user?.id === topic.creator.id && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="L.Topic options" className="p-1 rounded-full hover:bg-accent/50">
              <MoreHorizontal className="w-5 h-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="text-destructive" onClick={() => void removeTopic()}>
                Delete L.Topic
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="p-4 space-y-4">
        {error ? (
          <div className="flex items-center justify-center py-20 text-destructive">{error}</div>
        ) : !topic ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground">Loading…</div>
        ) : (
          <>
            <LTopicCard topic={topic} onClick={null} />

            <div className="border border-border rounded-2xl p-4 space-y-3">
              <Textarea
                placeholder="Share your opinion"
                maxLength={1000}
                rows={3}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Posting anonymously as <span className="font-mono font-semibold">{opinionId ?? '…'}</span>
                </p>
                <Button className="rounded-full" disabled={!draft.trim() || posting} onClick={() => void submit()}>
                  {posting ? 'Posting…' : 'Post'}
                </Button>
              </div>
            </div>

            {opinions.length === 0 ? (
              <p className="text-center text-muted-foreground py-10">No opinions yet. Be the first.</p>
            ) : (
              opinions.map((o) => (
                <div key={o.id} className="border border-border rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm">
                      <span className="font-mono font-semibold">{o.opinionId}</span>
                      {o.isMine && <span className="text-muted-foreground"> (you)</span>}
                      <span className="text-muted-foreground"> · {getTimeAgo(o.createdAt)}</span>
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger aria-label="Opinion options" className="p-1 rounded-full hover:bg-accent/50">
                        <MoreHorizontal className="w-4 h-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {o.isMine ? (
                          <DropdownMenuItem className="text-destructive" onClick={() => void remove(o)}>
                            Delete
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => void report(o)}>Report</DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <p className="break-words whitespace-pre-wrap">{o.body}</p>
                </div>
              ))
            )}

            {cursor && (
              <div className="flex justify-center">
                <Button variant="outline" className="rounded-full" onClick={() => void loadMore()}>
                  Show more
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
