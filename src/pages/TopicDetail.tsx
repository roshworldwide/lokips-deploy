import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, Plus, Share, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SEO } from '@/components/SEO';
import { OpinionCard, VoteArrow } from '@/components/OpinionCard';
import { TopicMark } from '@/components/TopicCard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useTopicOpinions } from '@/hooks/useOpinions';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';
import { formatCount, topicCreatedLabel, topicDisplayName } from '@/lib/opinionsFormat';
import { fetchTopic, type ApiTopic } from '@/lib/api/opinions';

/** The server's cap (`CreateOpinionBody` in opinions.routes.ts). */
const BODY_MAX = 4000;

/**
 * One L.Topic and its opinions — the prototype's thread view.
 *
 * The topic header names its creator; every opinion below it shows only an
 * Opinion ID. That asymmetry is the feature, so the composer spells it out
 * before anyone posts.
 *
 * Two URL contracts:
 *   `?compose=1`          open the composer on arrival. `TopicCard`'s "Write
 *                         opinion" button uses it, so there is one composer and
 *                         one posting path rather than a second one on the card.
 *   `#opinion-<id>`       scroll to and highlight one opinion — what a shared
 *                         opinion link lands on.
 */
export default function TopicDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const [topic, setTopic] = useState<ApiTopic | null>(null);
  const [topicLoading, setTopicLoading] = useState(true);
  const [topicError, setTopicError] = useState<ApiError | null>(null);

  const [composeOpen, setComposeOpen] = useState(searchParams.get('compose') === '1');
  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const { opinions, isLoading, error, create, vote, remove } = useTopicOpinions(id);

  const focusId = window.location.hash.startsWith('#opinion-')
    ? window.location.hash.slice('#opinion-'.length)
    : null;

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

  // Drop `?compose=1` once it has been honoured, so a refresh or a back-button
  // return doesn't reopen the composer over whatever the reader is doing.
  useEffect(() => {
    if (searchParams.get('compose') !== '1') return;
    const next = new URLSearchParams(searchParams);
    next.delete('compose');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (composeOpen) areaRef.current?.focus();
  }, [composeOpen]);

  useEffect(() => {
    if (!focusId || isLoading) return;
    document.getElementById(`opinion-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId, isLoading]);

  const handlePost = async () => {
    if (!body.trim()) return;
    setPosting(true);
    try {
      const posted = await create(body.trim());
      setBody('');
      setComposeOpen(false);
      setTopic((prev) => (prev ? { ...prev, opinionsCount: prev.opinionsCount + 1 } : prev));
      toast({ title: 'Opinion posted', description: 'Published under your Opinion ID, not your name.' });
      requestAnimationFrame(() => {
        document
          .getElementById(`opinion-${posted.id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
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

  const shareTopic = async () => {
    if (!topic) return;
    const url = `${window.location.origin}/topic/${topic.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: topicDisplayName(topic.title), url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied' });
    } catch {
      /* the user dismissed the share sheet, or the clipboard is blocked */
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
      <div className="min-h-screen bg-background px-4 py-10 text-center">
        <p className="text-base text-muted-foreground">
          {topicError ? apiErrorMessage(topicError) : 'This topic is gone.'}
        </p>
        <button
          type="button"
          className="mt-3 text-sm font-bold text-primary"
          onClick={() => navigate('/opinions')}
        >
          Back
        </button>
      </div>
    );
  }

  const creator = topic.creator;
  const name = topicDisplayName(topic.title);

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={name}
        description={topic.description || 'Share what you think — your name is never attached.'}
        canonical={`${window.location.origin}/topic/${topic.id}`}
      />

      <div className="lg:mx-auto lg:max-w-3xl">
        <div className="sticky top-[52px] lg:top-0 z-20 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="flex items-center gap-2 px-2 py-2">
            <button
              type="button"
              aria-label="Back"
              onClick={() => navigate('/opinions')}
              className="inline-flex w-11 h-11 items-center justify-center rounded-full hover:bg-muted"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <h1 className="truncate text-lg font-bold text-primary">{name}</h1>
              {creator && (
                <button
                  type="button"
                  onClick={() => navigate(`/profile/${creator.username}`)}
                  className="text-sm font-bold text-primary hover:underline"
                >
                  by (@{creator.username})
                </button>
              )}
            </div>
            <span
              aria-hidden="true"
              className="inline-flex w-fit shrink-0 flex-col items-center justify-center self-center text-primary"
            >
              <VoteArrow dir="up" active />
              <VoteArrow dir="down" active />
            </span>
            <button
              type="button"
              aria-label="Create a topic"
              onClick={() => navigate('/opinions')}
              className="inline-flex w-11 h-11 items-center justify-center rounded-full text-primary hover:bg-muted"
            >
              <Plus className="w-6 h-6" strokeWidth={2.25} />
            </button>
          </div>
        </div>

        <div className="px-4 pt-4">
          {topic.description && (
            <p className="text-base font-semibold whitespace-pre-wrap break-words">
              {topic.description}
            </p>
          )}
          <p className="mt-2 flex flex-nowrap items-center gap-3 text-sm text-muted-foreground">
            <span className="whitespace-nowrap">
              {formatCount(topic.opinionsCount)}{' '}
              {topic.opinionsCount === 1 ? 'opinion' : 'opinions'}
            </span>
            <span className="whitespace-nowrap">{topicCreatedLabel(topic.createdAt)}</span>
            <button
              type="button"
              aria-label="Share topic"
              onClick={() => void shareTopic()}
              className="inline-flex w-8 h-8 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
            >
              <Share className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </p>
        </div>

        {/* Composer entry point.
            No signed-out branch: this route is inside `ProtectedRoute`
            (App.tsx), which redirects to /auth before this renders. The backend
            serves topics to anonymous callers (`optionalUser`) for the mobile
            apps and crawlers — if the web app ever wants that too, the fix is to
            unwrap the route, not to add an unreachable branch here. */}
        <div className="sticky top-[116px] lg:top-16 z-10 border-b border-border bg-background px-4 py-3">
          <button
            type="button"
            onClick={() => setComposeOpen(true)}
            className="inline-flex h-10 w-full items-center justify-center rounded-full bg-foreground px-4 text-sm font-bold text-background hover:opacity-80"
          >
            Write opinion
          </button>
        </div>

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
          <div className="divide-y divide-border px-4 pb-10">
            {opinions.map((opinion) => (
              <OpinionCard
                key={opinion.id}
                opinion={opinion}
                highlight={opinion.id === focusId}
                onVote={(value) => handleVote(opinion.id, value)}
                onDelete={() => handleDelete(opinion.id)}
              />
            ))}

            {opinions.length === 0 && (
              <p className="py-10 text-center text-base text-muted-foreground">
                No opinions yet. Be the first.
              </p>
            )}
          </div>
        )}
      </div>

      {composeOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-center bg-foreground/40"
          onMouseDown={() => setComposeOpen(false)}
        >
          <div className="flex h-full w-full max-w-xl items-start px-2 pt-2 sm:items-center sm:py-6">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Write your opinion"
              className="flex max-h-[calc(100dvh-1rem)] w-full flex-col overflow-hidden rounded-2xl bg-background shadow-xl sm:max-h-[90dvh]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2 border-b border-border px-2 py-2">
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setComposeOpen(false)}
                  className="inline-flex w-11 h-11 items-center justify-center rounded-full hover:bg-muted"
                >
                  <X className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-bold">Write your opinion</h2>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                <div className="flex gap-3">
                  <TopicMark name={name} />
                  <div className="min-w-0 flex-1 pb-3">
                    <p className="text-lg font-bold leading-tight text-primary">{name}</p>
                    <p className="text-sm text-muted-foreground">
                      {topicCreatedLabel(topic.createdAt)}
                    </p>
                    {topic.description && (
                      <p className="mt-2 text-base font-semibold">{topic.description}</p>
                    )}
                    <p className="mt-3 text-sm text-primary">Writing in {name}</p>
                  </div>
                </div>

                <div className="relative">
                  <textarea
                    ref={areaRef}
                    value={body}
                    rows={8}
                    maxLength={BODY_MAX}
                    placeholder="What do you think? Speak freely."
                    onChange={(e) => setBody(e.target.value)}
                    className="min-h-44 w-full resize-none bg-transparent pb-6 text-base outline-none placeholder:text-muted-foreground"
                  />
                  <span className="absolute right-0 bottom-0 text-xs tabular-nums text-muted-foreground">
                    {body.length}/{BODY_MAX}
                  </span>
                </div>

                {/* Names the exact string that will be published. Vague copy here
                    is how people end up surprised by their own pseudonym. */}
                <p className="mt-3 text-sm text-muted-foreground">
                  {user?.opinionId
                    ? `You'll appear as ${user.opinionId}. Anonymous to others, always.`
                    : "You'll appear under your opinion ID. Anonymous to others, always."}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
                <Button
                  variant="outline"
                  onClick={() => setComposeOpen(false)}
                  disabled={posting}
                  className="rounded-full"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handlePost}
                  disabled={!body.trim() || posting}
                  className="rounded-full"
                >
                  {posting ? 'Posting...' : 'Post opinion'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
