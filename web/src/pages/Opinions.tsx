import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, Eye, Plus } from 'lucide-react';
import { ApiError, apiErrorMessage } from '@/lib/apiClient';
import { fetchSlugAvailable } from '@/lib/api/opinions';
import {
  ComposeModal,
  CreatorHandle,
  OpinionCard,
  OpinionsToast,
  Pill,
  TEXT_BODY,
  TopicCard,
  TopicMark,
  TopicSave,
  TopicShare,
  VoteArrow,
} from '@/components/opinions/OpinionsUI';
import { byScore, formatCount, opinionPath, queueView, topicPath, useOpinions } from '@/components/opinions/store';

/**
 * Opinions — a port of the Opinions prototype
 * (kmIRRr5mpiSC07ZH-grok-workspace/src/components/opinions/OpinionsApp.tsx)
 * onto the Lokips API. One page, four screens chosen by URL:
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

/** The mobile top bar (XLayout) is fixed over the scroll container, so sticky headers sit under it. */
const STICKY_TOP = 'top-[calc(52px_+_env(safe-area-inset-top))] lg:top-0';

const scrollTop = () => document.getElementById('main-scroll-container')?.scrollTo(0, 0);

export default function Opinions() {
  const location = useLocation();
  const navigate = useNavigate();
  const route = useMemo(() => resolveOpinionPath(location.pathname), [location.pathname]);
  const mineLoaded = useOpinions((s) => s.mineLoaded);
  const loadMine = useOpinions((s) => s.loadMine);

  // The viewer's opinion ID ("You'll appear as …") comes with My Opinions.
  useEffect(() => {
    if (!mineLoaded) loadMine().catch(() => undefined);
  }, [mineLoaded, loadMine]);

  useEffect(() => {
    if (route.screen === 'thread' && route.opinionId) return;
    scrollTop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <div className="min-h-dvh bg-op-sheet text-op-ink">
      <div className="mx-auto min-h-dvh w-full lg:max-w-6xl">
        {route.screen === 'home' ? (
          <header className={`sticky ${STICKY_TOP} z-20 border-b border-op-line bg-op-sheet/95 backdrop-blur`}>
            <div className="flex items-center justify-between gap-3 px-4 pt-3 lg:px-8">
              <button type="button" aria-label="Opinions home" onClick={scrollTop} className="rounded-full">
                <img src="/lokips-logo.jpg" alt="" width={40} height={40} className="size-10 rounded-full object-cover" />
              </button>
              <h1 className="min-w-0 flex-1 text-center text-2xl font-semibold lg:text-[28px] lg:leading-[1.15]">
                Opinions
              </h1>
              <button
                type="button"
                onClick={() => navigate('/opinions/my-opinions')}
                className="inline-flex h-9 shrink-0 items-center rounded-full border border-op-blue px-3 text-sm font-bold text-op-blue hover:bg-op-blue-wash"
              >
                My Opinions
              </button>
            </div>
            <p className="px-4 pt-2 pb-3 text-center text-sm text-op-muted lg:px-8">
              Opinions are anonymous, under your opinion ID.
            </p>
          </header>
        ) : null}

        <main className={route.screen === 'home' ? 'pb-28' : 'pb-10'}>
          {route.screen === 'home' ? <HomeView /> : null}
          {route.screen === 'thread' ? <ThreadView key={route.slug} slug={route.slug} focusId={route.opinionId} /> : null}
          {route.screen === 'mine' ? <MineView /> : null}
          {route.screen === 'create' ? <CreateTopicPage /> : null}
        </main>

        {route.screen === 'home' ? (
          <button
            type="button"
            aria-label="Create a topic"
            onClick={() => navigate('/opinions/new-topic')}
            className="fixed right-4 bottom-5 z-[55] inline-flex size-14 items-center justify-center rounded-full bg-op-blue text-white shadow-lg hover:bg-op-blue-deep lg:right-8"
            style={{ bottom: 'calc(env(safe-area-inset-bottom) + 20px)' }}
          >
            <Plus className="size-7" strokeWidth={2.5} />
          </button>
        ) : null}
      </div>
      <ComposeModal />
      <OpinionsToast />
    </div>
  );
}

function HomeView() {
  const homeIds = useOpinions((s) => s.homeIds);
  const loaded = useOpinions((s) => s.homeLoaded);
  const cursor = useOpinions((s) => s.homeCursor);
  const loadHome = useOpinions((s) => s.loadHome);
  const openCompose = useOpinions((s) => s.openCompose);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadHome().catch((e) => setError(apiErrorMessage(e)));
  }, [loadHome]);

  // Load the next page when the end of the grid scrolls into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!cursor || !el) return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadHome(true).catch(() => undefined);
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [cursor, loadHome]);

  if (!loaded) {
    return <p className={`px-4 py-16 text-center ${TEXT_BODY} text-op-muted`}>{error ?? 'Loading…'}</p>;
  }
  if (homeIds.length === 0) {
    return <p className={`px-4 py-16 text-center ${TEXT_BODY} text-op-muted`}>No L.Topics yet.</p>;
  }
  return (
    <>
      <div className="lg:grid lg:grid-cols-2 lg:gap-4 lg:px-6 lg:py-6">
        {homeIds.map((id) => (
          <TopicCard key={id} id={id} onWrite={() => openCompose(id)} />
        ))}
      </div>
      {cursor ? <div ref={sentinel} className="h-10" /> : null}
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
  const [topicId, setTopicId] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const from = (location.state as { from?: string; compose?: boolean } | null) ?? null;

  useEffect(() => {
    let cancelled = false;
    loadThread(slug, focusId ?? undefined).then(
      (t) => {
        if (cancelled) return;
        setTopicId(t.id);
        queueView('topic', t.id);
        // "Write opinion" on a profile card lands here with the sheet open.
        if (from?.compose) openCompose(t.id);
      },
      () => {
        if (!cancelled) setMissing(true);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, focusId]);

  useEffect(() => {
    if (!focusId || !topicId) return;
    document.getElementById(`opinion-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId, topicId]);

  const topic = topicId ? topics[topicId] : undefined;
  const thread = topicId ? threads[topicId] : undefined;
  // Re-sorted on every render so a vote moves an opinion, as in the prototype.
  const list = useMemo(
    () => (thread?.ids ?? []).map((id) => opinions[id]).filter(Boolean).sort(byScore),
    [thread, opinions],
  );

  const back = () => navigate(from?.from === 'mine' ? '/opinions/my-opinions' : '/opinions');

  if (missing) {
    return (
      <div className="px-4 py-10 text-center">
        <p className={`${TEXT_BODY} text-op-muted`}>This topic is gone.</p>
        <button type="button" className="mt-3 text-sm font-bold text-op-blue" onClick={back}>
          Back
        </button>
      </div>
    );
  }
  if (!topic) return <p className={`px-4 py-16 text-center ${TEXT_BODY} text-op-muted`}>Loading…</p>;

  return (
    <div className="lg:mx-auto lg:max-w-3xl">
      <div className={`sticky ${STICKY_TOP} z-20 border-b border-op-line bg-op-sheet/95 backdrop-blur`}>
        <div className="flex items-center gap-2 px-2 py-2">
          <button
            type="button"
            aria-label="Back"
            onClick={back}
            className="inline-flex size-11 items-center justify-center rounded-full text-op-ink"
          >
            <ChevronLeft className="size-6" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h1 className="truncate text-lg font-bold text-op-blue">{topic.name}</h1>
            <CreatorHandle handle={topic.creatorHandle} />
          </div>
          <span
            aria-hidden="true"
            className="inline-flex w-fit shrink-0 grow-0 flex-col items-center justify-center self-center text-op-blue"
          >
            <VoteArrow dir="up" active />
            <VoteArrow dir="down" active />
          </span>
          <button
            type="button"
            aria-label="Create a topic"
            onClick={() => navigate('/opinions/new-topic')}
            className="inline-flex size-11 items-center justify-center rounded-full text-op-blue"
          >
            <Plus className="size-6" strokeWidth={2.25} />
          </button>
        </div>
      </div>
      <div className="px-4 pt-4 lg:px-0">
        <p className={`${TEXT_BODY} break-words font-semibold text-op-ink`}>{topic.description}</p>
        <div className="mt-2 flex flex-nowrap items-center gap-3 text-sm text-op-muted">
          <span className="whitespace-nowrap">{formatCount(topic.opinionCount)} opinions</span>
          <span
            className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
            aria-label={`${topic.views} views`}
          >
            <Eye className="size-4" strokeWidth={1.75} />
            {formatCount(topic.views)}
          </span>
          <TopicShare slug={topic.slug} />
          <TopicSave id={topic.id} />
        </div>
      </div>
      {/* Sits flush under the 65px thread header (plus the mobile top bar). */}
      <div
        className="sticky top-[calc(117px_+_env(safe-area-inset-top))] z-10 border-b border-op-line bg-op-sheet px-4 py-3 lg:top-[65px] lg:px-0"
      >
        <button
          type="button"
          onClick={() => openCompose(topic.id)}
          className="inline-flex h-10 w-full items-center justify-center rounded-full bg-op-ink px-4 text-sm font-bold text-op-on-ink hover:opacity-80"
        >
          Write opinion
        </button>
      </div>
      <div className="divide-y divide-op-line px-4 lg:px-0">
        {list.length === 0 ? (
          <p className={`py-10 text-center ${TEXT_BODY} text-op-muted`}>No opinions yet. Be the first.</p>
        ) : (
          list.map((o) => <OpinionCard key={o.id} id={o.id} slug={topic.slug} highlight={o.id === focusId} />)
        )}
      </div>
      {thread?.cursor ? (
        <div className="flex justify-center py-4">
          <Pill tone="outline" onClick={() => void loadMoreThread(topic.id)}>
            Show more
          </Pill>
        </div>
      ) : null}
    </div>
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

  useEffect(() => {
    loadMine().catch(() => undefined);
  }, [loadMine]);

  const openThread = (slug: string, opinionId?: string) =>
    navigate(opinionId ? opinionPath(slug, opinionId) : topicPath(slug), { state: { from: 'mine' } });

  return (
    <div className="lg:mx-auto lg:max-w-3xl">
      <div className={`sticky ${STICKY_TOP} z-20 border-b border-op-line bg-op-sheet/95 backdrop-blur`}>
        <div className="flex items-center gap-2 px-2 py-2">
          <button
            type="button"
            aria-label="Back"
            onClick={() => navigate('/opinions')}
            className="inline-flex size-11 items-center justify-center rounded-full"
          >
            <ChevronLeft className="size-6" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center text-lg font-bold">My Opinions</h1>
          {viewer ? <p className="pr-2 text-xs text-op-muted">My ID: {viewer.opinionId}</p> : <span className="w-11" />}
        </div>
      </div>
      <p className="px-4 py-3 text-sm text-op-muted">All your opinions across every topic.</p>
      <div className="space-y-3 px-4 pb-6">
        {!loaded ? (
          <p className={`py-10 text-center ${TEXT_BODY} text-op-muted`}>Loading…</p>
        ) : mineIds.length === 0 ? (
          <p className={`py-10 text-center ${TEXT_BODY} text-op-muted`}>You haven't posted an opinion yet.</p>
        ) : (
          mineIds.map((id) => {
            const opinion = opinions[id];
            const topic = opinion?.topic;
            if (!topic) return null;
            return (
              <article key={id} className="rounded-[16px] border border-op-line p-4">
                <button
                  type="button"
                  className="text-left text-base font-bold text-op-blue"
                  onClick={() => openThread(topic.slug, id)}
                >
                  {topic.name}
                </button>
                <p className="truncate text-sm font-semibold text-op-ink">{topic.description}</p>
                <OpinionCard id={id} slug={topic.slug} showIdentity={false} countView={false} />
                <div className="flex justify-end">
                  <Pill tone="outline" onClick={() => openThread(topic.slug)}>
                    View all opinions
                  </Pill>
                </div>
              </article>
            );
          })
        )}
        {cursor ? (
          <div className="flex justify-center">
            <Pill tone="ghost" onClick={() => void loadMine(true)}>
              Show more
            </Pill>
          </div>
        ) : null}
      </div>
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

function CreateTopicPage() {
  const navigate = useNavigate();
  const createTopic = useOpinions((s) => s.createTopic);
  const showToast = useOpinions((s) => s.showToast);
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
        () => undefined,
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
    try {
      await createTopic(slug, description, logo);
      navigate('/opinions');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setTaken(slug.toLowerCase());
      else showToast(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lg:mx-auto lg:max-w-3xl">
      <div className={`sticky ${STICKY_TOP} z-20 border-b border-op-line bg-op-sheet/95 backdrop-blur`}>
        <div className="flex items-center gap-2 px-2 py-2">
          <button
            type="button"
            aria-label="Back"
            onClick={() => navigate('/opinions')}
            className="inline-flex size-11 items-center justify-center rounded-full text-op-ink"
          >
            <ChevronLeft className="size-6" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-center text-lg font-bold">Create a Topic</h1>
          <span className="size-11" />
        </div>
      </div>
      <form
        className="px-4 py-5 lg:px-0"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm text-op-muted">Topics start with L. and are permanent. Choose wisely.</p>

        <p className="mt-5 text-sm font-bold text-op-ink">Topic logo</p>
        <div className="mt-2 flex items-center gap-3">
          {logo ? (
            <img src={logo} alt="" className="size-16 rounded-[12px] object-cover" />
          ) : (
            <TopicMark name={slug ? `L.${slug}` : 'L'} size="size-16" />
          )}
          <div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex h-10 items-center rounded-full border border-op-blue bg-op-sheet px-4 text-sm font-bold text-op-blue"
            >
              {logo ? 'Change logo' : 'Upload logo'}
            </button>
            <p className={`mt-1 text-xs ${logoError ? 'text-op-danger' : 'text-op-muted'}`}>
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

        <label className="mt-5 block text-sm font-bold text-op-ink" htmlFor="topic-name">
          Topic name
        </label>
        <div
          className={`mt-2 flex items-center rounded-[12px] border ${nameError ? 'border-op-danger' : 'border-op-line'} focus-within:border-op-blue`}
        >
          <span className={`pl-3 ${TEXT_BODY} text-op-muted`}>L.</span>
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
            className={`h-12 min-w-0 flex-1 bg-transparent px-1 ${TEXT_BODY} text-op-ink outline-none`}
          />
        </div>
        <div className="mt-1 flex items-start justify-between gap-3">
          <p className={`text-xs ${nameError ? 'text-op-danger' : 'text-op-muted'}`}>
            {nameError || 'Letters and numbers only. No spaces or special characters.'}
          </p>
          <span className="shrink-0 text-xs tabular-nums text-op-muted">{slug.length}/50</span>
        </div>

        <label className="mt-5 block text-sm font-bold text-op-ink" htmlFor="topic-desc">
          Description
        </label>
        <textarea
          id="topic-desc"
          value={description}
          rows={4}
          placeholder="What's this topic about? Max 200 characters."
          onChange={(event) => setDescription(event.target.value)}
          className={`mt-2 w-full resize-none rounded-[12px] border bg-transparent px-3 py-3 ${TEXT_BODY} font-semibold text-op-ink outline-none ${descOver ? 'border-op-danger' : 'border-op-line focus:border-op-blue'}`}
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p className={`text-xs ${descOver ? 'text-op-danger' : 'text-op-muted'}`}>
            {descOver ? 'Max 200 characters.' : ''}
          </p>
          <span className={`shrink-0 text-xs tabular-nums ${descOver ? 'text-op-danger' : 'text-op-muted'}`}>
            {description.length}/200
          </span>
        </div>

        <div className="mt-6">
          <Pill tone="fill" type="submit" full disabled={!nameOk || !descOk || saving}>
            Create Topic
          </Pill>
        </div>
      </form>
    </div>
  );
}
