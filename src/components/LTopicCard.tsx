import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { getTimeAgo } from '@/lib/notifications';
import { fetchLTopics, type ApiLTopic } from '@/lib/api/opinions';
import { apiErrorMessage } from '@/lib/apiClient';

/**
 * One L.Topic. Shared by the Opinions page and the profile "L.Topics" tab so
 * the two render identically. Pass `onClick={null}` for the non-navigating
 * header on the topic's own page.
 */
export function LTopicCard({ topic, onClick }: { topic: ApiLTopic; onClick?: (() => void) | null }) {
  const navigate = useNavigate();
  const open = onClick === undefined ? () => navigate(`/opinions/${topic.id}`) : onClick;
  const { creator } = topic;
  return (
    <div
      className={`border border-border rounded-2xl p-4 transition-colors ${open ? 'hover:bg-muted/30 cursor-pointer' : ''}`}
      onClick={open ?? undefined}
    >
      <div className="flex items-center gap-3 mb-2">
        <Avatar className="w-10 h-10 flex-shrink-0">
          {creator.avatar ? <AvatarImage src={creator.avatar} /> : null}
          <AvatarFallback className="font-bold">{creator.name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="font-semibold truncate">{creator.name}</span>
            {creator.isVerified && <VerifiedBadge size={14} />}
          </div>
          <span className="text-sm text-muted-foreground truncate">@{creator.username}</span>
        </div>
      </div>
      <h3 className="font-bold text-lg break-words">{topic.title}</h3>
      {topic.body && (
        <p className={`text-sm text-muted-foreground mt-1 break-words whitespace-pre-wrap ${open ? 'line-clamp-2' : ''}`}>
          {topic.body}
        </p>
      )}
      <div className="flex items-center gap-1 mt-3 text-sm text-muted-foreground">
        <MessageCircle className="w-4 h-4" />
        <span>
          {topic.opinionsCount} {topic.opinionsCount === 1 ? 'opinion' : 'opinions'} · {getTimeAgo(topic.createdAt)}
        </span>
      </div>
    </div>
  );
}

/** The profile "L.Topics" tab: topics this user created. Their opinions never show here. */
export function UserLTopics({ userId }: { userId: string }) {
  const [topics, setTopics] = useState<ApiLTopic[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTopics(null);
    setError(null);
    fetchLTopics({ userId })
      .then((r) => { if (!cancelled) setTopics(r.topics); })
      .catch((e) => { if (!cancelled) setError(apiErrorMessage(e)); });
    return () => { cancelled = true; };
  }, [userId]);

  if (error) return <p className="py-12 text-center text-destructive">{error}</p>;
  if (!topics) return <p className="py-12 text-center text-muted-foreground">Loading…</p>;
  if (topics.length === 0) {
    return (
      <div className="py-12 text-center border rounded-xl bg-muted/20 max-w-2xl">
        <MessageCircle className="w-12 h-12 mx-auto mb-4 text-muted-foreground/30" />
        <p className="text-muted-foreground">No L.Topics yet.</p>
      </div>
    );
  }
  return (
    <div className="space-y-4 max-w-2xl">
      {topics.map((t) => <LTopicCard key={t.id} topic={t} />)}
    </div>
  );
}
