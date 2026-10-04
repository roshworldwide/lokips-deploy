import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Eye, Loader2, Plus, RotateCw } from 'lucide-react';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';
import { fetchSlugAvailable } from '@/lib/api/opinions';
import { ROUTE_PATHS } from '@/lib/index';
import { cn } from '@/lib/utils';
import {
  C,
  ComposeModal,
  CreatorHandle,
  OpinionCard,
  OpinionsAccountGate,
  OpinionsToast,
  OutlinePill,
  T,
  TopicCard,
  TopicMark,
  TopicMenu,
  TopicSave,
  TopicShare,
} from '@/components/opinions/OpinionsUI';
import { formatCount, opinionPath, queueView, topicPath, useOpinions } from '@/components/opinions/store';

/**
 * Opinions — anonymous opinions on L.Topics, on the Lokips API. Behaviour is
 * ported from the Opinions prototype
 * (kmIRRr5mpiSC07ZH-grok-workspace/src/components/opinions/OpinionsApp.tsx);
 * since 2026-10-04 the look is the iOS app's (Features/Opinions/OpinionsViews.swift),
 * as a centred phone-width column. One page, four screens chosen by URL:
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
 * Layout: every screen opens with a NavBar exactly `--op-bar` tall, stuck at
 * `--op-top` (tokens on `.op-root` in index.css, which also shields this page
 * from the app's legacy element CSS).
 */
const STICKY_TOP = 'top-[var(--op-top)]';

const scrollTop = () => document.getElementById('main-scroll-container')?.scrollTo(0, 0);

/**
 * iOS forces the window light while Opinions is up (`LightOnlyScreenKey`), and
 * so does this page: it lifts the app's `dark` class off <html> until it
 * leaves. Nothing re-adds it meanwhile — the theme is applied once in main.tsx
 * and otherwise only by the Settings page.
 */
function useLightOnly() {
  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains('dark')) return;
    root.classList.remove('dark');
    return () => root.classList.add('dark');
  }, []);
}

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
  useLightOnly();

  // The viewer's opinion ID ("Posting as …") comes with My Opinions.
  useEffect(() => {
    if (!mineLoaded) loadMine().catch(() => {});
  }, [mineLoaded, loadMine]);

  useEffect(() => {
    if (route.screen === 'thread' && route.opinionId) return;
    scrollTop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <div className="op-root min-h-screen bg-white">
      {/* A div, not <main>: see the .op-root note in index.css. */}
      <div className={`mx-auto flex min-h-screen max-w-[600px] flex-col border-x ${C.line}`}>
        {route.screen === 'home' ? <HomeView /> : null}
        {route.screen === 'thread' ? <ThreadView key={route.slug} slug={route.slug} focusId={route.opinionId} /> : null}
        {route.screen === 'mine' ? <MineView /> : null}
        {route.screen === 'create' ? <CreateTopicPage /> : null}
      </div>
      <ComposeModal />
      <OpinionsToast />
    </div>
  );
}

/**
 * iOS's inline navigation bar: "‹ Back" on the left, the title block centred,
 * trailing items on the right. Solid white with a hairline, no backdrop blur.
 * Flex rather than grid: a legacy phone rule flattens every `.grid`.
 */
function NavBar({ onBack, title, trailing }: { onBack?: () => void; title: ReactNode; trailing?: ReactNode }) {
  return (
    <div className={`sticky ${STICKY_TOP} z-20 flex h-[var(--op-bar)] shrink-0 items-center gap-2 border-b ${C.line} bg-white px-4`}>
      <div className="flex min-w-0 flex-1 basis-0 items-center">
        {onBack ? (
          <button type="button" onClick={onBack} className={`-ml-2 inline-flex items-center ${T.body} ${C.blue} hover:opacity-70`}>
            <ChevronLeft className="size-7" strokeWidth={2.25} />
            <span className="-ml-0.5">Back</span>
          </button>
        ) : null}
      </div>
      <div className="min-w-0 flex-[2] basis-0 text-center">{title}</div>
      <div className="flex min-w-0 flex-1 basis-0 items-center justify-end gap-2">{trailing}</div>
    </div>
  );
}

/** A plain one-line bar title (iOS `.navigationTitle` in `.inline` mode). */
function BarTitle({ children }: { children: ReactNode }) {
  return <h1 className={`truncate ${T.headline} tracking-normal ${C.ink}`}>{children}</h1>;
}

/** iOS's thread-bar mark: a filled up and a filled down triangle, stacked. Decorative. */
function VoteMark() {
  return (
    <svg viewBox="0 0 12 22" className={`h-[22px] w-3 shrink-0 ${C.blue}`} aria-hidden="true">
      <path d="M6 1 11.5 9.5H.5ZM6 21 .5 12.5h11Z" fill="currentColor" />
    </svg>
  );
}

function Loading() {
  return (
    <div className="flex justify-center py-20">
      <Loader2 className={`size-6 animate-spin ${C.muted}`} />
    </div>
  );
}

/** iOS's plain empty text, plus a call to action where there is one. */
function EmptyState({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="px-6 pt-16 pb-10 text-center">
      <p className={`${T.headline} ${C.ink}`}>{title}</p>
      {body ? <p className={`mx-auto mt-1 max-w-sm ${T.sub} ${C.muted}`}>{body}</p> : null}
      {children ? <div className="mt-5 flex justify-center">{children}</div> : null}
    </div>
  );
}

/** A load that failed: what failed, why, and a retry. */
function ErrorState({ title, error, onRetry }: { title: string; error: string; onRetry: () => void }) {
  return (
    <EmptyState title={title} body={error}>
      <OutlinePill onClick={onRetry}>
        <RotateCw className="size-4" />
        Try again
      </OutlinePill>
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
  return (
    <button
      type="button"
      disabled={loading}
      onClick={load}
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 ${T.sub} font-semibold ${C.blue} hover:bg-[#1D9BF0]/10 disabled:opacity-60`}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : null}
      Show more
    </button>
  );
}

function HomeView() {
  const navigate = useNavigate();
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
  const newTopic = () => navigate('/opinions/new-topic');

  const load = useCallback(() => {
    setError(null);
    loadHome().catch((e) => {
      // Topics from an earlier visit stay on screen; only a first load shows the error state.
      if (useOpinions.getState().homeLoaded) showToast(`Couldn't refresh topics. ${apiErrorMessage(e)}`);
      else setError(apiErrorMessage(e));
    });
  }, [loadHome, showToast]);
  useEffect(load, [load]);

  // Load the next page when the end of the list scrolls into view.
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

  let body: ReactNode;
  if (!loaded) {
    body = error ? <ErrorState title="Couldn't load topics" error={error} onRetry={load} /> : <Loading />;
  } else if (homeIds.length === 0) {
    body = (
      <EmptyState title="No L.Topics yet" body="Start the first topic and let people weigh in anonymously.">
        <OutlinePill onClick={newTopic}>
          <Plus className="size-4" />
          New topic
        </OutlinePill>
      </EmptyState>
    );
  } else {
    body = (
      <>
        {homeIds.map((id) => (
          <TopicCard key={id} id={id} onWrite={() => openCompose(id)} />
        ))}
        {cursor && autoMore ? (
          <div ref={sentinel} className="flex justify-center py-6">
            <Loader2 className={`size-5 animate-spin ${C.muted}`} />
          </div>
        ) : null}
        {cursor && !autoMore ? (
          <div className="flex justify-center py-6">
            <LoadMore onLoad={() => loadHome(true)} />
          </div>
        ) : null}
      </>
    );
  }

  return (
    <>
      <NavBar
        title={
          <>
            <h1 className={`truncate ${T.title2} font-semibold tracking-normal ${C.ink}`}>Opinions</h1>
            <p className={`truncate ${T.caption} ${C.muted}`}>Anonymous, under your opinion ID</p>
          </>
        }
        trailing={
          <button
            type="button"
            onClick={() => navigate('/opinions/my-opinions')}
            className={`shrink-0 rounded-full border border-[#1D9BF0] px-3 py-1.5 ${T.sub} font-bold whitespace-nowrap ${C.blue} transition-colors hover:bg-[#1D9BF0]/10`}
          >
            My opinions
          </button>
        }
      />
      <div className="flex-1">{body}</div>
      {/* iOS's floating "+": pinned to the bottom of the viewport while the list scrolls. */}
      <div className="pointer-events-none sticky bottom-0 flex justify-end p-5">
        <button
          type="button"
          aria-label="New topic"
          onClick={newTopic}
          className="pointer-events-auto inline-flex size-14 items-center justify-center rounded-full bg-[#1D9BF0] text-white shadow-[0_3px_6px_rgba(0,0,0,0.3)] transition-transform hover:scale-105"
        >
          <Plus className="size-6" strokeWidth={2.75} />
        </button>
      </div>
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
        // "Write opinion" on a profile card lands here with the sheet open.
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
        <NavBar onBack={back} title={<BarTitle>Topic not found</BarTitle>} />
        <EmptyState title="This topic is gone" body="It may have been removed.">
          <OutlinePill onClick={back}>Back to Opinions</OutlinePill>
        </EmptyState>
      </>
    );
  }
  if (!topic) {
    return (
      <>
        <NavBar onBack={back} title={<BarTitle>{`L.${slug}`}</BarTitle>} />
        {error ? <ErrorState title="Couldn't load this topic" error={error} onRetry={() => setAttempt((n) => n + 1)} /> : <Loading />}
      </>
    );
  }

  return (
    <>
      <NavBar
        onBack={back}
        title={
          <>
            <h1 className={`truncate ${T.headline} tracking-normal ${C.blue}`}>{topic.name}</h1>
            <CreatorHandle handle={topic.creatorHandle} small />
          </>
        }
        trailing={
          <>
            <VoteMark />
            <button
              type="button"
              aria-label="New topic"
              onClick={() => navigate('/opinions/new-topic')}
              className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full ${C.blue} hover:bg-[#1D9BF0]/10`}
            >
              <Plus className="size-6" strokeWidth={2.25} />
            </button>
            {/* Its creator may delete the topic; everyone else gets no ⋯ at all. */}
            <TopicMenu topic={topic} onDeleted={() => navigate('/opinions')} />
          </>
        }
      />
      <div className="space-y-3 p-4">
        <p className={`${T.body} font-semibold break-words ${C.ink}`}>{topic.description}</p>
        <div className={`flex items-center gap-3 ${T.sub} tabular-nums ${C.muted}`}>
          <span>{formatCount(topic.opinionCount)} opinions</span>
          <span className="inline-flex items-center gap-1" aria-label={`${topic.views} views`}>
            <Eye className="size-[18px]" strokeWidth={1.75} />
            {formatCount(topic.views)}
          </span>
          {/* -mx: the 32px hit areas, not the 18px icons, would set the gaps. */}
          <TopicShare slug={topic.slug} className={`-mx-1.5 ${C.muted}`} />
          <TopicSave id={topic.id} className="-mx-1.5" />
        </div>
        <button
          type="button"
          onClick={() => openCompose(topic.id)}
          className={`h-10 w-full rounded-full bg-[#0F1419] ${T.sub} font-bold text-white transition-opacity hover:opacity-90`}
        >
          Write opinion
        </button>
        {list.length === 0 ? (
          <EmptyState title="No opinions yet" body="Be the first to weigh in." />
        ) : (
          <div className="space-y-3">
            {list.map((o) => (
              <OpinionCard key={o.id} id={o.id} slug={topic.slug} highlight={o.id === focusId || o.id === flashId} />
            ))}
          </div>
        )}
        {thread?.cursor ? (
          <div className="flex justify-center">
            <LoadMore onLoad={() => loadMoreThread(topic.id)} />
          </div>
        ) : null}
      </div>
    </>
  );
}

function MineView() {
  const navigate = useNavigate();
  const mineIds = useOpinions((s) => s.mineIds);
  const opinions = useOpinions((s) => s.opinions);
  const viewer = useOpinions((s) => s.viewer);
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

  // An opinion deleted from here leaves the store's map, so filter on it.
  const list = mineIds.filter((id) => opinions[id]?.topic);

  let body: ReactNode;
  if (!loaded) {
    body = error ? <ErrorState title="Couldn't load your opinions" error={error} onRetry={load} /> : <Loading />;
  } else if (list.length === 0) {
    body = (
      <EmptyState title="No opinions yet" body="Opinions you write on any topic show up here. Only you can see they're yours.">
        <OutlinePill onClick={() => navigate('/opinions')}>Browse topics</OutlinePill>
      </EmptyState>
    );
  } else {
    body = (
      <div className="space-y-3 p-4">
        <p className={`${T.sub} ${C.muted}`}>All your opinions across every topic.</p>
        {list.map((id) => {
          const topic = opinions[id].topic!;
          return (
            <article key={id} className={`rounded-[16px] border ${C.line} p-4`}>
              <button
                type="button"
                onClick={() => openThread(topic.slug, id)}
                className={`block max-w-full truncate text-left ${T.headline} ${C.blue} hover:underline`}
              >
                {topic.name}
              </button>
              <p className={`mt-1.5 truncate ${T.sub} font-semibold ${C.ink}`}>{topic.description}</p>
              <div className="mt-1.5">
                <OpinionCard id={id} slug={topic.slug} showIdentity={false} countView={false} />
              </div>
              <div className="mt-1.5 flex justify-end">
                <OutlinePill onClick={() => openThread(topic.slug)}>View all opinions</OutlinePill>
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

  return (
    <>
      <NavBar
        onBack={() => navigate('/opinions')}
        title={<BarTitle>My opinions</BarTitle>}
        trailing={
          viewer ? (
            <span className={`truncate ${T.caption2} ${C.muted}`}>
              Posting as <span className="font-semibold">{viewer.opinionId}</span>
            </span>
          ) : null
        }
      />
      {body}
    </>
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

/** iOS's outlined field: 12px corners, a hairline (red on error). Blue on focus is the web's, for keyboards. */
const FIELD = 'rounded-[12px] border bg-transparent transition-colors';
const PLACEHOLDER = 'placeholder:text-[#536471]/60';

function CreateTopicPage() {
  const navigate = useNavigate();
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
      <NavBar onBack={() => navigate('/opinions')} title={<BarTitle>Create a topic</BarTitle>} />
      <form
        className="space-y-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className={`${T.sub} ${C.muted}`}>Topics start with L. and can't be renamed. Choose wisely.</p>

        {/* iOS: the whole row is the logo picker. */}
        <button
          type="button"
          aria-label={logo ? 'Change logo' : 'Upload logo'}
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-3 text-left"
        >
          <TopicMark name={slug ? `L.${slug}` : 'L'} logo={logo} big />
          <span className={`${T.caption} ${logoError ? C.danger : C.muted}`}>{logoError || 'PNG or JPG only.'}</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,.png,.jpg,.jpeg"
          className="sr-only"
          onChange={(event) => onLogo(event.target.files?.[0])}
        />

        <div>
          <label className={`block ${T.sub} font-bold ${C.ink}`} htmlFor="topic-name">
            Topic name
          </label>
          <div
            className={cn(
              'mt-2 flex items-center px-3',
              FIELD,
              nameError ? 'border-[#F4212E]' : `${C.line} focus-within:border-[#1D9BF0]`,
            )}
          >
            <span className={`${T.body} ${C.muted}`}>L.</span>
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
              className={`h-11 min-w-0 flex-1 bg-transparent pl-0.5 ${T.body} ${C.ink} outline-none ${PLACEHOLDER}`}
            />
          </div>
          <div className={`mt-1.5 flex items-start justify-between gap-3 ${T.caption}`}>
            <p className={nameError ? C.danger : C.muted}>
              {nameError || 'Letters and numbers only. No spaces or special characters.'}
            </p>
            <span className={`shrink-0 tabular-nums ${C.muted}`}>{slug.length}/50</span>
          </div>
        </div>

        <div>
          <label className={`block ${T.sub} font-bold ${C.ink}`} htmlFor="topic-desc">
            Description
          </label>
          <textarea
            id="topic-desc"
            value={description}
            rows={4}
            placeholder="What's this topic about? Max 200 characters."
            onChange={(event) => setDescription(event.target.value)}
            className={cn(
              'mt-2 block w-full resize-none p-3 outline-none',
              FIELD,
              T.body,
              C.ink,
              PLACEHOLDER,
              descOver ? 'border-[#F4212E]' : `${C.line} focus:border-[#1D9BF0]`,
            )}
          />
          <div className={`mt-1.5 flex items-start justify-between gap-3 ${T.caption}`}>
            <p className={C.danger}>{descOver ? 'Max 200 characters.' : ''}</p>
            <span className={`shrink-0 tabular-nums ${descOver ? C.danger : C.muted}`}>{description.length}/200</span>
          </div>
        </div>

        {submitError ? (
          <p role="alert" className={`rounded-[12px] bg-[#F4212E]/10 px-3 py-2 ${T.sub} ${C.danger}`}>
            Couldn't create the topic. {submitError}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={!nameOk || !descOk || saving}
          className={`flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#1D9BF0] ${T.headline} text-white transition-opacity disabled:opacity-40`}
        >
          {saving ? <Loader2 className="size-5 animate-spin" /> : null}
          {saving ? 'Creating…' : 'Create topic'}
        </button>
      </form>
    </>
  );
}
