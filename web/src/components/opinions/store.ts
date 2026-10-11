import { create } from 'zustand';
import { apiErrorMessage, getAuthToken } from '@/lib/apiClient';
import { requestAuthPrompt } from '@/contexts/AuthGateContext';
import {
  createLTopic,
  deleteLTopic,
  deleteOpinion,
  fetchLTopic,
  fetchLTopics,
  fetchMyOpinions,
  fetchSavedOpinions,
  postOpinion,
  recordOpinionViews,
  reportOpinion,
  saveLTopic,
  saveOpinion,
  voteOpinion,
  type ApiLTopic,
  type ApiOpinion,
} from '@/lib/api/opinions';

/**
 * Opinions client state. Topics and opinions are kept in id-keyed maps so a
 * vote / save / view / new-opinion count updates every screen showing that
 * item (home grid, thread, My Opinions, the profile "L.Topics" tab) at once.
 *
 * zustand v5: select raw slices only (maps, id arrays, primitives) and derive
 * lists with useMemo in the component — a selector that builds a new array
 * re-renders forever.
 */

type Thread = { ids: string[]; cursor: string | null };

export type Viewer = { opinionId: string; handle: string };

/** Where the viewer's own opinion ID stands (`GET /opinions/me`). */
export type ViewerStatus = 'idle' | 'loading' | 'ready' | 'error';

type OpinionsState = {
  /**
   * The Lokips account this store's data belongs to. Viewer-specific state
   * (the opinion ID, My Opinions, votes, saves, `isMine`) must never outlive
   * a change of account — see `bindAccount`.
   */
  ownerId: string | null;
  viewer: Viewer | null;
  viewerStatus: ViewerStatus;
  topics: Record<string, ApiLTopic>;
  opinions: Record<string, ApiOpinion>;
  homeIds: string[];
  homeCursor: string | null;
  homeLoaded: boolean;
  threads: Record<string, Thread>;
  mineIds: string[];
  mineCursor: string | null;
  mineLoaded: boolean;
  composeTopicId: string | null;
  toast: string | null;
  /** The opinion whose vote just landed — flashed so the eye can follow it to its new rank. */
  flashId: string | null;

  /**
   * Point the store at the signed-in account (`null` = signed out). Moving to
   * a different account clears everything; the first bind just adopts the
   * account, since whatever loaded before it was loaded with that session.
   */
  bindAccount: (userId: string | null) => void;
  /** Load the viewer's opinion ID (`GET /opinions/me`) unless it's already here. Never throws. */
  ensureViewer: () => Promise<void>;
  putTopics: (list: ApiLTopic[]) => void;
  /** The Saved page's Opinions tab, newest save first. */
  loadSaved: () => Promise<{ topicIds: string[]; opinionIds: string[] }>;
  loadHome: (more?: boolean) => Promise<void>;
  loadMine: (more?: boolean) => Promise<void>;
  /** Resolves the topic by slug (or id) and loads its first page of opinions. */
  loadThread: (slug: string, focus?: string) => Promise<ApiLTopic>;
  loadMoreThread: (topicId: string) => Promise<void>;
  createTopic: (slug: string, description: string, logo: string | null) => Promise<ApiLTopic>;
  /** Throws on failure — the compose dialog shows the error inline and keeps the draft. */
  postOpinion: (topicId: string, text: string, avatarSeed: string) => Promise<ApiOpinion>;
  vote: (id: string, dir: 'up' | 'down') => void;
  toggleSaveOpinion: (id: string) => void;
  toggleSaveTopic: (id: string) => void;
  /**
   * Delete the viewer's own opinion. It leaves every list (thread, My
   * Opinions, Saved) and its topic's count drops. Never throws — a failure toasts.
   */
  removeOpinion: (id: string) => Promise<void>;
  /**
   * Delete a topic the viewer created, with all its opinions, from every list
   * (home, the profile L.Topics tab, Saved, My Opinions). Resolves false after
   * toasting the error.
   */
  removeTopic: (id: string) => Promise<boolean>;
  report: (id: string) => void;
  share: (path: string) => void;
  openCompose: (topicId: string) => void;
  closeCompose: () => void;
  showToast: (message: string) => void;
  clearToast: () => void;
};

const byId = <T extends { id: string }>(list: T[]) => Object.fromEntries(list.map((x) => [x.id, x]));
const uniq = (ids: string[]) => [...new Set(ids)];

/**
 * Only `/opinions/me` rows carry `topic`; a thread page or a vote response
 * returns the same opinion without it. Keep the one we already have, or the
 * My Opinions card loses its header.
 */
function mergeOpinions(map: Record<string, ApiOpinion>, list: ApiOpinion[]): Record<string, ApiOpinion> {
  const next = { ...map };
  for (const o of list) next[o.id] = o.topic ? o : { ...o, topic: map[o.id]?.topic };
  return next;
}

/** The API's `score`; derived the same way so an optimistic vote keeps it in step. */
export const scoreOf = (o: ApiOpinion) => o.upvotes - o.downvotes;

/** Thread order, as the server sorts it: best score, then more upvotes, then newest. */
export const byScore = (a: ApiOpinion, b: ApiOpinion) =>
  scoreOf(b) - scoreOf(a) || b.upvotes - a.upvotes || b.createdAt - a.createdAt;

/**
 * A thread's ids in rank order. Only called with server-confirmed counts
 * (a page load, a vote response) — never on the optimistic click, or the
 * card would jump out from under the pointer and the next click would land
 * on whichever opinion slid into its place.
 */
const rank = (ids: string[], opinions: Record<string, ApiOpinion>) =>
  ids
    .map((id) => opinions[id])
    .filter(Boolean)
    .sort(byScore)
    .map((o) => o.id);

/** `GET /opinions/me`'s identity, or null when it carries no usable opinion ID. */
export function viewerFrom(r: { opinionId?: unknown; handle?: unknown }): Viewer | null {
  if (typeof r.opinionId !== 'string' || r.opinionId.trim() === '') return null;
  return { opinionId: r.opinionId, handle: typeof r.handle === 'string' ? r.handle : '' };
}

/** Everything that belongs to one signed-in account. */
const accountData = () => ({
  viewer: null as Viewer | null,
  viewerStatus: 'idle' as ViewerStatus,
  topics: {} as Record<string, ApiLTopic>,
  opinions: {} as Record<string, ApiOpinion>,
  homeIds: [] as string[],
  homeCursor: null as string | null,
  homeLoaded: false,
  threads: {} as Record<string, Thread>,
  mineIds: [] as string[],
  mineCursor: null as string | null,
  mineLoaded: false,
  composeTopicId: null as string | null,
  toast: null as string | null,
  flashId: null as string | null,
});

/** The one in-flight `ensureViewer` request, shared by every caller. */
let viewerRequest: Promise<void> | null = null;

/**
 * Reading Opinions is public since 2026-10-11 (`GET /opinions/topics` and
 * `/topics/:idOrSlug` run on `optionalUser`), but every write still needs an
 * account, as do the per-account reads `/opinions/me` and `/opinions/saved`.
 *
 * This is a plain module, not a component, so it can't call
 * `useAuthGate().requireAuth`. `requestAuthPrompt` dispatches the window event
 * `AuthGateProvider` listens for — the same escape hatch
 * `UniversalPostActionsContext` uses.
 *
 * The token (rather than `ownerId`) is the signal deliberately: it's the exact
 * thing `apiClient` attaches to the request, so this check can't disagree with
 * whether the call would actually be authenticated. `ownerId` is also null
 * while `/auth/me` is still hydrating, which would prompt someone who is in
 * fact signed in.
 */
function gateWrite(reason: string): boolean {
  if (getAuthToken()) return true;
  requestAuthPrompt(reason);
  return false;
}

export const useOpinions = create<OpinionsState>((set, get) => ({
  ownerId: null,
  ...accountData(),

  bindAccount: (userId) => {
    const { ownerId } = get();
    if (ownerId === userId) return;
    if (ownerId === null) {
      set({ ownerId: userId });
      return;
    }
    // Another account (the web's "add account" flow signs in without a page
    // reload): the previous one's opinion ID would otherwise stay up in
    // "You'll appear as …", with its My Opinions, votes and saves.
    viewerRequest = null;
    resetViewQueue();
    set({ ...accountData(), ownerId: userId });
  },

  ensureViewer: () => {
    if (get().viewer) return Promise.resolve();
    // /opinions/me is per-account: a 401 here would be noise, and the
    // compose sheet that asks for it is gated anyway.
    if (!getAuthToken()) return Promise.resolve();
    if (viewerRequest) return viewerRequest;
    const owner = get().ownerId;
    set({ viewerStatus: 'loading' });
    const request = fetchMyOpinions()
      .then(
        (r) => {
          if (get().ownerId !== owner) return;
          const viewer = viewerFrom(r);
          set(viewer ? { viewer, viewerStatus: 'ready' } : { viewerStatus: 'error' });
        },
        () => {
          if (get().ownerId === owner) set({ viewerStatus: 'error' });
        },
      )
      .finally(() => {
        if (viewerRequest === request) viewerRequest = null;
      });
    viewerRequest = request;
    return request;
  },

  putTopics: (list) => set((s) => ({ topics: { ...s.topics, ...byId(list) } })),

  loadSaved: async () => {
    if (!getAuthToken()) return { topicIds: [], opinionIds: [] };
    const r = await fetchSavedOpinions();
    set((s) => ({ topics: { ...s.topics, ...byId(r.topics) }, opinions: mergeOpinions(s.opinions, r.opinions) }));
    return { topicIds: r.topics.map((t) => t.id), opinionIds: r.opinions.map((o) => o.id) };
  },

  loadHome: async (more = false) => {
    const r = await fetchLTopics({ cursor: more ? get().homeCursor ?? undefined : undefined });
    set((s) => ({
      topics: { ...s.topics, ...byId(r.topics) },
      homeIds: uniq([...(more ? s.homeIds : []), ...r.topics.map((t) => t.id)]),
      homeCursor: r.nextCursor,
      homeLoaded: true,
    }));
  },

  loadMine: async (more = false) => {
    // My Opinions is per-account. Opinions.tsx calls this on mount, so
    // without this guard a signed-out visitor 401s before seeing a thing.
    if (!getAuthToken()) {
      set({ mineIds: [], mineCursor: null, mineLoaded: true });
      return;
    }
    const r = await fetchMyOpinions(more ? get().mineCursor ?? undefined : undefined);
    const viewer = viewerFrom(r);
    set((s) => ({
      ...(viewer ? { viewer, viewerStatus: 'ready' as const } : {}),
      opinions: mergeOpinions(s.opinions, r.opinions),
      mineIds: uniq([...(more ? s.mineIds : []), ...r.opinions.map((o) => o.id)]),
      mineCursor: r.nextCursor,
      mineLoaded: true,
    }));
  },

  loadThread: async (slug, focus) => {
    const r = await fetchLTopic(slug, { focus });
    const list = r.focus ? [...r.opinions, r.focus] : r.opinions;
    set((s) => {
      const opinions = mergeOpinions(s.opinions, list);
      return {
        topics: { ...s.topics, [r.topic.id]: r.topic },
        opinions,
        threads: { ...s.threads, [r.topic.id]: { ids: rank(uniq(list.map((o) => o.id)), opinions), cursor: r.nextCursor } },
      };
    });
    return r.topic;
  },

  loadMoreThread: async (topicId) => {
    const thread = get().threads[topicId];
    if (!thread?.cursor) return;
    const r = await fetchLTopic(topicId, { cursor: thread.cursor });
    set((s) => {
      const opinions = mergeOpinions(s.opinions, r.opinions);
      return {
        opinions,
        threads: {
          ...s.threads,
          [topicId]: { ids: rank(uniq([...thread.ids, ...r.opinions.map((o) => o.id)]), opinions), cursor: r.nextCursor },
        },
      };
    });
  },

  createTopic: async (slug, description, logo) => {
    if (!gateWrite('create an L.Topic')) throw new Error('sign in required');
    const topic = await createLTopic({ slug, description, logo });
    set((s) => ({
      topics: { ...s.topics, [topic.id]: topic },
      homeIds: [topic.id, ...s.homeIds],
      toast: 'Topic created',
    }));
    return topic;
  },

  postOpinion: async (topicId, text, avatarSeed) => {
    if (!gateWrite('write an opinion')) throw new Error('sign in required');
    const posted = await postOpinion(topicId, text, avatarSeed);
    let opinion = posted;
    set((s) => {
      const topic = s.topics[topicId];
      const thread = s.threads[topicId];
      if (topic) {
        opinion = {
          ...posted,
          topic: { id: topic.id, slug: topic.slug, name: topic.name, description: topic.description },
        };
      }
      return {
        opinions: { ...s.opinions, [opinion.id]: opinion },
        topics: topic ? { ...s.topics, [topicId]: { ...topic, opinionCount: topic.opinionCount + 1 } } : s.topics,
        threads: thread ? { ...s.threads, [topicId]: { ...thread, ids: [opinion.id, ...thread.ids] } } : s.threads,
        mineIds: s.mineLoaded ? [opinion.id, ...s.mineIds] : s.mineIds,
        composeTopicId: null,
        toast: 'Opinion posted',
      };
    });
    return opinion;
  },

  vote: (id, dir) => {
    if (!gateWrite('vote on opinions')) return;
    const before = get().opinions[id];
    if (!before) return;
    const next = before.myVote === dir ? null : dir;
    // Optimistic: move the viewer's one vote, then reconcile with the server.
    const optimistic: ApiOpinion = {
      ...before,
      myVote: next,
      upvotes: before.upvotes - (before.myVote === 'up' ? 1 : 0) + (next === 'up' ? 1 : 0),
      downvotes: before.downvotes - (before.myVote === 'down' ? 1 : 0) + (next === 'down' ? 1 : 0),
    };
    set((s) => ({ opinions: { ...s.opinions, [id]: optimistic } }));
    voteOpinion(id, next).then(
      (fresh) => {
        // Only the card whose id came back changes; then its thread re-ranks on the server's counts.
        set((s) => {
          const opinions = mergeOpinions(s.opinions, [fresh]);
          const thread = s.threads[fresh.topicId];
          return {
            opinions,
            threads: thread ? { ...s.threads, [fresh.topicId]: { ...thread, ids: rank(thread.ids, opinions) } } : s.threads,
            flashId: fresh.id,
          };
        });
        setTimeout(() => set((s) => (s.flashId === fresh.id ? { flashId: null } : {})), 1500);
      },
      (e) => set((s) => ({ opinions: { ...s.opinions, [id]: before }, toast: apiErrorMessage(e) })),
    );
  },

  toggleSaveOpinion: (id) => {
    if (!gateWrite('save opinions')) return;
    const before = get().opinions[id];
    if (!before) return;
    set((s) => ({ opinions: { ...s.opinions, [id]: { ...before, isSaved: !before.isSaved } } }));
    saveOpinion(id, !before.isSaved).catch((e) =>
      set((s) => ({ opinions: { ...s.opinions, [id]: before }, toast: apiErrorMessage(e) })),
    );
  },

  toggleSaveTopic: (id) => {
    if (!gateWrite('save L.Topics')) return;
    const before = get().topics[id];
    if (!before) return;
    set((s) => ({ topics: { ...s.topics, [id]: { ...before, isSaved: !before.isSaved } } }));
    saveLTopic(id, !before.isSaved).catch((e) =>
      set((s) => ({ topics: { ...s.topics, [id]: before }, toast: apiErrorMessage(e) })),
    );
  },

  removeOpinion: async (id) => {
    if (!gateWrite('delete an opinion')) return;
    const opinion = get().opinions[id];
    if (!opinion) return;
    try {
      await deleteOpinion(id);
    } catch (e) {
      set({ toast: apiErrorMessage(e) });
      return;
    }
    set((s) => {
      const topic = s.topics[opinion.topicId];
      const thread = s.threads[opinion.topicId];
      // Out of the map too: Saved (and anything else holding the id) filters on it.
      const opinions = { ...s.opinions };
      delete opinions[id];
      return {
        opinions,
        topics: topic
          ? { ...s.topics, [topic.id]: { ...topic, opinionCount: Math.max(0, topic.opinionCount - 1) } }
          : s.topics,
        threads: thread
          ? { ...s.threads, [opinion.topicId]: { ...thread, ids: thread.ids.filter((x) => x !== id) } }
          : s.threads,
        mineIds: s.mineIds.filter((x) => x !== id),
        toast: 'Opinion deleted',
      };
    });
  },

  removeTopic: async (id) => {
    if (!gateWrite('delete an L.Topic')) return false;
    try {
      await deleteLTopic(id);
    } catch (e) {
      set({ toast: apiErrorMessage(e) });
      return false;
    }
    set((s) => {
      // Every screen reads topics and opinions from these maps (the profile tab
      // and Saved keep only ids), so dropping the entries clears them all.
      const topics = { ...s.topics };
      delete topics[id];
      const threads = { ...s.threads };
      delete threads[id];
      const opinions = { ...s.opinions };
      for (const o of Object.values(s.opinions)) if (o.topicId === id) delete opinions[o.id];
      return {
        topics,
        threads,
        opinions,
        homeIds: s.homeIds.filter((x) => x !== id),
        mineIds: s.mineIds.filter((x) => opinions[x]),
        composeTopicId: s.composeTopicId === id ? null : s.composeTopicId,
        toast: 'Topic deleted',
      };
    });
    return true;
  },

  report: (id) => {
    if (!gateWrite('report an opinion')) return;
    reportOpinion(id, 'inappropriate').then(
      () => set({ toast: 'Reported. Thanks for letting us know.' }),
      (e) => set({ toast: apiErrorMessage(e) }),
    );
  },

  share: (path) => {
    const url = `${window.location.origin}${path}`;
    const done = (toast: string) => set({ toast });
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => done('Link copied'),
        () => done("Couldn't copy link"),
      );
    } else {
      done("Couldn't copy link");
    }
  },

  // Prompt before the sheet opens rather than after a draft is typed — the
  // sheet's identity line needs /opinions/me, which a stranger can't read.
  openCompose: (topicId) => {
    if (!gateWrite('write an opinion')) return;
    set({ composeTopicId: topicId });
  },
  closeCompose: () => set({ composeTopicId: null }),
  showToast: (toast) => set({ toast }),
  clearToast: () => set({ toast: null }),
}));

// ── View counting ────────────────────────────────────────────────────────────
// Cards report themselves once per page session when they scroll into view;
// the batch goes out every 1.5s. The server only counts one view per viewer
// per hour, so this is purely about not sending the same id twice.
const seen = new Set<string>();
const pending = { topicIds: new Set<string>(), opinionIds: new Set<string>() };
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** A new account starts its own count: nothing it sees has been reported yet. */
function resetViewQueue() {
  seen.clear();
  pending.topicIds.clear();
  pending.opinionIds.clear();
}

export function queueView(kind: 'topic' | 'opinion', id: string) {
  // POST /opinions/views is signed-in only on purpose: its dedupe key is
  // (kind, target_id, user_id) and a NULL user never hits the cooldown.
  // Skip the call rather than 401 on every scroll.
  if (!getAuthToken()) return;
  const key = `${kind}:${id}`;
  if (seen.has(key)) return;
  seen.add(key);
  (kind === 'topic' ? pending.topicIds : pending.opinionIds).add(id);
  flushTimer ??= setTimeout(flushViews, 1500);
}

function flushViews() {
  flushTimer = null;
  const body = { topicIds: [...pending.topicIds], opinionIds: [...pending.opinionIds] };
  pending.topicIds.clear();
  pending.opinionIds.clear();
  if (!body.topicIds.length && !body.opinionIds.length) return;
  recordOpinionViews(body).then(
    (r) =>
      useOpinions.setState((s) => {
        const topics = { ...s.topics };
        for (const [id, views] of Object.entries(r.topics)) if (topics[id]) topics[id] = { ...topics[id], views };
        const opinions = { ...s.opinions };
        for (const [id, views] of Object.entries(r.opinions))
          if (opinions[id]) opinions[id] = { ...opinions[id], views };
        return { topics, opinions };
      }),
    () => {}, // a lost view count isn't worth an error toast
  );
}

// ── Display helpers (ported from the Opinions prototype) ─────────────────────
const PALETTE = ['#1D9BF0', '#F91880', '#00BA7C', '#FFD400', '#7856FF', '#FF7A00', '#F4212E'] as const;

/** Deterministic solid / gradient fill for the anonymous "bt" avatar. */
export function avatarBackground(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h >>>= 0;
  const at = (shift: number) => PALETTE[(h >>> shift) % PALETTE.length];
  const a = at(0);
  let b = at(3);
  if (b === a) b = PALETTE[(PALETTE.indexOf(a) + 1) % PALETTE.length];
  let c = at(6);
  if (c === a || c === b) c = PALETTE[(PALETTE.indexOf(b) + 2) % PALETTE.length];
  const mode = h % 3;
  if (mode === 0) return a;
  if (mode === 1) return `linear-gradient(45deg, ${a}, ${b})`;
  return `linear-gradient(45deg, ${a}, ${b}, ${c})`;
}

export const formatCount = (n: number) => n.toLocaleString('en-US');

export const topicLetter = (name: string) => (name.replace(/^L\./, '')[0] ?? 'L').toUpperCase();

export function formatAgo(ts: number, now = Date.now()): string {
  const min = Math.floor(Math.max(0, now - ts) / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return min === 1 ? '1 minute ago' : `${min} minutes ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr === 1 ? '1 hour ago' : `${hr} hours ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return day === 1 ? '1 day ago' : `${day} days ago`;
  const week = Math.floor(day / 7);
  if (week < 5) return week === 1 ? '1 week ago' : `${week} weeks ago`;
  const month = Math.floor(day / 30);
  return month <= 1 ? '1 month ago' : `${month} months ago`;
}

export const topicCreatedLabel = (ts: number) => `Created ${formatAgo(ts)}`;

export const topicPath = (slug: string) => `/opinions/${encodeURIComponent(slug)}`;
export const opinionPath = (slug: string, id: string) => `${topicPath(slug)}/${encodeURIComponent(id)}`;
