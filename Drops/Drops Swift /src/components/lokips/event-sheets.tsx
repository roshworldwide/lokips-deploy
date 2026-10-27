import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Check, MapPin, PartyPopper, Plus, X } from "lucide-react";
import { EVENT_HOURS, eventDropCount, isImageFile, type EventDrop } from "@/lib/drops/model";
import { saveBlob } from "@/lib/drops/media-db";
import { useDrops } from "@/lib/drops/store";
import { useKeyboardInset } from "@/components/lokips/sticker-sheets";
import { cn } from "@/lib/cn";

export function EventSheets() {
  const { eventCreateOpen, eventPickOpen, closeCreateEvent, closeEventPick, events, openEvent } = useDrops();
  return (
    <>
      {eventCreateOpen ? <CreateEvent onClose={closeCreateEvent} /> : null}
      {eventPickOpen ? (
        <PickEvent
          events={events}
          onClose={closeEventPick}
          onOpen={(id) => {
            closeEventPick();
            openEvent(id);
          }}
        />
      ) : null}
    </>
  );
}

function CreateEvent({ onClose }: { onClose: () => void }) {
  const { createEvent } = useDrops();
  const fileRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLLabelElement>(null);
  const keyboard = useKeyboardInset();
  const [name, setName] = useState("");
  const [cover, setCover] = useState("");
  const [uploads, setUploads] = useState<{ src: string; file: File }[]>([]);
  const [hours, setHours] = useState<(typeof EVENT_HOURS)[number]>(24);
  const [location, setLocation] = useState("");
  const [live, setLive] = useState<EventDrop | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = name.trim().length > 1 && location.trim().length > 1 && Boolean(cover) && !busy;
  const covers = uploads.map((item) => item.src);

  const create = async () => {
    if (!ready) return;
    setBusy(true);
    const custom = uploads.find((item) => item.src === cover);
    let coverBlobKey: string | undefined;
    if (custom) {
      coverBlobKey = crypto.randomUUID();
      try {
        await saveBlob(coverBlobKey, custom.file);
      } catch {
        coverBlobKey = undefined;
      }
    }
    const event: EventDrop = {
      id: crypto.randomUUID(),
      name: name.trim().slice(0, 28),
      cover,
      ...(coverBlobKey ? { coverBlobKey } : {}),
      location: location.trim().slice(0, 40),
      hours,
      createdAt: Date.now(),
      owner: "me",
      segments: [],
    };
    createEvent(event);
    setLive(event);
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink text-paper" style={{ paddingBottom: keyboard }}>
      <div className="relative flex h-full w-full max-w-md flex-col">
        <header className="flex items-center justify-between px-4 pt-4 safe-pt">
          <button type="button" className="grid size-10 place-items-center rounded-full bg-paper/10" aria-label="Close" onClick={onClose}>
            <X className="size-4" />
          </button>
          <p className="text-sm font-semibold tracking-wide text-paper/70">New event</p>
          <span className="size-10" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-6">
          <label className="block">
            <span className="text-xs font-semibold tracking-[0.14em] text-paper/50 uppercase">Event name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="MumbaiVSRcb"
              maxLength={28}
              className="mt-2 h-12 w-full rounded-full bg-paper/10 px-4 text-base text-paper outline-none placeholder:text-paper/35"
            />
          </label>
          <p className="mt-6 text-xs font-semibold tracking-[0.14em] text-paper/50 uppercase">Cover</p>
          <div className="mt-4 flex flex-col items-center">
            <span className="grid size-32 place-items-center overflow-hidden rounded-full bg-paper/10 ring-4 ring-paper">
              {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <span className="px-4 text-center text-xs text-paper/50">Add a cover</span>}
            </span>
            <p className="mt-2 text-xs font-medium text-paper/60">Selected cover</p>
          </div>
          <div className="mt-4 flex gap-3 overflow-x-auto px-1 pt-1 pb-3">
            {covers.map((src) => {
              const selected = cover === src;
              return (
                <button
                  key={src}
                  type="button"
                  aria-label={selected ? "Selected cover" : "Cover"}
                  aria-pressed={selected}
                  className={cn("relative size-16 shrink-0", selected && "z-10")}
                  onClick={() => setCover(src)}
                >
                  <span
                    className={cn(
                      "block size-full overflow-hidden rounded-full ring-2",
                      selected ? "ring-paper" : "opacity-55 ring-transparent",
                    )}
                  >
                    <img src={src} alt="" className="size-full object-cover" />
                  </span>
                  {selected ? (
                    <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-paper text-ink">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
            <button
              type="button"
              className="grid size-16 shrink-0 place-items-center rounded-full bg-paper/10 text-paper"
              aria-label="Upload cover"
              onClick={() => fileRef.current?.click()}
            >
              <Plus className="size-5" />
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file || !isImageFile(file)) return;
                const src = URL.createObjectURL(file);
                setUploads((current) => [{ src, file }, ...current]);
                setCover(src);
              }}
            />
          </div>
          <p className="mt-6 text-xs font-semibold tracking-[0.14em] text-paper/50 uppercase">Event period</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {EVENT_HOURS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={hours === value}
                className={cn("h-10 rounded-full px-4 text-sm font-semibold", hours === value ? "bg-paper text-ink" : "bg-paper/10 text-paper")}
                onClick={() => setHours(value)}
              >
                {value}h
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-paper/45">12 hours minimum. 48 hours maximum.</p>
          <label className="mt-6 block" ref={locationRef}>
            <span className="text-xs font-semibold tracking-[0.14em] text-paper/50 uppercase">Location</span>
            <span className="mt-2 flex h-12 items-center gap-2 rounded-full bg-paper/10 px-4">
              <MapPin className="size-4 text-paper/60" />
              <input
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                onFocus={() => {
                  window.setTimeout(() => locationRef.current?.scrollIntoView({ block: "center" }), 280);
                }}
                placeholder="Wankhede, Mumbai"
                maxLength={40}
                enterKeyHint="done"
                className="h-full min-w-0 flex-1 bg-transparent text-base text-paper outline-none placeholder:text-paper/35"
              />
            </span>
          </label>
          <div className="h-6" />
        </div>
        <div className="px-5 pt-3 pb-5 safe-pb">
          <button
            type="button"
            disabled={!ready}
            className="press flex h-12 w-full items-center justify-center gap-2 rounded-full bg-blue text-sm font-semibold text-paper disabled:opacity-40"
            onClick={create}
          >
            <ArrowUp className="size-4" strokeWidth={2.6} />
            Create event
          </button>
        </div>
        {live ? <LiveMark event={live} onDone={onClose} /> : null}
      </div>
    </div>
  );
}

function LiveMark({ event, onDone }: { event: EventDrop; onDone: () => void }) {
  useEffect(() => {
    const id = window.setTimeout(onDone, 2000);
    return () => window.clearTimeout(id);
  }, [onDone]);

  return (
    <div className="event-live absolute inset-0 z-10 flex flex-col items-center justify-center bg-ink" role="status">
      <div className="absolute inset-x-0 top-0 safe-pt">
        <button
          type="button"
          className="mt-4 ml-4 grid size-10 place-items-center rounded-full bg-paper/10"
          aria-label="Close"
          onClick={onDone}
        >
          <X className="size-4" />
        </button>
      </div>
      <span className="event-pop grid size-28 place-items-center overflow-hidden rounded-full ring-4 ring-paper">
        <img src={event.cover} alt="" className="size-full object-cover" />
      </span>
      <p className="event-title mt-5 text-3xl text-paper">New event!</p>
      <p className="mt-1 text-base font-semibold">{event.name}</p>
      <p className="mt-1 text-sm text-paper/60">{event.location}</p>
    </div>
  );
}

function matchesEvent(event: EventDrop, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = `${event.name} ${event.location}`.toLowerCase();
  return words.every((word) => hay.includes(word));
}

function PickEvent({
  events,
  onClose,
  onOpen,
}: {
  events: EventDrop[];
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const { viewed } = useDrops();
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const keyboard = useKeyboardInset();
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [searching, setSearching] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const run = useRef(0);

  const shown = searching ? [] : events.filter((event) => matchesEvent(event, submitted));
  const suggestions = (() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits: string[] = [];
    const seen = new Set<string>();
    for (const event of events) {
      for (const label of [event.name, event.location]) {
        const key = label.toLowerCase();
        if (!key.includes(q) || seen.has(key)) continue;
        seen.add(key);
        hits.push(label);
        if (hits.length >= 6) return hits;
      }
    }
    return hits;
  })();

  const go = (raw?: string) => {
    const next = (raw ?? query).trim();
    if (raw != null) setQuery(next);
    setSuggestOpen(false);
    const token = run.current + 1;
    run.current = token;
    setSearching(true);
    window.setTimeout(() => {
      if (run.current !== token) return;
      setSubmitted(next);
      setSearching(false);
      listRef.current?.scrollTo({ top: 0 });
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-ink text-paper" style={{ paddingBottom: keyboard }}>
      <div className="flex h-full w-full max-w-md flex-col">
        <header className="flex items-center justify-between px-4 pt-4 safe-pt">
          <button type="button" className="grid size-10 place-items-center rounded-full bg-paper/10" aria-label="Close" onClick={onClose}>
            <X className="size-4" />
          </button>
          <p className="text-sm font-semibold tracking-wide text-paper/70">Drop in event</p>
          <span className="size-10" />
        </header>
        <div className="relative px-4 pt-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              go();
            }}
          >
            <label className="relative flex h-12 items-center rounded-full bg-paper pl-4 text-ink shadow-[0_1px_2px_rgba(0,0,0,0.18),0_8px_24px_rgba(0,0,0,0.18)]">
              <span className="sr-only">Search events</span>
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSuggestOpen(true);
                }}
                onFocus={() => {
                  setSuggestOpen(true);
                  window.setTimeout(() => searchRef.current?.scrollIntoView({ block: "nearest" }), 280);
                }}
                onBlur={() => window.setTimeout(() => setSuggestOpen(false), 120)}
                placeholder="search for events name or location"
                enterKeyHint="search"
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink/40"
              />
              {submitted ? (
                <button
                  type="button"
                  className="grid size-8 shrink-0 place-items-center text-ink/55"
                  aria-label="Clear search"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    setSuggestOpen(false);
                    searchRef.current?.focus();
                  }}
                >
                  <X className="size-4" />
                </button>
              ) : null}
              <button
                type="submit"
                className="press mr-1.5 grid size-9 shrink-0 place-items-center rounded-full bg-blue text-white"
                aria-label="Search"
                disabled={searching}
              >
                <ArrowRight className="size-4" strokeWidth={2.6} />
              </button>
              {searching ? <span className="search-sweep" aria-hidden="true" /> : null}
            </label>
          </form>
          {suggestOpen && query.trim() !== submitted && suggestions.length > 0 ? (
            <ul className="mt-2 overflow-hidden rounded-2xl bg-paper text-ink shadow-sheet">
              {suggestions.map((label) => (
                <li key={label}>
                  <button
                    type="button"
                    className="press flex h-11 w-full items-center px-4 text-left text-sm font-medium"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => go(label)}
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {searching ? (
          <p className="px-5 pt-4 text-sm text-paper/60" role="status">
            Searching…
          </p>
        ) : submitted ? (
          <p className="px-5 pt-4 text-sm text-paper/70">
            {shown.length} results for “{submitted}”
          </p>
        ) : (
          <p className="px-5 pt-4 text-sm text-paper/60">Choose the event to drop in</p>
        )}
        <div className="relative mt-2 min-h-0 flex-1">
          <ul ref={listRef} className="h-full overflow-y-auto px-3 pb-6">
            {shown.map((event) => (
              <li key={event.id}>
                <button type="button" className="press flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left" onClick={() => onOpen(event.id)}>
                  <span className={cn("drop-ring", viewed[`event:${event.id}`] ? "drop-ring-seen" : "")} style={{ width: "3.5rem" }}>
                    <span className="drop-ring-photo">
                      <img src={event.cover} alt="" className="size-full object-cover" />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{event.name}</span>
                    <span className="mt-0.5 block truncate text-xs text-paper/55">
                      {event.location} · {eventDropCount(event)}
                    </span>
                  </span>
                  <PartyPopper className="size-4 text-paper/50" />
                </button>
              </li>
            ))}
            {!searching && submitted && shown.length === 0 ? (
              <li className="px-3 py-8 text-center text-sm text-paper/55">No event matches that.</li>
            ) : null}
          </ul>
        </div>
      </div>
    </div>
  );
}
