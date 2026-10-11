import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, Plus, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { OpinionsIcon } from '@/components/icons/OpinionsIcon';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';
import { fetchSlugAvailable } from '@/lib/api/opinions';
import { ROUTE_PATHS } from '@/lib/index';
import { useAuthGate } from '@/contexts/AuthGateContext';
import { AuthRequiredPanel } from '@/components/AuthRequiredPanel';
import {
  ComposeModal,
  CreatorHandle,
  OpinionCard,
  OpinionsAccountGate,
  OpinionsToast,
  TEXT_BODY,
  TopicCard,
  TopicMark,
  TopicMenu,
  TopicSave,
  TopicShare,
} from '@/components/opinions/OpinionsUI';
import {
  formatCount,
  opinionPath,
  queueView,
  topicCreatedLabel,
  topicPath,
  useOpinions,
} from '@/components/opinions/store';

/**
 * Opinions — anonymous opinions on L.Topics, on the Lokips API. Behaviour is
 * ported from the Opinions prototype
 * (kmIRRr5mpiSC07ZH-grok-workspace/src/components/opinions/OpinionsApp.tsx);
 * the layout is the app's own, built for laptop widths. One page, four
 * screens chosen by URL:
 *
 *   /opinions                        home: every L.Topic
 *   /opinions/my-opinions            the viewer's own opinions
 *   /opinions/new-topic              Create a Topic
 *   /opinions/:slug[/:opinionId]     a topic's thread (optionally focused)
 *
 * Topic slugs are letters + digits only, so the hyphenated screen names can
 * never collide with a topic.
 */

type OpinionRoute =
  | { screen: 'home' }
  | { screen: 'mine' }
  | { screen: 'create' }
  | { screen: 'thread'; slug: string; opinionId: string | null };

function resolveOpinionPath(pathname: string): OpinionRoute {
  let path = pathname.replace(/\/+$/, '');
  try {
    path = decodeURIComponent(path);
  } catch {
    /* malformed escape — use it raw */
  }
  if (path === '/opinions' || path === '') return { screen: 'home' };
  if (path === '/opinions/my-opinions') return { screen: 'mine' };
  if (path === '/opinions/new-topic') return { screen: 'create' };
  const [slug, opinionId] = path.slice('/opinions/'.length).split('/');
  return { screen: 'thread', slug, opinionId: opinionId || null };
}

/*
 * Layout: every screen opens with a ScreenBar exactly `--op-bar` tall, stuck at
 * `--op-top` (tokens on `.op-root` in index.css, which also shields this page
 * from the app's legacy element CSS). The thread's topic rail sticks beneath it.
 */
const STICKY_TOP = 'top-[var(--op-top)]';

const scrollTop = () => document.getElementById('main-scroll-container')?.scrollTo(0, 0);

export default function Opinions() {
  return (
    <OpinionsAccountGate>
      <OpinionsScreens />
    </OpinionsAccountGate>
  );
}

function OpinionsScreens() {
  const location = useLocation();
  const route = useMemo(() => resolveOpinionPath(location.pathname), [location.pathname]);
  const mineLoaded = useOpinions((s) => s.mineLoaded);
  const loadMine = useOpinions((s) => s.loadMine);
  const { isAuthenticated } = useAuthGate();

  // The viewer's opinion ID ("Posting as …") comes with My Opinions. `loadMine`
  // no-ops without a session, so this is safe for a signed-out visitor.
  useEffect(() => {
    if (!mineLoaded) loadMine().catch(() => {});
  }, [mineLoaded, loadMine]);

  useEffect(() => {
    if (route.screen === 'thread' && route.opinionId) return;
    scrollTop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <div className="op-root min-h-screen bg-background text-foreground">
      {route.screen === 'home' || route.screen === 'mine' ? <OpinionsBar active={route.screen} /> : null}
      {/* A div, not <main>: see the .op-root note in index.css. */}
      <div className="pb-16">
        {route.screen === 'home' ? <HomeView /> : null}
        {route.screen === 'thread' ? <ThreadView key={route.slug} slug={route.slug} focusId={route.opinionId} /> : null}
        {/* Reading Opinions is public, but these two screens are about the
            viewer's own account, so they prompt instead of rendering empty.
            `/opinions/*` is one route, so the gate has to be here rather than
            in `publicRoutes.ts`, which works on whole paths. */}
        {route.screen === 'mine' ? (
          isAuthenticated ? <MineView /> : <AuthRequiredPanel reason="see your own opinions" />
        ) : null}
        {route.screen === 'create' ? (
          isAuthenticated ? <CreateTopicPage /> : <AuthRequiredPanel reason="create an L.Topic" />
        ) : null}
      </div>
      <ComposeModal />
      <OpinionsToast />
    </div>
  );
}

/** Sticky top bar: optional back arrow, title (+ subtitle), then `children` laid out by the caller. */
function ScreenBar({
  onBack,
  title,
  subtitle,
  children,
}: {
  onBack?: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={`sticky ${STICKY_TOP} z-20 flex h-[var(--op-bar)] items-center gap-3 border-b border-border bg-background/80 px-6 backdrop-blur-sm`}
    >
      {onBack ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Back"
          onClick={onBack}
          className="-ml-2 shrink-0 rounded-full [&_svg]:size-5"
        >
          <ArrowLeft />
        </Button>
      ) : null}
      <div className="min-w-0">
        <h1 className="truncate text-xl leading-tight font-bold">{title}</h1>
        {subtitle ? <p className="truncate text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {children}
    </div>
  );
}

function NewTopicButton({ variant }: { variant?: 'outline' }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { requireAuth } = useAuthGate();
  return (
    <Button
      variant={variant}
      className="shrink-0 rounded-full"
      // Prompt here rather than letting the create screen do it: the form
      // can't be filled in without an account, so asking first is kinder
      // than navigating to a page that immediately covers itself.
      onClick={() => {
        if (!requireAuth('create an L.Topic')) return;
        navigate('/opinions/new-topic');
      }}
    >
      <Plus />
      {t('opinions.new_topic', 'New topic')}
    </Button>
  );
}

/** Home / My Opinions bar: the Social page's pill tabs, the viewer's opinion ID, "New topic". */
function OpinionsBar({ active }: { active: 'home' | 'mine' }) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const viewer = useOpinions((s) => s.viewer);
  const tab = (screen: 'home' | 'mine', label: string, to: string) => (
    <button
      type="button"
      aria-current={active === screen ? 'page' : undefined}
      onClick={() => (active === screen ? scrollTop() : navigate(to))}
      className={`rounded-full px-5 py-2 text-sm font-medium transition-colors ${
        active === screen ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted/50'
      }`}
    >
      {label}
    </button>
  );
  return (
    <ScreenBar title="Opinions" subtitle={t('opinions.anonymous_subtitle', 'Anonymous, under your opinion ID')}>
      <nav aria-label="Opinions" className="ml-4 flex items-center gap-1">
        {tab('home', t('opinions.rooms', 'Topics'), '/opinions')}
        {tab('mine', t('opinions.my_opinions', 'My opinions'), '/opinions/my-opinions')}
      </nav>
      <div className="ml-auto flex items-center gap-4">
        {viewer ? (
          <span className="whitespace-nowrap text-sm text-muted-foreground">
            {t('opinions.posting_as', 'Posting as')} <span className="font-semibold text-foreground">{viewer.opinionId}</span>
          </span>
        ) : null}
        <NewTopicButton />
      </div>
    </ScreenBar>
  );
}

function Loading() {
  return (
    <div className="flex justify-center py-20">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  );
}

/** The Notifications page's empty state. */
function EmptyState({
  title,
  body,
  icon,
  children,
}: {
  title: string;
  body?: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="px-6 py-20 text-center">
      <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-muted">
        {icon ?? <OpinionsIcon className="size-8 text-muted-foreground" />}
      </div>
      <h3 className="mb-2 text-xl font-semibold">{title}</h3>
      {body ? <p className="mx-auto max-w-sm text-muted-foreground">{body}</p> : null}
      {children ? <div className="mt-5">{children}</div> : null}
    </div>
  );
}

/** A load that failed: what failed, why, and a retry. */
function ErrorState({ title, error, onRetry }: { title: string; error: string; onRetry: () => void }) {
  return (
    <EmptyState title={title} body={error} icon={<AlertCircle className="size-8 text-destructive" />}>
      <Button variant="outline" className="rounded-full" onClick={onRetry}>
        <RotateCw />
        Try again
      </Button>
    </EmptyState>
  );
}

/** "Show more" with its own pending state. A failure toasts and leaves the button there to retry. */
function LoadMore({ onLoad }: { onLoad: () => Promise<void> }) {
  const showToast = useOpinions((s) => s.showToast);
  const [loading, setLoading] = useState(false);
  const load = () => {
    setLoading(true);
    onLoad()
      .catch((e) => showToast(`Couldn't load more. ${apiErrorMessage(e)}`))
      .finally(() => setLoading(false));
  };
  const { t } = useLanguage();
  return (
    <Button variant="ghost" className="rounded-full text-primary" disabled={loading} onClick={load}>
      {loading ? <Loader2 className="animate-spin" /> : null}
      {t('feed.show_more', 'Show more')}
    </Button>
  );
}

function HomeView() {
  const homeIds = useOpinions((s) => s.homeIds);
  const loaded = useOpinions((s) => s.homeLoaded);
  const cursor = useOpinions((s) => s.homeCursor);
  const loadHome = useOpinions((s) => s.loadHome);
  const openCompose = useOpinions((s) => s.openCompose);
  const showToast = useOpinions((s) => s.showToast);
  const [error, setError] = useState<string | null>(null);
  /** Infinite scroll; after a failed page it falls back to a "Show more" button. */
  const [autoMore, setAutoMore] = useState(true);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setError(null);
    loadHome().catch((e) => {
      // Topics from an earlier visit stay on screen; only a first load shows the error state.
      if (useOpinions.getState().homeLoaded) showToast(`Couldn't refresh topics. ${apiErrorMessage(e)}`);
      else setError(apiErrorMessage(e));
    });
  }, [loadHome, showToast]);
  useEffect(load, [load]);

  // Load the next page when the end of the grid scrolls into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!cursor || !el || !autoMore) return;
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      loadHome(true).catch((e) => {
        setAutoMore(false);
        showToast(`Couldn't load more topics. ${apiErrorMessage(e)}`);
      });
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [cursor, loadHome, autoMore, showToast]);

  if (!loaded) {
    return error ? <ErrorState title="Couldn't load topics" error={error} onRetry={load} /> : <Loading />;
  }
  if (homeIds.length === 0) {
    return (
      <EmptyState title="No L.Topics yet" body="Start the first topic and let people weigh in anonymously.">
        <NewTopicButton />
      </EmptyState>
    );
  }
  return (
    <>
      <div className="grid grid-cols-2 gap-4 p-6">
        {homeIds.map((id) => (
          <TopicCard key={id} id={id} onWrite={() => openCompose(id)} />
        ))}
      </div>
      {cursor && autoMore ? (
        <div ref={sentinel} className="flex justify-center pb-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : null}
      {cursor && !autoMore ? (
        <div className="flex justify-center pb-6">
          <LoadMore onLoad={() => loadHome(true)} />
        </div>
      ) : null}
    </>
  );
}

function ThreadView({ slug, focusId }: { slug: string; focusId: string | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const loadThread = useOpinions((s) => s.loadThread);
  const loadMoreThread = useOpinions((s) => s.loadMoreThread);
  const openCompose = useOpinions((s) => s.openCompose);
  const topics = useOpinions((s) => s.topics);
  const opinions = useOpinions((s) => s.opinions);
  const threads = useOpinions((s) => s.threads);
  const viewer = useOpinions((s) => s.viewer);
  const flashId = useOpinions((s) => s.flashId);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const from = (location.state as { from?: string; compose?: boolean } | null) ?? null;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    loadThread(slug, focusId ?? undefined).then(
      (t) => {
        if (cancelled) return;
        setTopicId(t.id);
        queueView('topic', t.id);
        // "Write opinion" on a profile card lands here with the dialog open.
        if (from?.compose) openCompose(t.id);
      },
      (e) => {
        if (cancelled) return;
        // Only a 404 means the topic is gone; anything else is worth a retry.
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        else setError(apiErrorMessage(e));
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, focusId, attempt]);

  useEffect(() => {
    if (!focusId || !topicId) return;
    document.getElementById(`opinion-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId, topicId]);

  const topic = topicId ? topics[topicId] : undefined;
  const thread = topicId ? threads[topicId] : undefined;
  // The store keeps `ids` ranked on server counts (see `rank`); don't re-sort here
  // on the optimistic ones, or a card moves under the pointer mid-click.
  const list = useMemo(() => (thread?.ids ?? []).map((id) => opinions[id]).filter(Boolean), [thread, opinions]);

  // A vote just landed and may have re-ranked its card: keep it in view.
  useEffect(() => {
    if (flashId) document.getElementById(`opinion-${flashId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [flashId]);

  // From Saved, back lands on Saved's Opinions tab, where the viewer came from.
  const back = () =>
    navigate(
      from?.from === 'mine' ? '/opinions/my-opinions' : from?.from === 'saved' ? `${ROUTE_PATHS.SAVED}?tab=opinions` : '/opinions',
    );

  if (missing) {
    return (
      <>
        <ScreenBar onBack={back} title="Topic not found" />
        <EmptyState title="This topic is gone" body="It may have been removed.">
          <Button variant="outline" className="rounded-full" onClick={back}>
            Back to Opinions
          </Button>
        </EmptyState>
      </>
    );
  }
  if (!topic && error) {
    return (
      <>
        <ScreenBar onBack={back} title={`L.${slug}`} />
        <ErrorState title="Couldn't load this topic" error={error} onRetry={() => setAttempt((n) => n + 1)} />
      </>
    );
  }
  if (!topic) return <Loading />;

  return (
    <>
      <ScreenBar onBack={back} title={topic.name} subtitle={`${formatCount(topic.opinionCount)} opinions`}>
        <div className="ml-auto">
          <NewTopicButton variant="outline" />
        </div>
      </ScreenBar>
      <div className="grid grid-cols-[minmax(0,1fr)_18rem] items-start gap-6 p-6">
        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3 text-sm font-bold">Top opinions</h2>
          {list.length === 0 ? (
            <EmptyState title="No opinions yet" body="Be the first to weigh in.">
              <Button className="rounded-full" onClick={() => openCompose(topic.id)}>
                Write opinion
              </Button>
            </EmptyState>
          ) : (
            <div className="divide-y divide-border">
              {list.map((o) => (
                <OpinionCard key={o.id} id={o.id} slug={topic.slug} highlight={o.id === focusId || o.id === flashId} />
              ))}
            </div>
          )}
          {thread?.cursor ? (
            <div className="flex justify-center border-t border-border py-3">
              <LoadMore onLoad={() => loadMoreThread(topic.id)} />
            </div>
          ) : null}
        </section>

        {/* The topic stays in view while the thread scrolls. */}
        <aside className="sticky top-[calc(var(--op-top)_+_var(--op-bar)_+_1.5rem)] rounded-2xl border border-border bg-card p-5">
          <TopicMenu id={topic.id} className="float-right -mt-1 -mr-2" onDeleted={() => navigate(ROUTE_PATHS.OPINIONS)} />
          <TopicMark name={topic.name} logo={topic.logo} big />
          <p className="mt-3 text-lg leading-tight font-bold break-words">{topic.name}</p>
          <div className="mt-1">
            <CreatorHandle handle={topic.creatorHandle} />
          </div>
          <p className={`mt-3 ${TEXT_BODY} break-words`}>{topic.description}</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4">
            <div>
              <dt className="text-xs text-muted-foreground">Opinions</dt>
              <dd className="text-lg font-bold tabular-nums">{formatCount(topic.opinionCount)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Views</dt>
              <dd className="text-lg font-bold tabular-nums">{formatCount(topic.views)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">{topicCreatedLabel(topic.createdAt)}</p>
          <div className="mt-4 flex items-center gap-1">
            <Button className="mr-1 flex-1 rounded-full" onClick={() => openCompose(topic.id)}>
              Write opinion
            </Button>
            <TopicShare slug={topic.slug} />
            <TopicSave id={topic.id} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {viewer ? `You'll post as ${viewer.opinionId}. ` : ''}Anonymous to others, always.
          </p>
        </aside>
      </div>
    </>
  );
}

function MineView() {
  const navigate = useNavigate();
  const mineIds = useOpinions((s) => s.mineIds);
  const opinions = useOpinions((s) => s.opinions);
  const topics = useOpinions((s) => s.topics);
  const loaded = useOpinions((s) => s.mineLoaded);
  const cursor = useOpinions((s) => s.mineCursor);
  const loadMine = useOpinions((s) => s.loadMine);
  const showToast = useOpinions((s) => s.showToast);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    loadMine().catch((e) => {
      if (useOpinions.getState().mineLoaded) showToast(`Couldn't refresh your opinions. ${apiErrorMessage(e)}`);
      else setError(apiErrorMessage(e));
    });
  }, [loadMine, showToast]);
  useEffect(load, [load]);

  const openThread = (slug: string, opinionId?: string) =>
    navigate(opinionId ? opinionPath(slug, opinionId) : topicPath(slug), { state: { from: 'mine' } });

  if (!loaded) {
    return error ? <ErrorState title="Couldn't load your opinions" error={error} onRetry={load} /> : <Loading />;
  }
  if (mineIds.length === 0) {
    return (
      <EmptyState
        title="No opinions yet"
        body="Opinions you write on any topic show up here. Only you can see they're yours."
      >
        <Button variant="outline" className="rounded-full" onClick={() => navigate('/opinions')}>
          Browse topics
        </Button>
      </EmptyState>
    );
  }
  return (
    <div className="max-w-3xl space-y-4 p-6">
      {mineIds.map((id) => {
        const topic = opinions[id]?.topic;
        if (!topic) return null;
        return (
          <article key={id} className="overflow-hidden rounded-2xl border border-border bg-card">
            <button
              type="button"
              onClick={() => openThread(topic.slug, id)}
              className="flex w-full items-center gap-3 border-b border-border px-5 py-3 text-left transition-colors hover:bg-muted/30"
            >
              <TopicMark name={topic.name} logo={topics[topic.id]?.logo} />
              <div className="min-w-0">
                <p className="truncate font-bold">{topic.name}</p>
                <p className="truncate text-sm text-muted-foreground">{topic.description}</p>
              </div>
            </button>
            <OpinionCard id={id} slug={topic.slug} showIdentity={false} countView={false} />
            <div className="flex justify-end border-t border-border px-3 py-2">
              <Button variant="ghost" size="sm" className="rounded-full text-primary" onClick={() => openThread(topic.slug)}>
                View all opinions
                <ArrowRight />
              </Button>
            </div>
          </article>
        );
      })}
      {cursor ? (
        <div className="flex justify-center">
          <LoadMore onLoad={() => loadMine(true)} />
        </div>
      ) : null}
    </div>
  );
}

/** Crop a PNG/JPG to a 160px square data: URL, the size the API stores. */
function readTopicLogo(file: File): Promise<string> {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  const png = type === 'image/png' || name.endsWith('.png');
  const jpg = type === 'image/jpeg' || type === 'image/jpg' || name.endsWith('.jpg') || name.endsWith('.jpeg');
  const badType = type !== '' && type !== 'image/png' && type !== 'image/jpeg' && type !== 'image/jpg';
  if (badType || (!png && !jpg)) return Promise.reject(new Error('type'));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 160;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('read'));
        return;
      }
      const scale = Math.max(size / img.width, size / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      URL.revokeObjectURL(url);
      resolve(png && !jpg ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('read'));
    };
    img.src = url;
  });
}

const FIELD = 'rounded-lg border bg-background transition-colors';

function CreateTopicPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const createTopic = useOpinions((s) => s.createTopic);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [logo, setLogo] = useState<string | null>(null);
  const [logoError, setLogoError] = useState('');
  /** Lower-cased slug the server said is taken (the check is case-insensitive). */
  const [taken, setTaken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const invalidChars = slug.length > 0 && /[^a-zA-Z0-9]/.test(slug);

  // Live "already exists" check, debounced.
  useEffect(() => {
    if (!slug || invalidChars) return;
    const handle = window.setTimeout(() => {
      fetchSlugAvailable(slug).then(
        (r) => {
          if (!r.available) setTaken(slug.toLowerCase());
        },
        () => {},
      );
    }, 300);
    return () => window.clearTimeout(handle);
  }, [slug, invalidChars]);

  const exists = !invalidChars && slug.length > 0 && taken === slug.toLowerCase();
  const descOver = description.length > 200;
  const nameOk = /^[a-zA-Z0-9]{1,50}$/.test(slug) && !exists;
  const descOk = description.trim().length > 0 && !descOver;
  const nameError = invalidChars
    ? 'Letters and numbers only. No spaces or special characters.'
    : exists
      ? 'This topic already exists. Try a different name.'
      : '';

  const onLogo = (file: File | undefined) => {
    if (!file) return;
    void readTopicLogo(file).then(
      (src) => {
        setLogo(src);
        setLogoError('');
      },
      () => {
        setLogo(null);
        setLogoError('PNG or JPG only.');
      },
    );
    if (fileRef.current) fileRef.current.value = '';
  };

  const submit = async () => {
    if (!nameOk || !descOk || saving) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await createTopic(slug, description, logo);
      navigate('/opinions');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setTaken(slug.toLowerCase());
      else setSubmitError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ScreenBar
        onBack={() => navigate('/opinions')}
        title={t('opinions.create_topic', 'Create a topic')}
        subtitle={t('opinions.create_topic_subtitle', "Topics start with L. and can't be renamed. Choose wisely.")}
      />
      <form
        className="max-w-2xl p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="space-y-6 rounded-2xl border border-border bg-card p-6">
          <div>
            <p className="text-sm font-semibold">{t('opinions.topic_logo', 'Topic logo')}</p>
            <div className="mt-2 flex items-center gap-4">
              <TopicMark name={slug ? `L.${slug}` : 'L'} logo={logo} big />
              <div>
                <Button type="button" variant="outline" className="rounded-full" onClick={() => fileRef.current?.click()}>
                  {logo ? t('opinions.change_logo', 'Change logo') : t('opinions.upload_logo', 'Upload logo')}
                </Button>
                <p className={`mt-1.5 text-xs ${logoError ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {logoError || 'PNG or JPG only.'}
                </p>
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              className="sr-only"
              onChange={(event) => onLogo(event.target.files?.[0])}
            />
          </div>

          <div>
            <label className="text-sm font-semibold" htmlFor="topic-name">
              {t('opinions.topic_name', 'Topic name')}
            </label>
            <div
              className={`mt-2 flex items-center ${FIELD} ${nameError ? 'border-destructive' : 'border-input focus-within:border-primary'}`}
            >
              <span className={`pl-3 ${TEXT_BODY} font-semibold text-muted-foreground`}>L.</span>
              <input
                id="topic-name"
                ref={nameRef}
                value={slug}
                maxLength={50}
                placeholder="diwali2026"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => setSlug(event.target.value.slice(0, 50))}
                className={`h-11 min-w-0 flex-1 bg-transparent pr-3 pl-0.5 ${TEXT_BODY} outline-none placeholder:text-muted-foreground`}
              />
            </div>
            <div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
              <p className={nameError ? 'text-destructive' : 'text-muted-foreground'}>
                {nameError || 'Letters and numbers only. No spaces or special characters.'}
              </p>
              <span className="shrink-0 tabular-nums text-muted-foreground">{slug.length}/50</span>
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold" htmlFor="topic-desc">
              Description
            </label>
            <textarea
              id="topic-desc"
              value={description}
              rows={4}
              placeholder="What's this topic about? Max 200 characters."
              onChange={(event) => setDescription(event.target.value)}
              className={`mt-2 w-full resize-none px-3 py-2.5 ${FIELD} ${TEXT_BODY} outline-none placeholder:text-muted-foreground ${descOver ? 'border-destructive' : 'border-input focus:border-primary'}`}
            />
            <div className="mt-1.5 flex items-start justify-between gap-3 text-xs">
              <p className="text-destructive">{descOver ? 'Max 200 characters.' : ''}</p>
              <span className={`shrink-0 tabular-nums ${descOver ? 'text-destructive' : 'text-muted-foreground'}`}>
                {description.length}/200
              </span>
            </div>
          </div>

          {submitError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Couldn't create the topic. {submitError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-border pt-5">
            <Button type="button" variant="ghost" className="rounded-full" onClick={() => navigate('/opinions')}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button type="submit" className="rounded-full px-6" disabled={!nameOk || !descOk || saving}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {saving ? t('opinions.creating', 'Creating…') : t('opinions.create_topic', 'Create topic')}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
