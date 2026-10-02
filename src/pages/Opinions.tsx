import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SEO } from '@/components/SEO';
import { TopicCard, TopicMark } from '@/components/TopicCard';
import { OpinionCard } from '@/components/OpinionCard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useTopics } from '@/hooks/useTopics';
import { useMyOpinions } from '@/hooks/useOpinions';
import { apiErrorMessage } from '@/lib/apiClient';
import { TOPIC_SLUG_RE, topicDisplayName } from '@/lib/opinionsFormat';

/**
 * The Opinions section.
 *
 * Two screens with opposite privacy models, which is the whole feature:
 *
 *   home  L.Topics, attributed to their creator. Rendered with `TopicCard` —
 *         the same component the profile's L.Topics tab uses, which is what
 *         keeps the two surfaces identical.
 *   mine  the caller's own opinions. This is the only place in the app where a
 *         list of one person's opinions exists, and it works only because the
 *         server gates `/opinions/mine` to the caller. Opinions never appear on
 *         a profile.
 *
 * Laid out to match the product prototype: a header that states the privacy
 * model in one line, a two-column topic grid on desktop, and a floating button
 * to start a topic.
 */

const CATEGORIES = [
  'All',
  'Technology',
  'Business',
  'Society',
  'Politics',
  'Finance',
  'Health',
  'Education',
  'Science',
  'Culture',
];

/** The prototype's cap. The server allows 2000; the tighter rule is the design's. */
const DESCRIPTION_MAX = 200;

export default function Opinions() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [screen, setScreen] = useState<'home' | 'mine'>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { topics, isLoading, error, refresh, create, remove } = useTopics({ limit: 100 });
  // Only fetch the private list once that screen is actually opened.
  const myOpinions = useMyOpinions(screen === 'mine');

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return topics.filter((t) => {
      if (selectedCategory !== 'All' && t.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.category ?? '').toLowerCase().includes(q)
      );
    });
  }, [topics, searchQuery, selectedCategory]);

  // Name rules come from the prototype: `L.` + letters and digits, and a name
  // already in use is rejected here rather than at the server round-trip.
  const invalidChars = slug.length > 0 && /[^a-zA-Z0-9]/.test(slug);
  const exists =
    !invalidChars &&
    slug.length > 0 &&
    topics.some((t) => t.title.trim().toLowerCase() === slug.toLowerCase());
  const nameOk = TOPIC_SLUG_RE.test(slug) && !exists;
  const descOver = description.length > DESCRIPTION_MAX;
  const descOk = description.trim().length > 0 && !descOver;
  const nameError = invalidChars
    ? 'Letters and numbers only. No spaces or special characters.'
    : exists
      ? 'This topic already exists. Try a different name.'
      : '';

  const resetComposer = () => {
    setSlug('');
    setDescription('');
    setCategory('');
  };

  const handleCreate = async () => {
    if (!nameOk || !descOk) return;
    setSubmitting(true);
    try {
      // Stored as the bare slug; `topicDisplayName` adds the `L.` everywhere it
      // is shown, so the prefix is never baked into the data twice.
      const topic = await create({
        title: slug.trim(),
        description: description.trim(),
        category: category.trim() || undefined,
      });
      resetComposer();
      setCreateOpen(false);
      toast({ title: 'Topic created', description: `${topicDisplayName(slug)} is live.` });
      navigate(`/topic/${topic.id}`);
    } catch (err) {
      toast({
        title: 'Could not create topic',
        description: apiErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTopic = async (id: string) => {
    try {
      await remove(id);
      toast({ title: 'Topic deleted' });
    } catch (err) {
      toast({
        title: 'Could not delete topic',
        description: apiErrorMessage(err),
        variant: 'destructive',
      });
    }
  };

  const handleDeleteOpinion = async (id: string) => {
    try {
      await myOpinions.remove(id);
      toast({ title: 'Opinion deleted' });
    } catch (err) {
      toast({
        title: 'Could not delete opinion',
        description: apiErrorMessage(err),
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Opinions"
        description="Start an L.Topic and hear what people really think. Opinions show an Opinion ID, never a name."
        keywords="opinions, topics, discussion, anonymous"
        canonical={`${window.location.origin}/opinions`}
      />

      {screen === 'home' ? (
        <>
          <header className="sticky top-[52px] lg:top-0 z-20 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex items-center justify-between gap-3 px-4 pt-3">
              <h1 className="min-w-0 flex-1 text-2xl font-semibold">Opinions</h1>
              <button
                type="button"
                onClick={() => setScreen('mine')}
                className="inline-flex h-9 shrink-0 items-center rounded-full border border-primary px-3 text-sm font-bold text-primary hover:bg-primary/10"
              >
                My Opinions
              </button>
            </div>
            <p className="px-4 pt-2 pb-3 text-center text-sm text-muted-foreground">
              Opinions are anonymous, under your opinion ID.
            </p>

            <div className="px-4 pb-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search L.Topics..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 h-10 bg-muted/50 border-none rounded-full focus-visible:ring-primary focus-visible:ring-offset-0"
                />
              </div>
            </div>

            <div className="px-4 pb-3">
              <div className="flex gap-2 overflow-x-auto scrollbar-hide">
                {CATEGORIES.map((cat) => (
                  <Button
                    key={cat}
                    variant={selectedCategory === cat ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setSelectedCategory(cat)}
                    className="rounded-full text-xs whitespace-nowrap px-3 py-1 h-8 flex-shrink-0"
                  >
                    {cat}
                  </Button>
                ))}
              </div>
            </div>
          </header>

          <main className="pb-28">
            {isLoading && (
              <div className="text-center py-12">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
                <p className="text-muted-foreground">Loading topics...</p>
              </div>
            )}

            {error && !isLoading && (
              <div className="text-center py-12">
                <p className="text-destructive mb-4">{apiErrorMessage(error)}</p>
                {/* Re-fetch rather than reload the page: the usual error here is
                    "you're offline", and a reload of an offline SPA lands on the
                    browser's offline page instead of retrying. */}
                <Button variant="outline" onClick={() => void refresh()}>
                  Retry
                </Button>
              </div>
            )}

            {!isLoading && !error && filteredTopics.length > 0 && (
              <div className="lg:grid lg:grid-cols-2 lg:gap-4 lg:px-6 lg:py-6">
                {filteredTopics.map((topic) => (
                  <TopicCard
                    key={topic.id}
                    topic={topic}
                    canDelete={!!user && topic.creator?.id === user.id}
                    onDelete={handleDeleteTopic}
                  />
                ))}
              </div>
            )}

            {!isLoading && !error && filteredTopics.length === 0 && (
              <p className="px-4 py-16 text-center text-base text-muted-foreground">
                No L.Topics yet.
              </p>
            )}
          </main>

          <button
            type="button"
            aria-label="Create a topic"
            onClick={() => setCreateOpen(true)}
            className="fixed right-4 bottom-20 lg:bottom-5 z-30 inline-flex w-14 h-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90 lg:right-8"
          >
            <Plus className="w-7 h-7" strokeWidth={2.5} />
          </button>
        </>
      ) : (
        <div className="lg:mx-auto lg:max-w-3xl">
          <div className="sticky top-[52px] lg:top-0 z-20 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
            <div className="flex items-center gap-2 px-2 py-2">
              <button
                type="button"
                aria-label="Back"
                onClick={() => setScreen('home')}
                className="inline-flex w-11 h-11 items-center justify-center rounded-full hover:bg-muted"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <h1 className="min-w-0 flex-1 truncate text-center text-lg font-bold">My Opinions</h1>
              {user?.opinionId ? (
                <p className="pr-2 text-xs text-muted-foreground">
                  My ID: <span className="font-mono">{user.opinionId}</span>
                </p>
              ) : (
                <span className="w-11" />
              )}
            </div>
          </div>

          {/* Two facts, stated once: nobody else can reach this list, and the ID
              on it repeats. The second matters — a reader who sees two of your
              opinions knows they came from one person, just not which one. */}
          <p className="px-4 py-3 text-sm text-muted-foreground">
            All your opinions across every topic. Only you can see this list, and they never
            appear on your profile.
          </p>

          {myOpinions.isLoading && (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
              <p className="text-muted-foreground">Loading your opinions...</p>
            </div>
          )}

          {myOpinions.error && !myOpinions.isLoading && (
            <div className="text-center py-12">
              <p className="text-destructive mb-4">{apiErrorMessage(myOpinions.error)}</p>
              <Button variant="outline" onClick={() => void myOpinions.refresh()}>
                Retry
              </Button>
            </div>
          )}

          {!myOpinions.isLoading && !myOpinions.error && (
            <div className="space-y-3 px-4 pb-6">
              {myOpinions.opinions.map((opinion) => (
                <article key={opinion.id} className="rounded-2xl border border-border p-4">
                  <button
                    type="button"
                    className="text-left text-base font-bold text-primary"
                    onClick={() => navigate(`/topic/${opinion.topicId}`)}
                  >
                    {topicDisplayName(opinion.topicTitle)}
                  </button>
                  <OpinionCard
                    opinion={opinion}
                    showIdentity={false}
                    showVotes={false}
                    onDelete={() => handleDeleteOpinion(opinion.id)}
                  />
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      onClick={() => navigate(`/topic/${opinion.topicId}`)}
                      className="h-10 rounded-full px-4 text-sm font-bold"
                    >
                      View all opinions
                    </Button>
                  </div>
                </article>
              ))}

              {myOpinions.opinions.length === 0 && (
                <p className="py-10 text-center text-base text-muted-foreground">
                  You haven't posted an opinion yet.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create an L.Topic.
          The prototype also uploads a topic logo; `topics` has no column for one,
          so the square letter mark stands in. Adding it is a backend change. */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) resetComposer();
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create a Topic</DialogTitle>
          </DialogHeader>

          <p className="text-sm text-muted-foreground">
            Topics start with L. and are permanent. Choose wisely.
          </p>

          <div className="flex items-center gap-3">
            <TopicMark name={slug ? `L.${slug}` : 'L'} size="lg" />
            <p className="text-sm text-muted-foreground">
              Your name is shown on the topic. The opinions people leave on it show only their
              Opinion ID.
            </p>
          </div>

          <div>
            <label className="block text-sm font-bold" htmlFor="topic-name">
              Topic name
            </label>
            <div
              className={`mt-2 flex items-center rounded-xl border ${
                nameError ? 'border-destructive' : 'border-border'
              } focus-within:border-primary`}
            >
              <span className="pl-3 text-base text-muted-foreground">L.</span>
              <input
                id="topic-name"
                value={slug}
                maxLength={50}
                placeholder="diwali2026"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setSlug(e.target.value.slice(0, 50))}
                className="h-12 min-w-0 flex-1 bg-transparent px-1 text-base outline-none"
              />
            </div>
            <div className="mt-1 flex items-start justify-between gap-3">
              <p className={`text-xs ${nameError ? 'text-destructive' : 'text-muted-foreground'}`}>
                {nameError || 'Letters and numbers only. No spaces or special characters.'}
              </p>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {slug.length}/50
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold" htmlFor="topic-desc">
              Description
            </label>
            <Textarea
              id="topic-desc"
              placeholder="What's this topic about? Max 200 characters."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              className={`mt-2 resize-none ${descOver ? 'border-destructive' : ''}`}
            />
            <div className="mt-1 flex items-start justify-between gap-3">
              <p className={`text-xs ${descOver ? 'text-destructive' : 'text-muted-foreground'}`}>
                {descOver ? `Max ${DESCRIPTION_MAX} characters.` : ''}
              </p>
              <span
                className={`shrink-0 text-xs tabular-nums ${
                  descOver ? 'text-destructive' : 'text-muted-foreground'
                }`}
              >
                {description.length}/{DESCRIPTION_MAX}
              </span>
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
            {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
              <Button
                key={cat}
                type="button"
                variant={category === cat ? 'default' : 'outline'}
                size="sm"
                onClick={() => setCategory(category === cat ? '' : cat)}
                className="rounded-full text-xs whitespace-nowrap flex-shrink-0"
              >
                {cat}
              </Button>
            ))}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCreateOpen(false)}
              disabled={submitting}
              className="rounded-full"
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={!nameOk || !descOk || submitting}
              className="rounded-full"
            >
              {submitting ? 'Creating...' : 'Create Topic'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
