import { useEffect, useState } from "react";
import { ChevronDown, PartyPopper, Plus } from "lucide-react";
import { Avatar } from "@/components/lokips/avatar";
import { eventDropCount } from "@/lib/drops/model";
import { useDrops } from "@/lib/drops/store";
import { cn } from "@/lib/cn";

const PEOPLE_FIRST = 8;

export function DropsPage() {
  const { me, tray, viewed, notice, openPerson, openUpload, clearNotice, events, openCreateEvent, openEventPick, openEvent } = useDrops();
  const latest = me.segments[me.segments.length - 1];
  const mineSeen = Boolean(viewed.me);
  const [more, setMore] = useState(false);
  const mineEvents = events.filter((event) => event.owner === "me");
  const others = events.filter((event) => event.owner !== "me");
  const people = more ? tray : tray.slice(0, PEOPLE_FIRST);
  const hidden = tray.length - PEOPLE_FIRST;

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(clearNotice, 2800);
    return () => window.clearTimeout(id);
  }, [notice, clearNotice]);

  return (
    <div className="px-4 pt-2 pb-6">
      <h1 className="sr-only">Drops</h1>
      <div className="w-full">
        <div className="drop-scroll">
          {latest ? (
            <button type="button" className="press flex w-full flex-col items-center gap-1.5" onClick={() => openPerson("me")} aria-label="Open your drop">
              <span className={cn("drop-ring", mineSeen ? "drop-ring-seen" : "drop-ring-fresh")}>
                <span className="drop-ring-photo">
                  {latest.kind === "photo" ? (
                    <img src={latest.src} alt="" className="object-cover" draggable={false} />
                  ) : (
                    <video src={`${latest.src}#t=${latest.start}`} muted playsInline preload="metadata" className="object-cover" />
                  )}
                </span>
              </span>
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">Your drop</span>
            </button>
          ) : (
            <button
              type="button"
              className="press flex w-full flex-col items-center gap-1.5"
              onClick={openUpload}
              aria-label="Your drop. Add a photo or video."
            >
              <span className="grid aspect-square w-full max-w-[4.85rem] place-items-center rounded-full border-[3px] border-blue text-blue">
                <Plus className="size-6" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">Your drop</span>
            </button>
          )}
          {mineEvents.map((event) => {
            const seen = Boolean(viewed[`event:${event.id}`]);
            return (
            <button
              key={event.id}
              type="button"
              className="press flex w-full flex-col items-center gap-1.5"
              onClick={() => openEvent(event.id)}
              aria-label={`Open ${event.name}`}
            >
              <span className={cn("drop-ring", seen ? "drop-ring-seen" : "drop-ring-fresh")}>
                <span className="drop-ring-photo">
                  <img src={event.cover} alt="" className="object-cover" />
                </span>
              </span>
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">{event.name}</span>
            </button>
            );
          })}
          {latest ? (
            <button type="button" className="press flex w-full flex-col items-center gap-1.5" onClick={openUpload} aria-label="Add a drop">
              <span className="drop-add">
                <Plus className="size-6" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">+ Drop</span>
            </button>
          ) : null}
          <button type="button" className="press flex w-full flex-col items-center gap-1.5" onClick={openCreateEvent} aria-label="Create event">
            <span className="event-mark">
              <span className="event-word">
                New
                <br />
                event!
              </span>
              <Plus className="event-plus-in size-5" strokeWidth={2.6} aria-hidden="true" />
            </span>
            <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">New event</span>
          </button>
          <button type="button" className="press flex w-full flex-col items-center gap-1.5" onClick={openEventPick} aria-label="Drop in event">
            <span className="event-party">
              <PartyPopper className="size-5" />
              <Plus className="event-plus size-3" strokeWidth={3} />
            </span>
            <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">Drop in event</span>
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">drop your moments</p>
        {notice ? <p className="mt-1 text-sm font-medium text-blue">{notice}</p> : null}
      </div>

      <section className="drop-tray mt-8" aria-label="Drops from people">
        {people.map((person, index) => {
          const seen = Boolean(viewed[person.id]);
          return (
            <button
              key={person.id}
              type="button"
              data-person={person.id}
              data-viewed={seen ? "true" : "false"}
              data-index={index}
              className="press flex w-full flex-col items-center gap-1.5"
              onClick={() => openPerson(person.id)}
              aria-label={`Open ${person.name}'s drop`}
            >
              <span className={cn("drop-ring", seen ? "drop-ring-seen" : "drop-ring-fresh")}>
                <span className="drop-ring-photo">
                  <Avatar src={person.avatar} name={person.name} className="rounded-full" />
                </span>
              </span>
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">{person.name}</span>
            </button>
          );
        })}
      </section>
      {hidden > 0 ? (
        <button
          type="button"
          className="press mx-auto mt-4 flex h-9 items-center gap-1 rounded-full bg-wash px-4 text-xs font-semibold text-ink"
          aria-expanded={more}
          onClick={() => setMore((value) => !value)}
        >
          {more ? "Less" : "More"}
          <ChevronDown className={cn("size-3.5", more && "rotate-180")} />
        </button>
      ) : null}

      {others.length > 0 ? (
      <section className="mt-8" aria-label="Event drops">
        <h2 className="text-xs font-semibold tracking-[0.16em] text-muted uppercase">Event drops</h2>
        <div className="drop-tray mt-3">
          {others.map((event) => {
            const seen = Boolean(viewed[`event:${event.id}`]);
            return (
            <button
              key={event.id}
              type="button"
              className="press flex w-full flex-col items-center gap-1.5"
              onClick={() => openEvent(event.id)}
              aria-label={`Open ${event.name}`}
            >
              <span className={cn("drop-ring", seen ? "drop-ring-seen" : "drop-ring-fresh")}>
                <span className="drop-ring-photo">
                  <img src={event.cover} alt="" className="object-cover" />
                </span>
              </span>
              <span className="line-clamp-2 w-full text-center text-[11px] font-medium leading-tight text-ink">{event.name}</span>
              <span className="-mt-1 text-[10px] text-muted">{eventDropCount(event)}</span>
            </button>
            );
          })}
        </div>
      </section>
      ) : null}
    </div>
  );
}
