import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { loadBlob } from "@/lib/drops/media-db";
import {
  EVENTS,
  PEOPLE,
  eventAsPerson,
  eventEnds,
  repliesFor,
  type EventDrop,
  type MineMeta,
  type Person,
  type Reply,
  type Segment,
} from "@/lib/drops/model";

const STORAGE_KEY = "lokips-drops-v2";

type Saved = {
  viewed: string[];
  liked: string[];
  replies: Record<string, Reply[]>;
  mine: MineMeta[];
  seedHidden?: boolean;
  events?: EventDrop[];
  eventHidden?: string[];
  accountPrivate?: boolean;
};

type ViewerSession = {
  queue: string[];
  index: number;
};

type DropContextValue = {
  me: Person;
  tray: Person[];
  viewed: Record<string, true>;
  notice: string | null;
  uploadOpen: boolean;
  viewer: ViewerSession | null;
  current: Person | null;
  canGoBack: boolean;
  openUpload: () => void;
  closeUpload: () => void;
  openPerson: (id: string) => void;
  closeViewer: () => void;
  nextUser: () => void;
  prevUser: () => void;
  toggleLike: (segmentId: string) => void;
  isLiked: (segmentId: string) => boolean;
  likeCount: (segmentId: string) => number;
  replies: (segmentId: string) => Reply[];
  addReply: (segmentId: string, text: string) => void;
  addSegments: (segments: Segment[]) => void;
  deleteSegment: (segmentId: string) => void;
  clearNotice: () => void;
  events: EventDrop[];
  eventCreateOpen: boolean;
  eventPickOpen: boolean;
  eventTarget: string | null;
  openCreateEvent: () => void;
  closeCreateEvent: () => void;
  openEventPick: () => void;
  closeEventPick: () => void;
  pickEvent: (id: string) => void;
  createEvent: (event: EventDrop) => void;
  deleteEvent: (id: string) => void;
  deleteEventSegment: (eventId: string, segmentId: string) => void;
  openEvent: (id: string) => void;
  addEventDrop: (eventId: string, segments: Segment[]) => void;
  uploading: { preview: string; label: string } | null;
  startUpload: (preview: string, label: string) => void;
  stopUpload: () => void;
  accountPrivate: boolean;
  setAccountPrivate: (value: boolean) => void;
  profileId: string | null;
  openProfile: (id: string) => void;
  closeProfile: () => void;
};

const DropContext = createContext<DropContextValue | null>(null);

function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Saved;
    if (!parsed || !Array.isArray(parsed.viewed) || !Array.isArray(parsed.mine)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function trayFrom(viewed: Record<string, true>) {
  const fresh = PEOPLE.filter((person) => !viewed[person.id]);
  const seen = PEOPLE.filter((person) => viewed[person.id]);
  return [...fresh, ...seen];
}

export function DropsProvider({ children }: { children: ReactNode }) {
  const [viewed, setViewed] = useState<Record<string, true>>({});
  const [liked, setLiked] = useState<Record<string, true>>({});
  const [userReplies, setUserReplies] = useState<Record<string, Reply[]>>({});
  const [mine, setMine] = useState<Segment[]>([]);
  const [seedHidden, setSeedHidden] = useState(false);
  const [events, setEvents] = useState<EventDrop[]>([]);
  const [eventCreateOpen, setEventCreateOpen] = useState(false);
  const [eventPickOpen, setEventPickOpen] = useState(false);
  const [eventTarget, setEventTarget] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerSession | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [uploading, setUploading] = useState<{ preview: string; label: string } | null>(null);
  const [accountPrivate, setAccountPrivateState] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const saved = readSaved();
      if (cancel) return;
      if (saved) {
        const loadedViewed = Object.fromEntries(saved.viewed.map((id) => [id, true as const]));
        const loadedLiked = Object.fromEntries(saved.liked.map((id) => [id, true as const]));
        setViewed((current) => ({ ...loadedViewed, ...current }));
        setLiked((current) => ({ ...loadedLiked, ...current }));
        setUserReplies((current) => {
          const next: Record<string, Reply[]> = { ...saved.replies };
          for (const [key, list] of Object.entries(current)) {
            next[key] = [...(next[key] ?? []), ...list];
          }
          return next;
        });
        const urls = new Map<string, string>();
        const restored: Segment[] = [];
        for (const meta of saved.mine) {
          if (!meta.blobKey) continue;
          let src = urls.get(meta.blobKey);
          if (!src) {
            const blob = await loadBlob(meta.blobKey);
            if (!blob) continue;
            src = URL.createObjectURL(blob);
            urls.set(meta.blobKey, src);
          }
          restored.push({ ...meta, src });
        }
        if (cancel) return;
        if (saved.seedHidden) setSeedHidden(true);
        if (saved.accountPrivate) setAccountPrivateState(true);
        if (saved.events?.length) {
          const hidden = new Set(saved.eventHidden ?? []);
          const revived: EventDrop[] = [];
          for (const event of saved.events) {
            let cover = event.cover;
            if (event.coverBlobKey) {
              let src = urls.get(event.coverBlobKey);
              if (!src) {
                const blob = await loadBlob(event.coverBlobKey);
                if (blob) {
                  src = URL.createObjectURL(blob);
                  urls.set(event.coverBlobKey, src);
                }
              }
              if (src) cover = src;
            }
            const segments: Segment[] = [];
            for (const segment of event.segments ?? []) {
              let src = segment.src;
              if (segment.blobKey) {
                let revivedSrc = urls.get(segment.blobKey);
                if (!revivedSrc) {
                  const blob = await loadBlob(segment.blobKey);
                  if (blob) {
                    revivedSrc = URL.createObjectURL(blob);
                    urls.set(segment.blobKey, revivedSrc);
                  }
                }
                if (revivedSrc) src = revivedSrc;
                else if (src.startsWith("blob:")) continue;
              }
              const seededAuthor = EVENTS.flatMap((item) => item.segments).find((item) => item.id === segment.id)?.authorId;
              segments.push({
                ...segment,
                src,
                ...(segment.authorId || !seededAuthor ? {} : { authorId: seededAuthor }),
              });
            }
            revived.push({ ...event, cover, segments });
          }
          if (cancel) return;
          const revivedById = new Map(revived.map((event) => [event.id, event]));
          const seeded = EVENTS.filter((event) => !hidden.has(event.id)).map((event) => revivedById.get(event.id) ?? event);
          const created = revived.filter((event) => !EVENTS.some((seed) => seed.id === event.id));
          setEvents([...created, ...seeded]);
        }
        setMine((current) => (current.length > 0 ? current : restored));
      }
      setHydrated(true);
    })();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const payload: Saved = {
      viewed: Object.keys(viewed),
      liked: Object.keys(liked),
      replies: userReplies,
      mine: mine
        .filter((segment): segment is Segment & { blobKey: string; postedAt: number } =>
          Boolean(segment.blobKey && segment.postedAt),
        )
        .map((segment) => ({
          id: segment.id,
          kind: segment.kind,
          blobKey: segment.blobKey,
          start: segment.start,
          end: segment.end,
          postedAt: segment.postedAt,
          ...(segment.audience ? { audience: segment.audience } : {}),
          ...(segment.stickers?.length ? { stickers: segment.stickers } : {}),
          ...(segment.by ? { by: segment.by } : {}),
          ...(segment.eventId ? { eventId: segment.eventId } : {}),
        })),
      seedHidden,
      accountPrivate,
      events: events.filter((event) => {
        const seed = EVENTS.find((item) => item.id === event.id);
        if (!seed) return true;
        if (event.segments.length !== seed.segments.length) return true;
        return event.segments.some((segment, index) => segment.id !== seed.segments[index]?.id);
      }),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }, [hydrated, viewed, liked, userReplies, mine, seedHidden, events, accountPrivate]);

  const me = useMemo<Person>(
    () => ({
      id: "me",
      name: "You",
      avatar: "",
      line: "",
      agoMs: 0,
      segments: mine,
    }),
    [mine, seedHidden],
  );

  const tray = useMemo(() => trayFrom(viewed), [viewed]);

  const markViewed = useCallback((id: string) => {
    setViewed((current) => (current[id] ? current : { ...current, [id]: true }));
  }, []);

  const openUpload = useCallback(() => {
    setViewer(null);
    setUploadOpen(true);
  }, []);
  const closeUpload = useCallback(() => {
    setUploadOpen(false);
    setEventTarget(null);
  }, []);
  const clearNotice = useCallback(() => setNotice(null), []);
  const openCreateEvent = useCallback(() => {
    setViewer(null);
    setEventCreateOpen(true);
  }, []);
  const closeCreateEvent = useCallback(() => setEventCreateOpen(false), []);
  const openEventPick = useCallback(() => {
    setViewer(null);
    setEventPickOpen(true);
  }, []);
  const closeEventPick = useCallback(() => setEventPickOpen(false), []);
  const pickEvent = useCallback((id: string) => {
    setViewer(null);
    setEventTarget(id);
    setEventPickOpen(false);
    setUploadOpen(true);
  }, []);
  const createEvent = useCallback((event: EventDrop) => {
    setEvents((current) => [event, ...current]);
    setNotice(`${event.name} is live.`);
  }, []);
  const deleteEvent = useCallback((id: string) => {
    setEvents((current) => current.filter((event) => event.id !== id));
    setMine((current) => current.filter((segment) => segment.eventId !== id));
    setViewer(null);
    setNotice("Event removed.");
  }, []);
  const openEvent = useCallback((id: string) => {
    setViewer({ queue: [`event:${id}`], index: 0 });
  }, []);
  const addEventDrop = useCallback((eventId: string, segments: Segment[]) => {
    const tagged = segments.map((segment) => ({ ...segment, by: "me" as const, eventId }));
    setEvents((current) =>
      current.map((event) => (event.id === eventId ? { ...event, segments: [...event.segments, ...tagged] } : event)),
    );
    setMine((current) => [...current, ...tagged]);
    setViewed((current) => {
      const key = `event:${eventId}`;
      if (!current.me && !current[key]) return current;
      const next = { ...current };
      delete next.me;
      delete next[key];
      return next;
    });
    setNotice("Dropped in the event.");
    setUploadOpen(false);
    setEventTarget(null);
  }, []);
  const deleteEventSegment = useCallback((eventId: string, segmentId: string) => {
    setEvents((current) =>
      current.map((event) =>
        event.id === eventId ? { ...event, segments: event.segments.filter((segment) => segment.id !== segmentId) } : event,
      ),
    );
    setMine((current) => current.filter((segment) => segment.id !== segmentId));
    setNotice("Drop removed.");
  }, []);
  const setAccountPrivate = useCallback((value: boolean) => setAccountPrivateState(value), []);
  const openProfile = useCallback((id: string) => {
    setViewer(null);
    setProfileId(id);
  }, []);
  const closeProfile = useCallback(() => setProfileId(null), []);
  const startUpload = useCallback((preview: string, label: string) => {
    setUploading({ preview, label });
  }, []);
  const stopUpload = useCallback(() => setUploading(null), []);

  const openPerson = useCallback(
    (id: string) => {
      if (id === "me") {
        setViewer({ queue: ["me"], index: 0 });
        return;
      }
      const order = trayFrom(viewed).map((person) => person.id);
      const start = order.indexOf(id);
      if (start < 0) return;
      setViewer({ queue: order.slice(start), index: 0 });
      markViewed(id);
    },
    [markViewed, viewed],
  );

  const closeViewer = useCallback(() => setViewer(null), []);

  const nextUser = useCallback(() => {
    setViewer((current) => {
      if (!current) return null;
      const next = current.index + 1;
      if (next >= current.queue.length) return null;
      return { queue: current.queue, index: next };
    });
  }, []);

  const prevUser = useCallback(() => {
    setViewer((current) => {
      if (!current || current.index <= 0) return current;
      return { queue: current.queue, index: current.index - 1 };
    });
  }, []);

  useEffect(() => {
    if (!viewer) return;
    const id = viewer.queue[viewer.index];
    if (id) markViewed(id);
  }, [viewer, markViewed]);

  const toggleLike = useCallback((segmentId: string) => {
    setLiked((current) => {
      const next = { ...current };
      if (next[segmentId]) delete next[segmentId];
      else next[segmentId] = true;
      return next;
    });
  }, []);

  const isLiked = useCallback((segmentId: string) => Boolean(liked[segmentId]), [liked]);

  const likeCount = useCallback(
    (segmentId: string) => (liked[segmentId] ? 1 : 0),
    [liked],
  );

  const replies = useCallback(
    (segmentId: string) => repliesFor(segmentId, userReplies[segmentId]),
    [userReplies],
  );

  const addReply = useCallback((segmentId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const owned = events.some((event) => event.segments.some((segment) => segment.id === segmentId && segment.by === "me"));
    if (owned && accountPrivate) return;
    const reply: Reply = {
      id: crypto.randomUUID(),
      author: "You",
      text: trimmed.slice(0, 240),
      at: Date.now(),
    };
    setUserReplies((current) => ({
      ...current,
      [segmentId]: [...(current[segmentId] ?? []), reply],
    }));
  }, [accountPrivate, events]);

  const addSegments = useCallback((segments: Segment[]) => {
    setMine((current) => [...current, ...segments]);
    setViewed((current) => {
      if (!current.me) return current;
      const next = { ...current };
      delete next.me;
      return next;
    });
    setNotice(segments.length > 1 ? `Posted ${segments.length} drops.` : "Your drop is up.");
    setUploadOpen(false);
  }, []);

  const deleteSegment = useCallback((segmentId: string) => {
    setSeedHidden(true);
    setMine((current) => current.filter((segment) => segment.id !== segmentId));
    setEvents((current) =>
      current.map((event) => ({ ...event, segments: event.segments.filter((segment) => segment.id !== segmentId) })),
    );
  }, []);

  const liveEvents = events.filter((event) => eventEnds(event) > Date.now());

  const current = viewer
    ? viewer.queue[viewer.index] === "me"
      ? me
      : viewer.queue[viewer.index]?.startsWith("event:")
        ? (() => {
            const event = liveEvents.find((item) => `event:${item.id}` === viewer.queue[viewer.index]);
            return event ? eventAsPerson(event) : null;
          })()
        : (PEOPLE.find((person) => person.id === viewer.queue[viewer.index]) ?? null)
    : null;

  const value = useMemo<DropContextValue>(
    () => ({
      me,
      tray,
      viewed,
      notice,
      uploadOpen,
      viewer,
      current,
      canGoBack: Boolean(viewer && viewer.index > 0),
      openUpload,
      closeUpload,
      openPerson,
      closeViewer,
      nextUser,
      prevUser,
      toggleLike,
      isLiked,
      likeCount,
      replies,
      addReply,
      addSegments,
      deleteSegment,
      clearNotice,
      events: liveEvents,
      eventCreateOpen,
      eventPickOpen,
      eventTarget,
      openCreateEvent,
      closeCreateEvent,
      openEventPick,
      closeEventPick,
      pickEvent,
      createEvent,
      deleteEvent,
      deleteEventSegment,
      openEvent,
      addEventDrop,
      uploading,
      startUpload,
      stopUpload,
      accountPrivate,
      setAccountPrivate,
      profileId,
      openProfile,
      closeProfile,
    }),
    [
      me,
      tray,
      viewed,
      notice,
      uploadOpen,
      viewer,
      current,
      openUpload,
      closeUpload,
      openPerson,
      closeViewer,
      nextUser,
      prevUser,
      toggleLike,
      isLiked,
      likeCount,
      replies,
      addReply,
      addSegments,
      deleteSegment,
      clearNotice,
      liveEvents,
      eventCreateOpen,
      eventPickOpen,
      eventTarget,
      openCreateEvent,
      closeCreateEvent,
      openEventPick,
      closeEventPick,
      pickEvent,
      createEvent,
      deleteEvent,
      deleteEventSegment,
      openEvent,
      addEventDrop,
      uploading,
      startUpload,
      stopUpload,
      accountPrivate,
      setAccountPrivate,
      profileId,
      openProfile,
      closeProfile,
    ],
  );

  return <DropContext.Provider value={value}>{children}</DropContext.Provider>;
}

export function useDrops() {
  const value = useContext(DropContext);
  if (!value) throw new Error("Drops are only available inside the Lokips shell.");
  return value;
}
