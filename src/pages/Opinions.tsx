import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MessageCircle, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LTopicCard } from '@/components/LTopicCard';
import { apiErrorMessage } from '@/lib/apiClient';
import { getTimeAgo } from '@/lib/notifications';
import { createLTopic, fetchLTopics, fetchMyOpinions, type ApiLTopic, type ApiOpinion } from '@/lib/api/opinions';

type Tab = 'topics' | 'mine';

/**
 * Opinions: everyone's L.Topics, plus "My opinions" — the only place a user's
 * own (anonymous) opinions are listed together. Opinions never show on
 * profiles; L.Topics do.
 */
export default function Opinions() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'mine' ? 'mine' : 'topics';

  const [topics, setTopics] = useState<ApiLTopic[]>([]);
  const [topicsCursor, setTopicsCursor] = useState<string | null>(null);
  const [mine, setMine] = useState<ApiOpinion[]>([]);
  const [mineCursor, setMineCursor] = useState<string | null>(null);
  const [opinionId, setOpinionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([fetchLTopics(), fetchMyOpinions()])
      .then(([t, m]) => {
        if (cancelled) return;
        setTopics(t.topics);
        setTopicsCursor(t.nextCursor);
        setMine(m.opinions);
        setMineCursor(m.nextCursor);
        setOpinionId(m.opinionId);
      })
      .catch((e) => { if (!cancelled) setError(apiErrorMessage(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const loadMore = async () => {
    try {
      if (tab === 'topics' && topicsCursor) {
        const r = await fetchLTopics({ cursor: topicsCursor });
        setTopics((prev) => [...prev, ...r.topics]);
        setTopicsCursor(r.nextCursor);
      } else if (tab === 'mine' && mineCursor) {
        const r = await fetchMyOpinions(mineCursor);
        setMine((prev) => [...prev, ...r.opinions]);
        setMineCursor(r.nextCursor);
      }
    } catch (e) {
      toast.error(apiErrorMessage(e));
    }
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: 'topics', label: 'L.Topics' },
    { id: 'mine', label: 'My opinions' },
  ];
  const hasMore = tab === 'topics' ? !!topicsCursor : !!mineCursor;

  return (
    <div className="min-h-screen">
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="p-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">Opinions</h1>
            {opinionId && (
              <p className="text-sm text-muted-foreground mt-1">
                Your Opinion ID: <span className="font-mono font-semibold text-foreground">{opinionId}</span>
              </p>
            )}
          </div>
          <Button onClick={() => setCreating(true)} className="h-8 px-4 rounded-full text-sm font-semibold flex-shrink-0">
            <Plus className="h-4 w-4 mr-1" />
            New L.Topic
          </Button>
        </div>
        <div className="flex px-4">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setParams(t.id === 'mine' ? { tab: 'mine' } : {}, { replace: true })}
              className={`px-4 py-3 -mb-px border-b-2 font-medium transition-colors ${
                tab === t.id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground">Loading…</div>
        ) : error ? (
          <div className="flex items-center justify-center py-20 text-destructive">{error}</div>
        ) : tab === 'topics' ? (
          topics.length > 0 ? (
            <div className="space-y-4">
              {topics.map((t) => <LTopicCard key={t.id} topic={t} />)}
            </div>
          ) : (
            <EmptyState title="No L.Topics yet" body="Start one — others can share their opinions on it anonymously." />
          )
        ) : mine.length > 0 ? (
          <div className="space-y-4">
            {mine.map((o) => (
              <div
                key={o.id}
                className="border border-border rounded-2xl p-4 hover:bg-muted/30 transition-colors cursor-pointer"
                onClick={() => navigate(`/opinions/${o.topicId}`)}
              >
                <p className="text-sm text-muted-foreground mb-1 truncate">On: {o.topic?.title}</p>
                <p className="break-words whitespace-pre-wrap">{o.body}</p>
                <p className="text-xs text-muted-foreground mt-2">{getTimeAgo(o.createdAt)}</p>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No opinions yet"
            body={`Open an L.Topic and share your opinion. It's posted as ${opinionId ?? 'your Opinion ID'}, never your name.`}
          />
        )}

        {!loading && !error && hasMore && (
          <div className="flex justify-center pt-4">
            <Button variant="outline" className="rounded-full" onClick={() => void loadMore()}>
              Show more
            </Button>
          </div>
        )}
      </div>

      <NewLTopicDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(t) => {
          setTopics((prev) => [t, ...prev]);
          navigate(`/opinions/${t.id}`);
        }}
      />
    </div>
  );
}

function NewLTopicDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (t: ApiLTopic) => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const t = await createLTopic({ title: title.trim(), body: body.trim() || undefined });
      setTitle('');
      setBody('');
      onOpenChange(false);
      onCreated(t);
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New L.Topic</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground -mt-2">
          Your name is shown on the L.Topic. Opinions on it stay anonymous.
        </p>
        <Input placeholder="What should people weigh in on?" maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} />
        <Textarea placeholder="Add context (optional)" maxLength={1000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
        <DialogFooter>
          <Button className="rounded-full" disabled={!title.trim() || saving} onClick={() => void submit()}>
            {saving ? 'Posting…' : 'Post L.Topic'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <MessageCircle className="w-16 h-16 text-muted-foreground/30 mb-4" />
      <h2 className="text-xl font-semibold mb-2">{title}</h2>
      <p className="text-muted-foreground max-w-md">{body}</p>
    </div>
  );
}
