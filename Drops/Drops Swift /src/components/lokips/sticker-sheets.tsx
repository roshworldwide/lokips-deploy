import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AtSign, Calendar, Clock, Hash, Image as ImageIcon, Link2, MapPin, BarChart3, X } from "lucide-react";
import { Avatar } from "@/components/lokips/avatar";
import { Graphic } from "@/components/lokips/sticker-stage";
import { TextEditor } from "@/components/lokips/text-editor";
import {
  EMOJIS,
  GRAPHICS,
  filterHandles,
  filterHashtags,
  filterLocations,
  searchGifs,
  stickerOrigin,
  type DropSticker,
  type GifHit,
  type StickerDraft,
} from "@/lib/drops/sticker-model";
import { cn } from "@/lib/cn";

export type StickerPanel = "menu" | "gif" | "poll" | "time" | "hashtag" | "location" | "mention" | "link" | "text" | "emoji";

export function StickerDesk({
  panel,
  textDraft,
  onPanel,
  onPlace,
  onClose,
}: {
  panel: StickerPanel | null;
  textDraft: Extract<DropSticker, { type: "text" }> | null;
  onPanel: (panel: StickerPanel | null) => void;
  onPlace: (sticker: DropSticker) => void;
  onClose: () => void;
}) {
  if (!panel) return null;
  const place = (sticker: StickerDraft) => {
    onPlace(stickerOrigin(sticker));
    onClose();
  };
  if (panel === "text") {
    return (
      <TextEditor
        draft={textDraft}
        onClose={onClose}
        onCommit={(sticker) => {
          if (textDraft) {
            onPlace({ ...textDraft, ...sticker, id: textDraft.id, x: textDraft.x, y: textDraft.y, scale: textDraft.scale, rotation: textDraft.rotation });
            onClose();
            return;
          }
          place(sticker);
        }}
      />
    );
  }
  return (
    <Sheet title={titleFor(panel)} onClose={panel === "menu" ? onClose : () => onPanel("menu")}>
      {panel === "menu" ? <Menu onPanel={onPanel} onPlace={place} /> : null}
      {panel === "gif" ? <GifModel onPlace={place} /> : null}
      {panel === "poll" ? <PollModel onPlace={place} /> : null}
      {panel === "time" ? <TimeModel onPlace={place} /> : null}
      {panel === "hashtag" ? <HashtagModel onPlace={place} /> : null}
      {panel === "location" ? <LocationModel onPlace={place} /> : null}
      {panel === "mention" ? <MentionModel onPlace={place} /> : null}
      {panel === "link" ? <LinkModel onPlace={place} /> : null}
      {panel === "emoji" ? <EmojiModel onPlace={place} /> : null}
    </Sheet>
  );
}

function titleFor(panel: StickerPanel) {
  if (panel === "menu") return "Stickers";
  if (panel === "gif") return "GIF";
  if (panel === "time") return "Time";
  if (panel === "hashtag") return "Hashtag";
  if (panel === "location") return "Location";
  if (panel === "mention") return "Mention";
  if (panel === "link") return "Link";
  if (panel === "emoji") return "Emoji";
  return "Poll";
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const keyboard = useKeyboardInset();
  return (
    <div className="absolute inset-0 z-40 flex items-end" style={{ paddingBottom: keyboard }}>
      <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close" onClick={onClose} />
      <div className="relative flex max-h-full min-h-0 w-full flex-col rounded-t-xl bg-paper text-ink shadow-sheet" style={{ maxHeight: keyboard > 0 ? "100%" : "78%" }}>
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-line" />
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" className="grid size-11 place-items-center" aria-label="Close sheet" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      </div>
    </div>
  );
}

export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const base = window.innerHeight;
    const measure = () => {
      const viewport = window.visualViewport;
      const reported = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      const shrunk = base - window.innerHeight > 80;
      const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
      if (reported > 40) return reported;
      if (shrunk) return 0;
      if (typing) return Math.round(base * 0.46);
      return 0;
    };
    const apply = () => {
      const next = measure();
      setInset(next);
      if (next > 0) window.scrollTo(0, 0);
    };
    apply();
    const onFocus = () => {
      window.setTimeout(apply, 60);
      window.setTimeout(() => {
        apply();
        const node = document.activeElement;
        if (node instanceof HTMLElement) node.scrollIntoView({ block: "nearest" });
      }, 280);
    };
    const onBlur = () => window.setTimeout(apply, 80);
    window.visualViewport?.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("scroll", apply);
    window.addEventListener("resize", apply);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => {
      window.visualViewport?.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("scroll", apply);
      window.removeEventListener("resize", apply);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
    };
  }, []);
  return inset;
}

function Menu({
  onPanel,
  onPlace,
}: {
  onPanel: (panel: StickerPanel) => void;
  onPlace: (sticker: StickerDraft) => void;
}) {
  const items: { id: StickerPanel; label: string; icon: typeof Hash }[] = [
    { id: "gif", label: "GIF", icon: ImageIcon },
    { id: "poll", label: "Poll", icon: BarChart3 },
    { id: "time", label: "Time", icon: Clock },
    { id: "hashtag", label: "Hashtag", icon: Hash },
    { id: "location", label: "Location", icon: MapPin },
    { id: "mention", label: "Mention", icon: AtSign },
    { id: "link", label: "Link", icon: Link2 },
  ];
  return (
    <div>
      <div className="grid grid-cols-4 gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} type="button" className="press flex flex-col items-center gap-1.5 py-2" onClick={() => onPanel(item.id)}>
              <span className="grid size-11 place-items-center rounded-full bg-wash text-ink">
                <Icon className="size-5" />
              </span>
              <span className="text-xs font-medium">{item.label}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-5 mb-3 text-sm font-semibold">Graphics</p>
      <div className="grid grid-cols-5 gap-2">
        {GRAPHICS.map((graphic) => (
          <button
            key={graphic.id}
            type="button"
            className="press grid aspect-square place-items-center rounded-md bg-wash"
            aria-label={graphic.name}
            onClick={() => onPlace({ type: "graphic", graphic: graphic.id })}
          >
            <span className="scale-50">
              <Graphic id={graphic.id} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function GifModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<GifHit[]>([]);
  useEffect(() => {
    let cancel = false;
    const timer = window.setTimeout(() => {
      void searchGifs(query).then((next) => {
        if (!cancel) setHits(next);
      });
    }, 160);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [query]);
  return (
    <div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search GIFs"
        aria-label="Search GIFs"
        className="mb-3 h-11 w-full rounded-full bg-wash px-4 text-base text-ink outline-none"
      />
      {hits.length === 0 ? <p className="py-6 text-center text-sm text-muted">No GIFs for that.</p> : null}
      <div className="grid grid-cols-2 gap-2">
        {hits.map((gif) => (
          <button key={gif.id} type="button" className="overflow-hidden rounded-md bg-wash" onClick={() => onPlace({ type: "gif", src: gif.src, title: gif.title })}>
            <img src={gif.src} alt={gif.title} className="aspect-square w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}

function PollModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const ready = question.trim().length > 0 && options.filter((option) => option.trim()).length >= 2;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onPlace({ type: "poll", question: question.trim(), options: options.map((option) => option.trim()).filter(Boolean) });
      }}
    >
      <Field label="Question" value={question} onChange={setQuestion} />
      {options.map((option, index) => (
        <Field
          key={index}
          label={`Option ${index + 1}`}
          value={option}
          onChange={(value) => setOptions((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)))}
        />
      ))}
      {options.length < 4 ? (
        <button type="button" className="h-11 text-sm font-semibold text-blue" onClick={() => setOptions((current) => [...current, ""])}>
          Add option
        </button>
      ) : null}
      <Place disabled={!ready} />
    </form>
  );
}

function TimeModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [mode, setMode] = useState<"now" | "date">("now");
  const [when, setWhen] = useState("");
  const label = useMemo(() => {
    if (mode === "now") return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date());
    if (!when) return "";
    const date = new Date(when);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(date);
  }, [mode, when]);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!label) return;
        onPlace({ type: "time", label });
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={cn("h-11 rounded-full text-sm font-semibold", mode === "now" ? "bg-blue text-paper" : "bg-wash text-ink")} onClick={() => setMode("now")}>
          Now
        </button>
        <button type="button" className={cn("h-11 rounded-full text-sm font-semibold", mode === "date" ? "bg-blue text-paper" : "bg-wash text-ink")} onClick={() => setMode("date")}>
          <Calendar className="mr-1 inline size-4" />
          Date
        </button>
      </div>
      {mode === "date" ? (
        <input
          type="datetime-local"
          value={when}
          onChange={(event) => setWhen(event.target.value)}
          aria-label="Date and time"
          className="h-11 rounded-full bg-wash px-4 text-base text-ink outline-none"
        />
      ) : (
        <p className="text-center text-lg font-semibold">{label}</p>
      )}
      <Place disabled={!label} />
    </form>
  );
}

function HashtagModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [value, setValue] = useState("");
  const tags = filterHashtags(value);
  const tag = value.replace(/^#/, "").trim().replace(/\s+/g, "");
  return (
    <div>
      <Field label="Hashtag" value={value} onChange={setValue} />
      <ul className="mt-3 flex flex-col">
        {tags.map((item) => (
          <li key={item}>
            <button type="button" className="flex h-11 w-full items-center text-sm font-medium" onClick={() => onPlace({ type: "hashtag", tag: item })}>
              #{item}
            </button>
          </li>
        ))}
      </ul>
      {tag && !tags.includes(tag.toLowerCase()) ? (
        <button type="button" className="mt-2 h-11 text-sm font-semibold text-blue" onClick={() => onPlace({ type: "hashtag", tag: tag.toLowerCase() })}>
          Use #{tag.toLowerCase()}
        </button>
      ) : null}
    </div>
  );
}

function LocationModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [value, setValue] = useState("");
  const places = filterLocations(value);
  return (
    <div>
      <Field label="Location" value={value} onChange={setValue} placeholder="Mumbai" />
      <ul className="mt-3">
        {places.map((place) => (
          <li key={place}>
            <button type="button" className="flex h-11 w-full items-center justify-between text-sm" onClick={() => onPlace({ type: "location", name: place })}>
              <span className="font-medium">{place}</span>
              {place === "Mumbai" ? <span className="text-xs text-muted">Example</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {value.trim() && !places.some((place) => place.toLowerCase() === value.trim().toLowerCase()) ? (
        <button type="button" className="mt-2 h-11 text-sm font-semibold text-blue" onClick={() => onPlace({ type: "location", name: value.trim() })}>
          Use {value.trim()}
        </button>
      ) : null}
    </div>
  );
}

function MentionModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [value, setValue] = useState("");
  const people = filterHandles(value);
  const groups = [
    ["Following", people.filter((person) => person.tier === "following")],
    ["Followers", people.filter((person) => person.tier === "follower")],
    ["Others", people.filter((person) => person.tier === "other")],
  ] as const;
  return (
    <div>
      <Field label="Search people" value={value} onChange={setValue} placeholder="@name" />
      {groups.map(([label, list]) =>
        list.length === 0 ? null : (
          <section key={label} className="mt-4">
            <p className="mb-1 text-xs font-semibold text-muted">{label}</p>
            <ul>
              {list.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    className="flex h-12 w-full items-center gap-3 text-left"
                    onClick={() => onPlace({ type: "mention", handle: person.handle, name: person.name })}
                  >
                    <Avatar src={person.avatar} name={person.name} className="size-9 rounded-full" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{person.name}</span>
                      <span className="block text-xs text-muted">@{person.handle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}

function LinkModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  const [value, setValue] = useState("");
  const href = value.trim() ? (/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`) : "";
  let label = "";
  try {
    label = href ? new URL(href).hostname.replace(/^www\./, "") : "";
  } catch {
    label = "";
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!label) return;
        onPlace({ type: "link", href, label });
      }}
    >
      <Field label="Link" value={value} onChange={setValue} placeholder="lokips.com" />
      {label ? <p className="text-sm text-muted">Sticker shows {label}</p> : null}
      <Place disabled={!label} />
    </form>
  );
}

function EmojiModel({ onPlace }: { onPlace: (sticker: StickerDraft) => void }) {
  return (
    <div className="grid grid-cols-6 gap-2">
      {EMOJIS.map((emoji) => (
        <button key={emoji} type="button" className="press grid h-11 place-items-center text-2xl" onClick={() => onPlace({ type: "emoji", emoji })}>
          {emoji}
        </button>
      ))}
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder ?? label}
      aria-label={label}
      className="h-11 w-full rounded-full bg-wash px-4 text-base text-ink outline-none"
    />
  );
}

function Place({ disabled }: { disabled: boolean }) {
  return (
    <button type="submit" disabled={disabled} className="press mt-2 h-12 rounded-full bg-blue text-sm font-semibold text-paper disabled:opacity-40">
      Place
    </button>
  );
}
