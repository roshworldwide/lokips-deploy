import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { ArrowLeft, MessageSquare, VenetianMask } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { SEO } from '@/components/SEO';
import { OpinionCard } from '@/components/OpinionCard';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useTopicOpinions } from '@/hooks/useOpinions';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';
import { fetchTopic, type ApiTopic } from '@/lib/api/opinions';

/**
 * One L.Topic and its opinions.
 *
 * The topic header names its creator; every opinion below it shows only an
 * Opinion ID. That asymmetry is the feature, so the composer spells it out
 * before anyone posts — including that the ID repeats across their opinions,
 * which is the part people would otherwise assume away.
 */
export default function TopicDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [topic, setTopic] = useState<ApiTopic | null>(null);
  const [topicLoading, setTopicLoading] = useState(true);
  const [topicError, setTopicError] = useState<ApiError | null>(null);

  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);

  const { opinions, isLoading, error, create, vote, remove } = useTopicOpinions(id);

  useEffect(() => {
    let cancelled = false;
    // Clear the flag before bailing, or the page sits on its spinner forever.
    if (!id) {
      setTopicLoading(false);
      return;
    }
    setTopicLoading(true);
    setTopicError(null);
    fetchTopic(id)
      .then((t) => {
        if (!cancelled) setTopic(t);
      })
      .catch((err) => {
        if (cancelled) return;
        setTopicError(err instanceof ApiError ? err : new ApiError(0, 'NetworkError', 'failed to load topic'));
      })
      .finally(() => {
        if (!cancelled) setTopicLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handlePost = async () => {
    if (!body.trim()) return;
    setPosting(true);
    try {
      await create(body.trim());
      setBody('');
      setTopic((prev) => (prev ? { ...prev, opinionsCount: prev.opinionsCount + 1 } : prev));
      toast({ title: 'Opinion posted', description: 'Published under your Opinion ID, not your name.' });
    } catch (err) {
      toast({
        title: 'Could not post opinion',
        description: apiErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setPosting(false);
    }
  };

  const handleVote = async (opinionId: string, value: 1 | -1) => {
    try {
      await vote(opinionId, value);
    } catch (err) {
      toast({ title: 'Vote failed', description: apiErrorMessage(err), variant: 'destructive' });
    }
  };

  const handleDelete = async (opinionId: string) => {
    try {
      await remove(opinionId);
      setTopic((prev) =>
        prev ? { ...prev, opinionsCount: Math.max(0, prev.opinionsCount - 1) } : prev,
      );
      toast({ title: 'Opinion deleted' });
    } catch (err) {
      toast({
        title: 'Could not delete opinion',
        description: apiErrorMessage(err),
        variant: 'destructive',
      });
    }
  };

  if (topicLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  if (topicError || !topic) {
    return (
      <div className="min-h-screen bg-background p-8 text-center">
        <h2 className="text-lg font-semibold mb-2">Topic not found</h2>
        <p className="text-muted-foreground mb-4">
          {topicError ? apiErrorMessage(topicError) : 'This topic may have been deleted.'}
        </p>
        <Button variant="outline" onClick={() => navigate('/opinions')} className="rounded-full">
          Back to Opinions
        </Button>
      </div>
    );
  }

  const creator = topic.creator;

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={topic.title}
        description={topic.description || 'Share what you think — your name is never attached.'}
        canonical={`${window.location.origin}/topic/${topic.id}`}
      />

      {/* Header */}
      <div className="sticky top-[52px] lg:top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border">
        <div className="flex items-center gap-3 p-4">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Back"
            onClick={() => navigate('/opinions')}
            className="h-8 w-8 p-0 rounded-full flex-shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-lg font-bold truncate">L.Topic</h1>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* The topic — attributed */}
        <div className="border border-border rounded-2xl p-4 sm:p-6">
          {creator && (
            <button
              type="button"
              onClick={() => navigate(`/profile/${creator.username}`)}
              className="flex items-center gap-2 mb-3 text-left"
            >
              <Avatar className="w-9 h-9 flex-shrink-0">
                {creator.avatar ? <AvatarImage src={creator.avatar} alt={creator.name} /> : null}
                <AvatarFallback className="text-xs font-bold">
                  {creator.name.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex items-center gap-1 min-w-0">
                <span className="font-semibold text-sm truncate hover:underline">{creator.name}</span>
                {creator.isVerified && <VerifiedBadge size={14} />}
                <span className="text-sm text-muted-foreground truncate">@{creator.username}</span>
              </div>
            </button>
          )}

          <h2 className="font-bold text-xl sm:text-2xl leading-snug">{topic.title}</h2>

          {topic.description && (
            <p className="text-sm sm:text-base text-muted-foreground mt-3 whitespace-pre-wrap break-words">
              {topic.description}
            </p>
          )}

          <div className="flex items-center gap-3 mt-4 text-sm text-muted-foreground flex-wrap">
            <span className="flex items-center gap-1">
              <MessageSquare className="w-4 h-4" />
              {topic.opinionsCount} {topic.opinionsCount === 1 ? 'opinion' : 'opinions'}
            </span>
            {topic.category && (
              <Badge variant="secondary" className="text-xs">
                {topic.category}
              </Badge>
            )}
            <span className="text-xs">
              {formatDistanceToNow(new Date(topic.createdAt), { addSuffix: true })}
            </span>
          </div>
        </div>

        {/* Composer.
            No signed-out branch: this route is inside `ProtectedRoute`
            (App.tsx), which redirects to /auth before this renders. The backend
            serves topics to anonymous callers (`optionalUser`) for the mobile
            apps and crawlers — if the web app ever wants that too, the fix is to
            unwrap the route, not to add an unreachable branch here. */}
        <div className="border border-border rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <VenetianMask className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            {/* Accurate, not reassuring: the ID is the same on every opinion
                this account writes, so "anonymous" would overstate it. */}
            <p className="text-sm text-muted-foreground">
              Your name is never attached. This posts under your Opinion ID
              {user?.opinionId ? (
                <>
                  ,{' '}
                  <span className="font-mono font-semibold text-foreground break-all">
                    {user.opinionId}
                  </span>
                </>
              ) : null}
              , which is the same on every opinion you write.
            </p>
          </div>
          <Textarea
            placeholder="What do you think?"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={4000}
            rows={3}
            className="resize-none"
          />
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-muted-foreground">{body.length}/4000</span>
            <Button
              onClick={handlePost}
              disabled={!body.trim() || posting}
              className="rounded-full"
            >
              {posting ? 'Posting...' : 'Post opinion'}
            </Button>
          </div>
        </div>

        {/* Opinions */}
        {isLoading && (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
          </div>
        )}

        {error && !isLoading && (
          <div className="text-center py-8">
            <p className="text-destructive">{apiErrorMessage(error)}</p>
          </div>
        )}

        {!isLoading && !error && (
          <div className="space-y-3">
            {opinions.map((opinion) => (
              <OpinionCard
                key={opinion.id}
                opinion={opinion}
                onVote={(value) => handleVote(opinion.id, value)}
                onDelete={() => handleDelete(opinion.id)}
              />
            ))}

            {opinions.length === 0 && (
              <div className="text-center py-12">
                <VenetianMask className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">No opinions yet</h3>
                <p className="text-muted-foreground">Be the first to say what you think.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
