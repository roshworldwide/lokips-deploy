import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, AtSign, Camera, Check, Ellipsis, Music, Sticker, X } from "lucide-react";
import { saveBlob } from "@/lib/drops/media-db";
import {
  CHUNK_SECONDS,
  MAX_BYTES,
  formatBytes,
  isImageFile,
  isVideoFile,
  splitRange,
  type Segment,
} from "@/lib/drops/model";
import { useDrops } from "@/lib/drops/store";
import { StickerStage } from "@/components/lokips/sticker-stage";
import { StickerDesk, type StickerPanel } from "@/components/lokips/sticker-sheets";
import { primeKeyboard } from "@/components/lokips/text-editor";
import type { DropSticker } from "@/lib/drops/sticker-model";
import { cn } from "@/lib/cn";

type Access = "full" | "limited";

type LibraryItem = {
  id: string;
  kind: "photo" | "video";
  url: string;
  file?: File;
  name: string;
  owned: boolean;
};

const ACCESS_KEY = "lokips-media-access";

function readAccess(): Access | null {
  try {
    const value = sessionStorage.getItem(ACCESS_KEY);
    return value === "full" || value === "limited" ? value : null;
  } catch {
    return null;
  }
}

export function UploadSheet() {
  const { closeUpload, addSegments, addEventDrop, eventTarget, me, startUpload, stopUpload } = useDrops();
  const hasMedia = me.segments.length > 0;
  const addRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const ownedUrls = useRef<string[]>([]);
  const [access, setAccess] = useState<Access | null>(readAccess);
  const [askDismissed, setAskDismissed] = useState(false);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [multi, setMulti] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [replyOff, setReplyOff] = useState(false);
  const [stickers, setStickers] = useState<DropSticker[]>([]);
  const [textDraft, setTextDraft] = useState<Extract<DropSticker, { type: "text" }> | null>(null);
  const [panel, setPanel] = useState<StickerPanel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    const urls = ownedUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    setStickers([]);
    setTextDraft(null);
    setPanel(null);
    setMore(false);
  }, [editing]);

  const grant = (next: Access) => {
    sessionStorage.setItem(ACCESS_KEY, next);
    setAccess(next);
    addRef.current?.click();
  };

  const addFiles = async (files: FileList | null, openFirst: boolean) => {
    setError(null);
    if (!files || files.length === 0) return;
    const added: LibraryItem[] = [];
    for (const file of Array.from(files)) {
      const kind = isImageFile(file) ? "photo" : isVideoFile(file) ? "video" : null;
      if (!kind) {
        setError("Only photos and videos can be dropped.");
        continue;
      }
      if (file.size > MAX_BYTES) {
        setError(`That file is ${formatBytes(file.size)}. The limit is 200 MB.`);
        continue;
      }
      if (file.size <= 0) {
        setError("That file is empty.");
        continue;
      }
      const url = URL.createObjectURL(file);
      ownedUrls.current.push(url);
      added.push({ id: crypto.randomUUID(), kind, url, file, name: file.name, owned: true });
    }
    if (added.length === 0) return;
    setLibrary((current) => [...added, ...current]);
    if (openFirst && added[0] && !multi) setEditing(added[0].id);
  };

  const choose = (item: LibraryItem) => {
    if (multi) {
      setSelected((current) =>
        current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id],
      );
      return;
    }
    setSelected([item.id]);
    setEditing(item.id);
    setMore(false);
  };

  const post = async (audience: "public" | "private") => {
    if (posting) return;
    const ids = multi && selected.length > 0 ? selected : editing ? [editing] : [];
    const items = ids.map((id) => library.find((item) => item.id === id)).filter((item): item is LibraryItem => Boolean(item));
    if (items.length === 0) return;
    setPosting(true);
    setError(null);
    const preview = items[0]?.url ?? "";
    startUpload(preview, eventTarget ? "Uploading to the event" : "Uploading your drop");
    const started = performance.now();
    try {
      const postedAt = Date.now();
      const segments: Segment[] = [];
      for (const [index, item] of items.entries()) {
        const blob = item.file ?? (await (await fetch(item.url)).blob());
        const blobKey = crypto.randomUUID();
        await saveBlob(blobKey, blob);
        const url = URL.createObjectURL(blob);
        const parts =
          item.kind === "photo"
            ? [{ start: 0, end: 15 }]
            : splitRange(await probeVideo(url)).filter((part) => part.end - part.start > 0);
        if (item.kind === "video" && parts.length === 0) throw new Error("read");
        parts.forEach((part, partIndex) => {
          segments.push({
            id: crypto.randomUUID(),
            kind: item.kind,
            src: url,
            blobKey,
            start: part.start,
            end: part.end,
            postedAt: postedAt + index * 10 + partIndex,
            audience,
            by: "me",
            authorId: "me",
            ...(item.id === editing && stickers.length > 0 ? { stickers } : {}),
          });
        });
      }
      const remain = 1300 - (performance.now() - started);
      if (remain > 0) await new Promise((resolve) => window.setTimeout(resolve, remain));
      if (eventTarget) addEventDrop(eventTarget, segments);
      else addSegments(segments);
    } catch {
      setError("This drop couldn't be saved on this device.");
      setPosting(false);
    } finally {
      stopUpload();
    }
  };

  const current = library.find((item) => item.id === editing) ?? null;
  const askAccess = !hasMedia && access === null && !askDismissed;

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-stage text-stage-fg">
      <div className="relative h-full w-full max-w-md">
        <div className="flex h-full flex-col">
          <header className="relative z-40 flex items-center px-3 pt-3 safe-pt">
            <CloseButton
              label="Close"
              onClick={() => {
                if (askAccess) {
                  setAskDismissed(true);
                  return;
                }
                closeUpload();
              }}
            />
          </header>
          <div className="flex items-center justify-between gap-3 px-4 pt-1 pb-3">
            <h2 className="text-base font-semibold">Your media</h2>
            <div className="flex items-center gap-2">
              <button type="button" className="press h-9 rounded-full bg-stage-fg/15 px-4 text-sm font-semibold" onClick={() => addRef.current?.click()}>
                Manage
              </button>
              <button
                type="button"
                className={cn(
                  "press h-9 rounded-full px-4 text-sm font-semibold",
                  multi ? "bg-blue text-paper" : "bg-stage-fg/15 text-stage-fg",
                )}
                aria-pressed={multi}
                onClick={() => {
                  setMulti((value) => !value);
                  setSelected([]);
                }}
              >
                Multi drop
              </button>
            </div>
          </div>
          {access === "limited" ? (
            <div className="flex items-start justify-between gap-4 px-4 pb-4">
              <p className="text-sm leading-relaxed text-stage-dim">
                You've given Lokips access to a select number of photos and videos.
              </p>
            </div>
          ) : null}
            <div className="grid min-h-0 flex-1 grid-cols-3 content-start gap-0.5 overflow-y-auto">
              <button
                type="button"
                className="grid aspect-square place-items-center bg-stage-fg/10"
                aria-label="Camera"
                onClick={() => cameraRef.current?.click()}
              >
                <Camera className="size-7" />
              </button>
              {library.map((item) => {
                const on = selected.includes(item.id);
                return (
                  <button key={item.id} type="button" className="relative aspect-square bg-ink" onClick={() => choose(item)} aria-label={item.name}>
                    {item.kind === "photo" ? (
                      <img src={item.url} alt="" className="size-full object-cover" draggable={false} />
                    ) : (
                      <video src={`${item.url}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
                    )}
                    {multi ? (
                      <span
                        className={cn(
                          "absolute top-2 right-2 grid size-6 place-items-center rounded-full border-2 border-paper",
                          on ? "bg-blue" : "bg-ink/35",
                        )}
                      >
                        {on ? <Check className="size-3.5 text-paper" strokeWidth={3} /> : null}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {multi && selected.length > 0 ? (
              <div className="px-4 py-3 safe-pb">
                <button
                  type="button"
                  className="press h-12 w-full rounded-full bg-blue text-sm font-semibold text-paper"
                  onClick={() => {
                    setEditing(selected[0] ?? null);
                    setMore(false);
                  }}
                >
                  Next
                </button>
              </div>
            ) : null}
            {error ? <p className="px-4 py-2 text-sm text-stage-fg">{error}</p> : null}
          </div>

        {askAccess ? (
          <div className="absolute inset-0 z-30 flex items-end px-4 pb-6 safe-pb" role="dialog" aria-label="Library access">
            <div className="absolute inset-0 bg-ink/30" />
            <div className="relative flex w-full flex-col gap-2">
              <p className="rounded-full bg-paper px-5 py-4 text-center text-sm font-semibold leading-snug text-ink shadow-sheet">
                Photos and videos stay on this device. Lokips opens only what you pick for a drop.
              </p>
              <button type="button" className="press h-12 rounded-full bg-blue text-sm font-semibold text-paper shadow-sheet" onClick={() => grant("full")}>
                Allow full access
              </button>
              <button type="button" className="press h-12 rounded-full bg-paper text-sm font-semibold text-ink shadow-sheet" onClick={() => grant("limited")}>
                Select photos and videos
              </button>
              <button type="button" className="press h-12 rounded-full bg-paper/90 text-sm font-semibold text-muted" onClick={() => setAskDismissed(true)}>
                Don't allow
              </button>
            </div>
          </div>
        ) : null}

        {current ? (
          <div className="absolute inset-0 z-10 bg-stage">
            {current.kind === "photo" ? (
              <img src={current.url} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
            ) : (
              <video src={current.url} className="absolute inset-0 size-full object-cover" muted playsInline autoPlay loop />
            )}
            <StickerStage
              stickers={stickers}
              onChange={setStickers}
              interactive
              onEdit={(sticker) => {
                primeKeyboard();
                setTextDraft(sticker);
                setPanel("text");
              }}
            />
            {panel === "text" ? null : (
              <>
            <div className="absolute top-0 left-0 z-20 px-3 pt-3 safe-pt">
              <CloseButton
                label="Discard"
                onClick={() => {
                  setEditing(null);
                  setMore(false);
                }}
              />
            </div>
            <div className="absolute top-20 right-3 z-20 flex flex-col items-end gap-3">
              <Tool
                label="Text"
                onClick={() => {
                  primeKeyboard();
                  setTextDraft(null);
                  setPanel("text");
                }}
              >
                <span className="text-sm font-semibold leading-none">Aa</span>
              </Tool>
              <Tool label="Music" disabled>
                <Music className="size-4" />
              </Tool>
              <Tool label="Stickers" onClick={() => setPanel("menu")}>
                <Sticker className="size-4" />
              </Tool>
              <Tool label="Mention" onClick={() => setPanel("mention")}>
                <AtSign className="size-4" />
              </Tool>
              <Tool label="More" pressed={more} onClick={() => setMore((value) => !value)}>
                <Ellipsis className="size-5" />
              </Tool>
              {more ? (
                <button
                  type="button"
                  className="press rounded-full bg-paper px-4 py-2 text-sm font-semibold text-ink"
                  aria-pressed={replyOff}
                  onClick={() => setReplyOff((value) => !value)}
                >
                  {replyOff ? "Reply disabled" : "Disable reply"}
                </button>
              ) : null}
            </div>
            <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pt-3 safe-pb">
              <button
                type="button"
                className="press flex h-12 w-full max-w-xs items-center justify-center gap-2 rounded-full bg-blue text-sm font-semibold text-paper disabled:opacity-50"
                disabled={posting}
                onClick={() => void post("public")}
              >
                <ArrowUp className="size-4" strokeWidth={2.6} />
                {eventTarget ? "Drop in event" : "Drop it"}
              </button>
            </div>
            {error ? <p className="absolute inset-x-4 bottom-20 z-20 text-center text-sm text-stage-fg">{error}</p> : null}
              </>
            )}
            <StickerDesk
              panel={panel}
              textDraft={textDraft}
              onPanel={setPanel}
              onClose={() => {
                setPanel(null);
                setTextDraft(null);
              }}
              onPlace={(sticker) =>
                setStickers((current) =>
                  current.some((item) => item.id === sticker.id) ? current.map((item) => (item.id === sticker.id ? sticker : item)) : [...current, sticker],
                )
              }
            />
          </div>
        ) : null}

        <input
          ref={addRef}
          className="sr-only"
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={(event) => {
            void addFiles(event.target.files, false);
            event.target.value = "";
          }}
        />
        <input
          ref={cameraRef}
          className="sr-only"
          type="file"
          accept="image/*,video/*"
          capture="environment"
          onChange={(event) => {
            void addFiles(event.target.files, true);
            event.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="icon-hit grid size-10 place-items-center rounded-full ring-1 ring-stage-fg/30"
      aria-label={label}
      onClick={onClick}
    >
      <X className="size-4" strokeWidth={2.25} />
    </button>
  );
}

function Tool({
  label,
  pressed = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn("press flex items-center gap-1.5", disabled && "pointer-events-none opacity-40")}
      aria-pressed={pressed}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="icon-hit rounded-full px-2 py-1 text-xs font-medium leading-none">{label}</span>
      <span className={cn("icon-hit grid size-9 place-items-center rounded-full", pressed && "ring-2 ring-paper")}>{children}</span>
    </button>
  );
}

function probeVideo(url: string) {
  return new Promise<number>((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    const timer = window.setTimeout(() => reject(new Error("timeout")), 8000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const duration = video.duration;
      if (!Number.isFinite(duration) || duration > CHUNK_SECONDS * 60) reject(new Error("long"));
      else resolve(duration);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("read"));
    };
    video.src = url;
  });
}
