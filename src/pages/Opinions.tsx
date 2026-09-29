import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Plus, Search, VenetianMask } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SEO } from '@/components/SEO';
import { TopicCard } from '@/components/TopicCard';
import { OpinionCard } from '@/components/OpinionCard';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useTopics } from '@/hooks/useTopics';
import { useMyOpinions } from '@/hooks/useOpinions';
import { apiErrorMessage } from '@/lib/apiClient';

/**
 * The Opinions section.
 *
 * Two tabs with opposite privacy models, which is the whole feature:
 *
 *   Topics       L.Topics, attributed to their creator. Rendered with
 *                `TopicCard` — the same component the profile's L.Topics tab
 *                uses, which is what keeps the two surfaces identical.
 *   My Opinions  the caller's own opinions. This is the only place in the app
 *                where a list of one person's opinions exists, and it works
 *                only because the server gates `/opinions/mine` to the caller.
 *                Opinions never appear on a profile.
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

export default function Opinions() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState('topics');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { topics, isLoading, error, refresh, create, remove } = useTopics({ limit: 100 });
  // Only fetch the private list once that tab is actually opened.
  const myOpinions = useMyOpinions(tab === 'mine');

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

  const resetComposer = () => {
    setTitle('');
    setDescription('');
    setCategory('');
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const topic = await create({
        title: title.trim(),
        description: description.trim() || undefined,
        category: category.trim() || undefined,
      });
      resetComposer();
      setCreateOpen(false);
      toast({ title: 'Topic created', description: 'Your L.Topic is live.' });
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
        keywords="opinions, topics, discussion, pseudonymous"
        canonical={`${window.location.origin}/opinions`}
      />

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        {/* Header */}
        <div className="sticky top-[52px] lg:top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border">
          <div className="flex items-center justify-between p-4 gap-3">
            <h1 className="text-2xl font-bold">Opinions</h1>
            <Button
              onClick={() => setCreateOpen(true)}
              className="h-8 px-4 rounded-full text-sm font-semibold"
            >
              <Plus className="h-4 w-4 mr-1" />
              Create L.Topic
            </Button>
          </div>

          <TabsList className="w-full justify-start rounded-none border-b-0 bg-transparent h-auto p-0 px-4">
            <TabsTrigger
              value="topics"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
            >
              <MessageSquare className="w-4 h-4 mr-2" />
              L.Topics
            </TabsTrigger>
            <TabsTrigger
              value="mine"
              className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3"
            >
              <VenetianMask className="w-4 h-4 mr-2" />
              My Opinions
            </TabsTrigger>
          </TabsList>

          {tab === 'topics' && (
            <>
              <div className="px-4 pt-3 pb-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search topics..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 h-10 bg-muted/50 border-none rounded-full focus-visible:ring-primary focus-visible:ring-offset-0"
                  />
                  {searchQuery && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 p-0"
                    >
                      ×
                    </Button>
                  )}
                </div>
              </div>

              <div className="px-4 pb-4">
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
            </>
          )}
        </div>

        {/* L.Topics */}
        <TabsContent value="topics" className="m-0 p-4">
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

          {!isLoading && !error && (
            <div className="space-y-4">
              {filteredTopics.map((topic) => (
                <TopicCard
                  key={topic.id}
                  topic={topic}
                  canDelete={!!user && topic.creator?.id === user.id}
                  onDelete={handleDeleteTopic}
                />
              ))}

              {filteredTopics.length === 0 && (
                <div className="text-center py-12">
                  <MessageSquare className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2">No topics yet</h3>
                  <p className="text-muted-foreground mb-4">
                    Start one and see what people really think.
                  </p>
                  <Button onClick={() => setCreateOpen(true)} className="rounded-full">
                    <Plus className="h-4 w-4 mr-2" />
                    Create L.Topic
                  </Button>
                </div>
              )}
            </div>
          )}
        </TabsContent>

        {/* My Opinions */}
        <TabsContent value="mine" className="m-0 p-4">
          <div className="mb-4 rounded-xl border border-border bg-muted/30 p-3">
            <div className="flex items-start gap-2">
              <VenetianMask className="w-4 h-4 mt-0.5 text-muted-foreground flex-shrink-0" />
              <div className="text-sm text-muted-foreground space-y-2">
                <p>
                  Only you can see this list. Your opinions never appear on your profile or
                  next to your name.
                </p>
                {/* Say plainly that the pseudonym is persistent. Calling this
                    "anonymous" would be a promise the feature doesn't keep:
                    every opinion below shares one ID, so anyone reading two of
                    them knows they came from the same person. */}
                <p>
                  They are published under your Opinion ID
                  {user?.opinionId ? (
                    <>
                      ,{' '}
                      <span className="font-mono font-semibold text-foreground break-all">
                        {user.opinionId}
                      </span>
                    </>
                  ) : null}
                  , which is the same on every opinion you write — so they can be recognised
                  as coming from one person, just not from <em>you</em>.
                </p>
              </div>
            </div>
          </div>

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
            <div className="space-y-4">
              {myOpinions.opinions.map((opinion) => (
                <OpinionCard
                  key={opinion.id}
                  opinion={opinion}
                  topicTitle={opinion.topicTitle}
                  onTopicClick={() => navigate(`/topic/${opinion.topicId}`)}
                  showVotes={false}
                  onDelete={() => handleDeleteOpinion(opinion.id)}
                />
              ))}

              {myOpinions.opinions.length === 0 && (
                <div className="text-center py-12">
                  <VenetianMask className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2">You haven't shared an opinion yet</h3>
                  <p className="text-muted-foreground mb-4">
                    Open a topic and say what you think — nobody sees who wrote it.
                  </p>
                  <Button onClick={() => setTab('topics')} variant="outline" className="rounded-full">
                    Browse L.Topics
                  </Button>
                </div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Create L.Topic */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) resetComposer();
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create an L.Topic</DialogTitle>
            <DialogDescription>
              Your name is shown on the topic. The opinions people leave on it show only
              their Opinion ID, not who they are.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Input
                placeholder="What should people weigh in on?"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={200}
              />
              <p className="text-xs text-muted-foreground mt-1 text-right">{title.length}/200</p>
            </div>
            <div>
              <Textarea
                placeholder="Add context (optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                rows={4}
              />
              <p className="text-xs text-muted-foreground mt-1 text-right">
                {description.length}/2000
              </p>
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
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={!title.trim() || submitting}>
              {submitting ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
