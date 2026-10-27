import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowUp, BarChart3, Ellipsis, Eye, Heart, Play, Plus, Volume2, VolumeX, X } from "lucide-react";
import { Avatar } from "@/components/lokips/avatar";
import { StickerStage } from "@/components/lokips/sticker-stage";
import { useDrops } from "@/lib/drops/store";
import { dropAuthor, formatAgo, MINE_SEEN, eventAsPerson, segmentTime, type EventDrop, type Person, type Segment } from "@/lib/drops/model";
import { cn } from "@/lib/cn";

const SLIDE_MS = 240;
const EXIT_MS = 380;

type Gesture = {
  pid: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  t: number;
  localX: number;
  width: number;
  lock: "x" | "y" | null;
};

type ViewSnap = {
  seg: number;
  count: number;
  canGoBack: boolean;
  hasNext: boolean;
  prevTail: number;
  mine: boolean;
  nextUser: () => void;
  prevUser: () => void;
  close: () => void;
  addReply: (segmentId: string, text: string) => void;
  segmentId: string;
};

function lookupPerson(id: string | undefined, tray: Person[], me: Person, events: EventDrop[]) {
  if (!id) return null;
  if (id === "me") return me.segments.length > 0 ? me : null;
  if (id.startsWith("event:")) {
    const event = events.find((item) => `event:${item.id}` === id);
    return event ? eventAsPerson(event) : null;
  }
  return tray.find((person) => person.id === id) ?? null;
}

export function DropViewer() {
  const drops = useDrops();
  const person = drops.current;
  const [seg, setSeg] = useState(0);
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [settling, setSettling] = useState(false);
  const [muted, setMuted] = useState(true);
  const [draft, setDraft] = useState("");
  const [replying, setReplying] = useState(false);
  const [keyboard, setKeyboard] = useState(0);
  const [hop, setHop] = useState<"next" | "prev" | null>(null);
  const [activity, setActivity] = useState(false);
  const [activityTab, setActivityTab] = useState<"views" | "likes" | "poll">("views");
  const [menu, setMenu] = useState(false);
  const [menuNote, setMenuNote] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [lift, setLift] = useState(0);
  const [moving, setMoving] = useState(false);
  const [present, setPresent] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [flash, setFlash] = useState<{ id: number; phase: "replying" | "sent" } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef<HTMLInputElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const ending = useRef(false);
  const animating = useRef(false);
  const motionTimer = useRef<number | null>(null);
  const alive = useRef(true);
  const flashId = useRef(0);
  const flashTimers = useRef<number[]>([]);
  const savedSeg = useRef<Record<string, number>>({});
  const activityRef = useRef(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const view = useRef<ViewSnap>({
    seg: 0,
    count: 0,
    canGoBack: false,
    hasNext: false,
    prevTail: 0,
    mine: false,
    nextUser: drops.nextUser,
    prevUser: drops.prevUser,
    close: drops.closeViewer,
    addReply: drops.addReply,
    segmentId: "",
  });

  const queue = drops.viewer?.queue ?? [];
  const index = drops.viewer?.index ?? 0;
  const segment = person?.segments[Math.min(seg, Math.max(0, (person?.segments.length ?? 1) - 1))];

  if (person) savedSeg.current[person.id] = seg;
  const prevId = queue[index - 1];
  const previous = lookupPerson(prevId, drops.tray, drops.me, drops.events);
  const prevTail =
    prevId != null && savedSeg.current[prevId] != null
      ? savedSeg.current[prevId]
      : Math.max(0, (previous?.segments.length ?? 1) - 1);

  activityRef.current = activity;
  view.current = {
    seg,
    count: person?.segments.length ?? 0,
    canGoBack: drops.canGoBack,
    hasNext: Boolean(drops.viewer && drops.viewer.index < drops.viewer.queue.length - 1),
    prevTail,
    mine: person?.id === "me",
    nextUser: drops.nextUser,
    prevUser: drops.prevUser,
    close: drops.closeViewer,
    addReply: drops.addReply,
    segmentId: segment?.id ?? "",
  };

  const soon = (fn: () => void, ms: number) => {
    if (motionTimer.current != null) window.clearTimeout(motionTimer.current);
    motionTimer.current = window.setTimeout(() => {
      motionTimer.current = null;
      if (alive.current) fn();
    }, ms);
  };

  const api = useRef({
    dismiss() {
      if (animating.current) return;
      animating.current = true;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        view.current.close();
        return;
      }
      setOffset(0);
      setLeaving(true);
      requestAnimationFrame(() => {
        setPresent(false);
        soon(() => {
          animating.current = false;
          view.current.close();
        }, EXIT_MS);
      });
    },
    finishSlide(dir: "next" | "prev") {
      flushSync(() => {
        setSettling(false);
        setMoving(false);
        setOffset(0);
        setProgress(0);
        setHop(null);
        if (dir === "next") {
          setSeg(0);
          view.current.nextUser();
        } else {
          setSeg(view.current.prevTail);
          view.current.prevUser();
        }
      });
      ending.current = false;
      animating.current = false;
    },
    slide(dir: "next" | "prev") {
      if (view.current.mine) {
        if (dir === "next") this.dismiss();
        return;
      }
      if (animating.current) return;
      if (dir === "next" && !view.current.hasNext) {
        this.dismiss();
        return;
      }
      if (dir === "prev" && !view.current.canGoBack) return;
      animating.current = true;
      const width = frameRef.current?.clientWidth ?? 390;
      setSettling(true);
      setMoving(true);
      setOffset(dir === "next" ? -width : width);
      soon(() => this.finishSlide(dir), SLIDE_MS);
    },
    nextStep() {
      const current = view.current;
      if (current.seg < current.count - 1) {
        setOffset(0);
        setHop("next");
        setSeg((value) => value + 1);
        return;
      }
      if (current.mine || !current.hasNext) {
        this.dismiss();
        return;
      }
      this.slide("next");
    },
    prevStep() {
      if (view.current.seg > 0) {
        setOffset(0);
        setHop("prev");
        setSeg((value) => value - 1);
        return;
      }
      if (view.current.mine || !view.current.canGoBack) return;
      this.slide("prev");
    },
  });

  useEffect(() => {
    alive.current = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setPresent(true);
      return () => {
        alive.current = false;
      };
    }
    const frame = requestAnimationFrame(() => {
      setMoving(true);
      setPresent(true);
    });
    const done = window.setTimeout(() => {
      if (!animating.current) setMoving(false);
    }, 300);
    return () => {
      alive.current = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(done);
      if (motionTimer.current != null) window.clearTimeout(motionTimer.current);
    };
  }, []);

  useEffect(() => {
    setSeg(0);
    setProgress(0);
    setDraft("");
    setReplying(false);
    setActivity(false);
    setMenu(false);
    setMenuNote(null);
    ending.current = false;
  }, [person?.id]);

  useEffect(() => {
    setProgress(0);
    setDraft("");
    setReplying(false);
    replyRef.current?.blur();
    ending.current = false;
  }, [seg]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea")) return;
      if (event.key === "Escape") api.current.dismiss();
      if (event.key === "ArrowRight") api.current.nextStep();
      if (event.key === "ArrowLeft") api.current.prevStep();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const current = gesture.current;
      if (!current || event.pointerId !== current.pid || animating.current) return;
      current.lastX = event.clientX;
      current.lastY = event.clientY;
      const dx = event.clientX - current.x;
      const dy = event.clientY - current.y;
      if (!current.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        current.lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
      if (current.lock === "x") {
        if (view.current.mine || activityRef.current) return;
        let x = dx;
        if (x > 0 && !view.current.canGoBack) x *= 0.25;
        if (x < 0 && !view.current.hasNext) x *= 0.25;
        setMoving(false);
        setOffset(x);
        return;
      }
      if (activityRef.current) return;
      if (dy > 0) {
        setMoving(false);
        setLift(dy);
      }
    };
    const up = (event: PointerEvent) => {
      const current = gesture.current;
      if (!current || event.pointerId !== current.pid) return;
      gesture.current = null;
      setHolding(false);
      if (animating.current) return;
      const cancelled = event.type === "pointercancel";
      const x = cancelled ? current.lastX : event.clientX || current.lastX;
      const y = cancelled ? current.lastY : event.clientY || current.lastY;
      const dx = x - current.x;
      const dy = y - current.y;
      const dt = performance.now() - current.t;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const horizontal = current.lock === "x" || (current.lock == null && absX > 24 && absX > absY);
      const vertical = current.lock === "y" || (current.lock == null && absY > 24 && absY > absX);
      if (activityRef.current) {
        if (vertical && dy > 64) setActivity(false);
        else if (absX < 12 && absY < 12 && dt < 280) setActivity(false);
        setLift(0);
        setOffset(0);
        return;
      }
      if (!horizontal && !vertical) {
        if (absX < 16 && absY < 16 && dt < 340) {
          if (current.localX > current.width * 0.7) api.current.nextStep();
          else if (current.localX < current.width * 0.3) api.current.prevStep();
        }
        return;
      }
      if (vertical) {
        if (dy < -72 && view.current.mine) {
          setActivity(true);
          setLift(0);
          return;
        }
        if (dy > 110) api.current.dismiss();
        else {
          setMoving(true);
          setLift(0);
          soon(() => setMoving(false), SLIDE_MS);
        }
        return;
      }
      const flickNext = dx < -24 && dt < 280;
      const flickPrev = dx > 24 && dt < 280;
      const canStepNext = view.current.seg < view.current.count - 1 || (!view.current.mine && view.current.hasNext);
      const canStepPrev = view.current.seg > 0 || (!view.current.mine && view.current.canGoBack);
      if ((dx < -current.width * 0.18 || flickNext) && canStepNext) api.current.nextStep();
      else if ((dx > current.width * 0.18 || flickPrev) && canStepPrev) api.current.prevStep();
      else {
        setMoving(true);
        setOffset(0);
        setLift(0);
        soon(() => setMoving(false), SLIDE_MS);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  useEffect(() => {
    if (!replying) {
      setKeyboard(0);
      return;
    }
    const read = () => {
      const viewport = window.visualViewport;
      if (!viewport) return 0;
      const overlap = Math.round(window.innerHeight - viewport.height);
      return overlap > 80 && overlap < window.innerHeight * 0.7 ? overlap : 0;
    };
    const fallback = Math.round(window.innerHeight * 0.41);
    const applied = read() || fallback;
    setKeyboard(applied);
    const refine = window.setTimeout(() => {
      const next = read();
      if (next && Math.abs(next - applied) > 36) setKeyboard(next);
    }, 320);
    const onResize = () => {
      const next = read();
      if (next) setKeyboard(next);
    };
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(refine);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [replying]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const block = (event: TouchEvent) => {
      if (!gesture.current) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea")) return;
      if (event.cancelable) event.preventDefault();
    };
    frame.addEventListener("touchmove", block, { passive: false });
    return () => frame.removeEventListener("touchmove", block);
  }, [person?.id]);

  useEffect(
    () => () => {
      for (const id of flashTimers.current) window.clearTimeout(id);
    },
    [],
  );

  if (!person) return null;
  const eventIdEarly = person.id.startsWith("event:") ? person.id.slice(6) : null;
  if (!segment || person.segments.length === 0) {
    if (!eventIdEarly) return null;
    const owned = Boolean(drops.events.find((event) => event.id === eventIdEarly && event.owner === "me"));
    return (
      <EmptyEvent
        name={person.name}
        cover={person.avatar}
        owned={owned}
        onClose={() => drops.closeViewer()}
        onDropIn={() => drops.pickEvent(eventIdEarly)}
        onDelete={() => drops.deleteEvent(eventIdEarly)}
      />
    );
  }
  const liked = drops.isLiked(segment.id);
  const paused = holding || settling || replying || activity || keyboard > 0;
  const canSend = draft.trim().length > 0;

  const exitReply = () => {
    setDraft("");
    setReplying(false);
    replyRef.current?.blur();
  };

  const finish = () => {
    if (ending.current || animating.current) return;
    ending.current = true;
    api.current.nextStep();
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || animating.current) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, input, textarea, a, [data-activity]")) return;
    setMenu(false);
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    gesture.current = {
      pid: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      t: performance.now(),
      localX: event.clientX - rect.left,
      width: rect.width,
      lock: null,
    };
    setHolding(true);
  };

  const sendReply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !segment) return;
    view.current.addReply(segment.id, text);
    setDraft("");
    setReplying(false);
    replyRef.current?.blur();
    const id = ++flashId.current;
    for (const timer of flashTimers.current) window.clearTimeout(timer);
    flashTimers.current = [];
    setFlash({ id, phase: "replying" });
    flashTimers.current.push(
      window.setTimeout(() => {
        setFlash((current) => (current?.id === id ? { id, phase: "sent" } : current));
      }, 160),
    );
    flashTimers.current.push(
      window.setTimeout(() => {
        setFlash((current) => (current?.id === id ? null : current));
      }, 1160),
    );
  };

  const seenCount = MINE_SEEN.length;
  const likedBy = MINE_SEEN.filter((personSeen) => personSeen.liked).length;
  const seenRows = [...MINE_SEEN].sort((a, b) => Number(b.liked) - Number(a.liked));
  const likeRows = MINE_SEEN.filter((personSeen) => personSeen.liked);
  const polls = (segment?.stickers ?? []).filter((sticker) => sticker.type === "poll");
  const openActivity = (fromLikes: boolean) => {
    setActivityTab(fromLikes ? "likes" : "views");
    setActivity(true);
  };
  const closeActivity = () => setActivity(false);

  const ease = leaving
    ? "transform 340ms cubic-bezier(0.16, 1, 0.3, 1)"
    : moving
      ? "transform 240ms cubic-bezier(0.22, 0.8, 0.24, 1)"
      : "none";
  const mine = person.id === "me";
  const eventId = person.id.startsWith("event:") ? person.id.slice(6) : null;
  const ownedEvent = eventId ? drops.events.find((event) => event.id === eventId && event.owner === "me") : null;
  const linkedEvent = mine && segment.eventId ? drops.events.find((event) => event.id === segment.eventId) : null;
  const track = mine && segment.id === "mine-a";
  const ownEventDrop = Boolean(eventId && (segment.by === "me" || segment.authorId === "me"));
  const repliesClosed = track && drops.accountPrivate;
  const showReply = !mine && !ownEventDrop;
  const replyTo = dropAuthor(segment)?.name ?? person.name;
  const showLikes = track && likedBy > 0;

  const shareDrop = async () => {
    const page = window.location.href;
    setMenu(false);
    const payload = { title: "Lokips", text: "A drop on Lokips", url: page };
    if (typeof navigator.share === "function") {
      try {
        await navigator.share(payload);
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(page);
      setMenuNote("Link copied");
    } catch {
      setMenuNote("Couldn't share");
    }
    window.setTimeout(() => setMenuNote(null), 1600);
  };

  const mineDrop = mine || segment.by === "me";

  const removeDrop = () => {
    const id = segment.id;
    const remaining = person.segments.length - 1;
    if (eventId && segment.by === "me") drops.deleteEventSegment(eventId, id);
    else drops.deleteSegment(id);
    setMenu(false);
    if (remaining <= 0) {
      api.current.dismiss();
      return;
    }
    setSeg((value) => Math.min(value, remaining - 1));
  };

  return (
    <div
      className="drop-viewer fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${person.name}'s drop`}
      data-drop={segment.id}
    >
      <div
        ref={frameRef}
        className="drop-sheet relative h-full w-full max-w-md overflow-hidden bg-stage"
        onPointerDown={onPointerDown}
        style={{
          transform: !present ? "translate3d(0, 100%, 0)" : `translate3d(0, ${lift - keyboard}px, 0)`,
          transition: moving || leaving ? ease : "transform 280ms cubic-bezier(0.32, 0.72, 0, 1)",
        }}
      >
        <div className="story-shift absolute inset-0" data-up={activity ? "true" : "false"}>
        <div
          className="absolute inset-y-0 left-0 flex h-full"
          style={{
            width: `${Math.max(queue.length, 1) * 100}%`,
            transform: `translate3d(calc(${queue.length ? (-index * 100) / queue.length : 0}% + ${offset}px), 0, 0)`,
            transition: ease,
          }}
        >
          {queue.map((id) => {
            const panePerson = lookupPerson(id, drops.tray, drops.me, drops.events);
            const live = id === person.id;
            return (
              <div key={id} className="h-full shrink-0" style={{ width: `${100 / Math.max(queue.length, 1)}%` }}>
                <DropPane
                  person={panePerson}
                  bars={live ? "live" : queue.indexOf(id) < index ? "full" : "empty"}
                  seg={live ? seg : (savedSeg.current[id] ?? 0)}
                  progress={live ? progress : 0}
                  paused={paused}
                  muted={muted}
                  motion={live ? hop : null}
                  onAuthor={live ? (id) => drops.openProfile(id) : undefined}
                  onProgress={live ? setProgress : undefined}
                  onEnd={live ? finish : undefined}
                />
              </div>
            );
          })}
        </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-end px-3 safe-pt">
          <div className="pointer-events-auto flex items-center gap-2 pt-6">
            {eventId ? (
              <button
                type="button"
                className="press h-9 rounded-full bg-paper px-3.5 text-sm font-semibold text-ink"
                onClick={() => drops.pickEvent(eventId)}
              >
                Drop in
              </button>
            ) : null}
            {segment.kind === "video" ? (
              <button
                type="button"
                className="icon-hit grid size-11 place-items-center rounded-full"
                onClick={() => setMuted((value) => !value)}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </button>
            ) : null}
            {mine || ownedEvent || segment.by === "me" ? (
              <div className="relative" data-drop-options>
                <button
                  type="button"
                  className="icon-hit grid size-11 place-items-center rounded-full"
                  aria-expanded={menu}
                  aria-haspopup="menu"
                  aria-label="Drop options"
                  onClick={() => setMenu((open) => !open)}
                >
                  <Ellipsis className="size-5" />
                </button>
                {menu ? (
                  <div className="drop-menu" role="menu" data-drop-menu>
                    {!ownEventDrop ? (
                      <button type="button" role="menuitem" onClick={shareDrop}>
                        Share
                      </button>
                    ) : null}
                    {mineDrop ? (
                      <button type="button" role="menuitem" onClick={removeDrop}>
                        Delete
                      </button>
                    ) : null}
                    {ownedEvent ? (
                      <button type="button" role="menuitem" onClick={() => drops.deleteEvent(ownedEvent.id)}>
                        Delete event
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <button
              type="button"
              className="icon-hit grid size-11 place-items-center rounded-full"
              onClick={() => (replying ? exitReply() : api.current.dismiss())}
              aria-label={replying ? "Exit reply" : "Close drop"}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {linkedEvent ? (
          <button
            type="button"
            className="pointer-events-auto absolute top-24 right-3 z-30 flex max-w-[12rem] flex-col items-end gap-1.5"
            onClick={() => drops.openEvent(linkedEvent.id)}
            aria-label={`Open all drops in ${linkedEvent.name}`}
          >
            <span className="rounded-full bg-pink px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white">Event drop</span>
            <span className="flex items-center gap-1.5 drop-shadow">
              <img src={linkedEvent.cover} alt="" className="size-7 rounded-full object-cover ring-2 ring-white" />
              <span className="truncate text-xs font-semibold text-white">{linkedEvent.name}</span>
            </span>
          </button>
        ) : null}

        {flash ? (
          <p key={flash.id} className="reply-flash" role="status">
            {flash.phase === "sent" ? "Reply sent" : "Replying"}
          </p>
        ) : null}

        {track && !activity ? (
          <div
            className={cn("pointer-events-none absolute inset-x-0 z-50 px-3", showReply ? "bottom-28" : "bottom-0 safe-pb")}
          >
            {repliesClosed ? <p className="mb-1 px-1 text-xs font-semibold text-white drop-shadow">Only followers can reply</p> : null}
            <OwnMarks
              tone="light"
              seen={seenCount}
              liked={showLikes}
              rise
              onSeen={() => openActivity(false)}
              onLikes={() => openActivity(true)}
            />
          </div>
        ) : null}
        {showReply ? (
          <form
            onSubmit={sendReply}
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-center gap-2 px-3 pt-3",
              keyboard > 0 ? "pb-2" : "safe-pb",
            )}
          >
            <button
              type="button"
              className="pointer-events-auto grid size-11 shrink-0 place-items-center text-stage-fg"
              aria-pressed={liked}
              aria-label={liked ? "Unlike drop" : "Like drop"}
              onClick={() => drops.toggleLike(segment.id)}
            >
              <Heart className={cn("size-6", liked && "fill-blue text-blue")} />
            </button>
            <input
              ref={replyRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onFocus={() => setReplying(true)}
              onBlur={() => setReplying(false)}
              maxLength={240}
              placeholder={`Reply to ${replyTo}`}
              aria-label={`Reply to ${replyTo}`}
              className="reply-input pointer-events-auto h-11 min-w-0 flex-1 rounded-full px-4 text-base outline-none"
            />
            <button
              type="submit"
              className={cn(
                "pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full text-paper",
                canSend ? "bg-blue" : "bg-silver",
              )}
              disabled={!canSend}
              aria-label="Send reply"
            >
              <ArrowUp className="size-5" strokeWidth={2.6} />
            </button>
          </form>
        ) : null}

        {track ? (
          <div
            ref={sheetRef}
            data-activity
            data-open={activity ? "true" : "false"}
            inert={activity ? undefined : true}
            className="activity-sheet absolute inset-x-0 bottom-0 z-40 flex flex-col rounded-t-xl bg-paper text-ink shadow-sheet"
          >
            <div
              className="touch-none px-5 pt-3"
              onPointerDown={(event) => {
                event.stopPropagation();
                const sheet = sheetRef.current;
                if (!sheet) return;
                const start = event.clientY;
                sheet.dataset.dragging = "true";
                const move = (next: PointerEvent) => {
                  const dy = Math.max(0, next.clientY - start);
                  sheet.style.transform = `translateY(${dy}px)`;
                };
                const up = (next: PointerEvent) => {
                  window.removeEventListener("pointermove", move);
                  window.removeEventListener("pointerup", up);
                  const dy = Math.max(0, next.clientY - start);
                  sheet.dataset.dragging = "false";
                  sheet.style.transform = "";
                  if (dy > 72) setActivity(false);
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", up);
              }}
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-line" />
              <div className="mt-4 flex items-center gap-2 pb-2">
                <button
                  type="button"
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold",
                    activityTab === "views" ? "bg-ink text-paper" : "bg-wash text-ink",
                  )}
                  aria-pressed={activityTab === "views"}
                  onClick={() => setActivityTab("views")}
                >
                  <Eye className="size-4" />
                  {seenCount}
                </button>
                <button
                  type="button"
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold",
                    activityTab === "likes" ? "bg-blue text-paper" : "bg-wash text-ink",
                  )}
                  aria-pressed={activityTab === "likes"}
                  onClick={() => setActivityTab("likes")}
                >
                  <Heart className={cn("size-4", activityTab === "likes" && "fill-paper")} />
                  {likedBy}
                </button>
                {polls.length > 0 ? (
                  <button
                    type="button"
                    className={cn(
                      "flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold",
                      activityTab === "poll" ? "bg-ink text-paper" : "bg-wash text-ink",
                    )}
                    aria-pressed={activityTab === "poll"}
                    onClick={() => setActivityTab("poll")}
                  >
                    <BarChart3 className="size-4" />
                    Poll
                  </button>
                ) : null}
              </div>
            </div>
            <p className="px-5 pb-2 text-sm text-muted">
              {activityTab === "likes" ? "Likes on this drop" : activityTab === "poll" ? "Poll results" : "Seen on this drop"}
            </p>
            {activityTab === "poll" ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8">
                {polls.map((poll) => {
                  const shares = pollShares(poll.options);
                  return (
                    <section key={poll.id} className="mb-6">
                      <h3 className="text-base font-semibold text-ink">{poll.question}</h3>
                      <ul className="mt-3 flex flex-col gap-3">
                        {poll.options.map((option, index) => (
                          <li key={`${poll.id}-${index}`}>
                            <div className="mb-1 flex items-baseline justify-between gap-3">
                              <span className="text-sm font-medium text-ink">{option}</span>
                              <span className="text-sm font-semibold tabular-nums text-blue">{shares[index]}%</span>
                            </div>
                            <span className="block h-1.5 overflow-hidden rounded-full bg-line">
                              <span className="block h-full rounded-full bg-blue" style={{ width: `${shares[index]}%` }} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
                <p className="text-sm leading-relaxed text-muted">Shown as a share of responses. Who chose which option is not listed.</p>
              </div>
            ) : (
            <ul className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-3 pb-8">
              {(activityTab === "likes" ? likeRows : seenRows).map((personSeen) => (
                <li key={personSeen.id} className="flex items-center gap-3 border-b border-line py-3">
                  <Avatar src={personSeen.avatar} name={personSeen.name} className="size-11 rounded-full" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{personSeen.name}</span>
                  {personSeen.liked ? <Heart className="size-4 shrink-0 fill-blue text-blue" aria-label="Liked" /> : null}
                </li>
              ))}
            </ul>
            )}
          </div>
        ) : null}
        {menuNote ? <p className="reply-flash">{menuNote}</p> : null}
      </div>
    </div>
  );
}

function EmptyEvent({
  name,
  cover,
  owned,
  onClose,
  onDropIn,
  onDelete,
}: {
  name: string;
  cover: string;
  owned: boolean;
  onClose: () => void;
  onDropIn: () => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);

  return (
    <div
      className="drop-viewer fixed inset-0 z-50 flex justify-center"
      style={{ background: "var(--color-stage)" }}
      role="dialog"
      aria-modal="true"
      aria-label={name}
    >
      <div className="relative flex h-full w-full max-w-md flex-col bg-stage text-stage-fg">
        <div className="flex items-center justify-between px-3 pt-3 safe-pt">
          <button type="button" className="press h-9 rounded-full bg-paper px-3.5 text-sm font-semibold text-ink" onClick={onDropIn}>
            Drop in
          </button>
          <div className="flex items-center gap-1">
            {owned ? (
              <div className="relative">
                <button
                  type="button"
                  className="icon-hit grid size-11 place-items-center rounded-full"
                  aria-expanded={menu}
                  aria-haspopup="menu"
                  aria-label="Event options"
                  onClick={() => setMenu((open) => !open)}
                >
                  <Ellipsis className="size-5" />
                </button>
                {menu ? (
                  <div className="drop-menu" role="menu">
                    <button type="button" role="menuitem" onClick={onDelete}>
                      Delete event
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
            <button type="button" className="icon-hit grid size-11 place-items-center rounded-full" aria-label="Close" onClick={onClose}>
              <X className="size-5" />
            </button>
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-8 pb-16 text-center">
          <span className="size-28 overflow-hidden rounded-full ring-4 ring-paper/80">
            <img src={cover} alt="" className="size-full object-cover" />
          </span>
          <p className="mt-6 text-lg font-semibold">No drops for {name}</p>
          <p className="mt-1 text-sm text-stage-dim">Be the first to drop</p>
          <button
            type="button"
            className="press mt-6 grid size-16 place-items-center rounded-full bg-blue text-paper"
            aria-label={`Be the first to drop in ${name}`}
            onClick={onDropIn}
          >
            <Plus className="size-7" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}

function pollShares(options: string[]) {
  const weights = options.map((option) => {
    let hash = 0;
    for (const char of option) hash = (hash * 33 + char.charCodeAt(0)) % 97;
    return 12 + (hash % 48);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const shares = weights.map((weight) => Math.round((weight / total) * 100));
  const drift = 100 - shares.reduce((sum, value) => sum + value, 0);
  if (shares.length > 0) shares[0] = Math.max(0, (shares[0] ?? 0) + drift);
  return shares;
}

function OwnMarks({
  tone,
  seen,
  liked,
  rise,
  onSeen,
  onLikes,
}: {
  tone: "light" | "ink";
  seen: number;
  liked: boolean;
  rise: boolean;
  onSeen: () => void;
  onLikes: () => void;
}) {
  const color = tone === "light" ? "text-stage-fg" : "text-ink";
  return (
    <div className={cn("pointer-events-auto flex items-center gap-1", color)}>
      <div className="relative">
        <button type="button" className="press grid size-11 place-items-center" onClick={onLikes} aria-label="Likes">
          <Heart className={cn("size-5", liked && "fill-blue text-blue")} strokeWidth={1.75} />
        </button>
        {liked && rise ? (
          <span className="like-rise" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <Heart key={index} />
            ))}
          </span>
        ) : null}
      </div>
      <button type="button" className="press flex h-11 items-center gap-2 px-2" onClick={onSeen} aria-label={`Seen by ${seen}`}>
        <Eye className="size-5" strokeWidth={1.75} />
        <span className="text-sm font-medium tabular-nums">{seen}</span>
      </button>
    </div>
  );
}

function AgoHandle({ ago, handle, onOpen }: { ago: string; handle: string; onOpen?: () => void }) {
  const [showHandle, setShowHandle] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => setShowHandle((value) => !value), 2000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="relative mt-0.5 block h-5 overflow-hidden">
      <span key={showHandle ? "handle" : "ago"} className="swap-down absolute inset-x-0 block h-5 truncate">
        {showHandle ? (
          <button type="button" className="pointer-events-auto max-w-full truncate text-sm font-semibold text-stage-fg" onClick={onOpen}>
            by @{handle}
          </button>
        ) : (
          <span className="text-sm text-stage-dim">{ago}</span>
        )}
      </span>
    </span>
  );
}

function DropPane({
  person,
  bars,
  seg = 0,
  progress = 0,
  paused = false,
  muted = true,
  motion = null,
  onAuthor,
  onProgress,
  onEnd,
}: {
  person: Person | null;
  bars: "live" | "full" | "empty";
  seg?: number;
  progress?: number;
  paused?: boolean;
  muted?: boolean;
  motion?: "next" | "prev" | null;
  onAuthor?: (id: string) => void;
  onProgress?: (value: number) => void;
  onEnd?: () => void;
}) {
  if (!person || person.segments.length === 0) {
    return <div className="relative h-full w-full bg-stage" />;
  }
  const segment = person.segments[Math.min(seg, person.segments.length - 1)] ?? person.segments[0];
  if (!segment) return <div className="relative h-full w-full bg-stage" />;
  const postedAt = segmentTime(segment);
  const live = bars === "live";
  const author = person.id.startsWith("event:") ? dropAuthor(segment) : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-stage">
      <div key={segment.id} className={cn("absolute inset-0", motion === "next" && "seg-next", motion === "prev" && "seg-prev")}>
        {live && segment.kind === "video" && onProgress && onEnd ? (
          <VideoSlide segment={segment} paused={paused} muted={muted} onProgress={onProgress} onEnd={onEnd} />
        ) : live && segment.kind === "photo" && onProgress && onEnd ? (
          <>
            <img src={segment.src} alt="" draggable={false} decoding="sync" className="absolute inset-0 size-full object-cover" />
            <PhotoClock durationMs={(segment.end - segment.start) * 1000} paused={paused} onProgress={onProgress} onEnd={onEnd} />
          </>
        ) : segment.kind === "photo" ? (
          <img src={segment.src} alt="" draggable={false} decoding="sync" className="absolute inset-0 size-full object-cover" />
        ) : (
          <video
            src={`${segment.src}#t=${segment.start},1`}
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 size-full object-cover"
          />
        )}
      </div>
      <div className="scrim-top pointer-events-none absolute inset-x-0 top-0 h-48" />
      <div className="scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 h-64" />
      {segment.stickers?.length ? <StickerStage stickers={segment.stickers} /> : null}
      <div className="pointer-events-none absolute inset-x-0 top-0 safe-pt">
        <div className="flex gap-1 px-3 pt-3">
          {person.segments.map((item, itemIndex) => {
            const width = bars === "full" ? 100 : bars === "empty" ? 0 : itemIndex < seg ? 100 : itemIndex === seg ? progress * 100 : 0;
            return (
              <span key={item.id} className="track h-0.5 flex-1 overflow-hidden rounded-full">
                <span className="block h-full bg-blue" style={{ width: `${width}%` }} />
              </span>
            );
          })}
        </div>
        <div className={cn("mt-3 flex items-center gap-3 px-4", person.id.startsWith("event:") ? "pr-48" : "pr-28")}>
          <Avatar
            src={person.avatar || (segment.kind === "photo" ? segment.src : "")}
            name={person.name}
            className="size-11 rounded-full ring-2 ring-stage-fg"
          />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-stage-fg">{person.name}</p>
            {author ? (
              <AgoHandle ago={formatAgo(postedAt)} handle={author.handle} onOpen={onAuthor ? () => onAuthor(author.id) : undefined} />
            ) : (
              <p className="text-sm text-stage-dim">{formatAgo(postedAt)}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PhotoClock({
  durationMs,
  paused,
  onProgress,
  onEnd,
}: {
  durationMs: number;
  paused: boolean;
  onProgress: (value: number) => void;
  onEnd: () => void;
}) {
  const onEndRef = useRef(onEnd);
  const onProgressRef = useRef(onProgress);
  onEndRef.current = onEnd;
  onProgressRef.current = onProgress;
  const elapsed = useRef(0);
  const last = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    const tick = (now: number) => {
      if (cancelled) return;
      if (!paused) {
        if (last.current == null) last.current = now;
        elapsed.current += now - last.current;
        last.current = now;
        const value = Math.min(1, elapsed.current / durationMs);
        onProgressRef.current(value);
        if (value >= 1) {
          cancelled = true;
          onEndRef.current();
          return;
        }
      } else {
        last.current = null;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [paused, durationMs]);

  return null;
}

function VideoSlide({
  segment,
  paused,
  muted,
  onProgress,
  onEnd,
}: {
  segment: Segment;
  paused: boolean;
  muted: boolean;
  onProgress: (value: number) => void;
  onEnd: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [blocked, setBlocked] = useState(false);
  const onEndRef = useRef(onEnd);
  const onProgressRef = useRef(onProgress);
  const pausedRef = useRef(paused);
  onEndRef.current = onEnd;
  onProgressRef.current = onProgress;
  pausedRef.current = paused;

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let cancelled = false;
    let frame = 0;
    const tick = () => {
      if (cancelled) return;
      if (pausedRef.current) video.pause();
      else if (video.paused) void video.play().catch(() => setBlocked(true));
      const duration = Number.isFinite(video.duration) ? video.duration : segment.end;
      const end = Math.min(segment.end, duration);
      if (video.readyState >= 2 && video.currentTime >= end - 0.06) {
        onProgressRef.current(1);
        video.pause();
        cancelled = true;
        onEndRef.current();
        return;
      }
      const span = Math.max(0.2, end - segment.start);
      if (video.readyState >= 2) {
        onProgressRef.current(Math.min(1, Math.max(0, (video.currentTime - segment.start) / span)));
      }
      frame = requestAnimationFrame(tick);
    };
    const onReady = () => {
      if (Math.abs(video.currentTime - segment.start) > 0.35) {
        try {
          video.currentTime = segment.start;
        } catch {
          /* not seekable yet */
        }
      }
      if (!pausedRef.current) void video.play().catch(() => setBlocked(true));
    };
    video.addEventListener("loadedmetadata", onReady);
    if (video.readyState >= 1) onReady();
    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      video.removeEventListener("loadedmetadata", onReady);
    };
  }, [segment.id, segment.start, segment.end]);

  useEffect(() => {
    const video = ref.current;
    if (video) video.muted = muted;
  }, [muted]);

  return (
    <>
      <video
        ref={ref}
        src={`${segment.src}#t=${segment.start},${segment.end}`}
        className="absolute inset-0 size-full object-cover"
        playsInline
        muted={muted}
        preload="auto"
      />
      {blocked ? (
        <button
          type="button"
          className="absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue px-5 py-3 text-sm font-semibold text-paper"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            const video = ref.current;
            if (!video) return;
            void video.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
          }}
        >
          Play
        </button>
      ) : null}
    </>
  );
}