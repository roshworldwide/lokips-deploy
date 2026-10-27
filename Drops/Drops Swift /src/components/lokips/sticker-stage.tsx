import { useRef, useState } from "react";
import { MapPin, X } from "lucide-react";
import { storyColor, textLook, type DropSticker, type GraphicId } from "@/lib/drops/sticker-model";
import { cn } from "@/lib/cn";

export function StickerStage({
  stickers,
  onChange,
  onEdit,
  interactive = false,
}: {
  stickers: DropSticker[];
  onChange?: (next: DropSticker[]) => void;
  onEdit?: (sticker: Extract<DropSticker, { type: "text" }>) => void;
  interactive?: boolean;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const binRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<string | null>(null);
  const overRef = useRef(false);
  const [drag, setDrag] = useState<{ id: string; over: boolean } | null>(null);

  const patch = (id: string, geom: Partial<Pick<DropSticker, "x" | "y" | "scale" | "rotation">>) => {
    onChange?.(stickers.map((sticker) => (sticker.id === id ? { ...sticker, ...geom } : sticker)));
  };

  return (
    <div
      ref={stageRef}
      className={cn("absolute inset-0 z-10", interactive ? "" : "pointer-events-none")}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) setDrag(null);
      }}
    >
      {stickers.map((sticker) => {
        const active = interactive && drag?.id === sticker.id;
        return (
          <div
            key={sticker.id}
            className={cn("absolute touch-none", active && "z-20")}
            style={{
              left: `${sticker.x}%`,
              top: `${sticker.y}%`,
              transform: `translate(-50%, -50%) rotate(${sticker.rotation}deg) scale(${sticker.scale})`,
            }}
          >
            <div
              className="relative"
              onPointerDown={(event) => {
                if (!interactive || !stageRef.current) return;
                if (gestureRef.current === sticker.id) return;
                event.stopPropagation();
                gestureRef.current = sticker.id;
                overRef.current = false;
                const stage = stageRef.current;
                const live = { x: sticker.x, y: sticker.y, scale: sticker.scale, rotation: sticker.rotation };
                const origin = { x: sticker.x, y: sticker.y, px: event.clientX, py: event.clientY };
                const points = new Map<number, { x: number; y: number }>([[event.pointerId, { x: event.clientX, y: event.clientY }]]);
                let moved = false;
                let pinch: { dist: number; angle: number; scale: number; rotation: number } | null = null;
                event.currentTarget.setPointerCapture(event.pointerId);
                const measure = () => {
                  const [a, b] = [...points.values()];
                  return {
                    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
                    angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
                  };
                };
                const hitBin = (x: number, y: number) => {
                  const bin = binRef.current?.getBoundingClientRect();
                  if (!bin) return false;
                  return x >= bin.left && x <= bin.right && y >= bin.top && y <= bin.bottom;
                };
                const move = (next: PointerEvent) => {
                  if (!points.has(next.pointerId)) return;
                  points.set(next.pointerId, { x: next.clientX, y: next.clientY });
                  if (points.size >= 2) {
                    const now = measure();
                    if (!pinch) pinch = { ...now, scale: live.scale, rotation: live.rotation };
                    moved = true;
                    live.scale = Math.min(2.6, Math.max(0.45, pinch.scale * (now.dist / pinch.dist)));
                    live.rotation = Math.round(pinch.rotation + (now.angle - pinch.angle));
                    patch(sticker.id, { ...live });
                    return;
                  }
                  if (Math.hypot(next.clientX - origin.px, next.clientY - origin.py) > 8) moved = true;
                  if (!moved) return;
                  const rect = stage.getBoundingClientRect();
                  live.x = Math.min(96, Math.max(4, origin.x + ((next.clientX - origin.px) / rect.width) * 100));
                  live.y = Math.min(96, Math.max(4, origin.y + ((next.clientY - origin.py) / rect.height) * 100));
                  const over = hitBin(next.clientX, next.clientY);
                  overRef.current = over;
                  setDrag((current) => (current?.id === sticker.id && current.over === over ? current : { id: sticker.id, over }));
                  patch(sticker.id, { ...live });
                };
                const down = (next: PointerEvent) => {
                  points.set(next.pointerId, { x: next.clientX, y: next.clientY });
                  if (points.size === 2) pinch = null;
                };
                const up = (next: PointerEvent) => {
                  points.delete(next.pointerId);
                  pinch = null;
                  if (points.size > 0) return;
                  gestureRef.current = null;
                  window.removeEventListener("pointermove", move);
                  window.removeEventListener("pointerdown", down);
                  window.removeEventListener("pointerup", up);
                  const drop = overRef.current || hitBin(next.clientX, next.clientY);
                  overRef.current = false;
                  setDrag(null);
                  if (drop && moved) {
                    onChange?.(stickers.filter((item) => item.id !== sticker.id));
                    return;
                  }
                  if (!moved && sticker.type === "text") onEdit?.(sticker);
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerdown", down);
                window.addEventListener("pointerup", up);
              }}
            >
              <StickerFace sticker={sticker} />
            </div>
          </div>
        );
      })}
      {drag ? (
        <div
          ref={binRef}
          className={cn(
            "pointer-events-none absolute right-5 bottom-28 z-30 grid size-14 place-items-center rounded-full text-paper transition-transform",
            drag.over ? "scale-110 bg-pink" : "bg-ink/75",
          )}
        >
          <X className="size-6" />
        </div>
      ) : null}
    </div>
  );
}

export function StickerFace({ sticker }: { sticker: DropSticker }) {
  if (sticker.type === "gif") return <img src={sticker.src} alt="" className="h-28 w-28 rounded-md object-cover" draggable={false} />;
  if (sticker.type === "emoji") return <span className="text-5xl leading-none">{sticker.emoji}</span>;
  if (sticker.type === "graphic") return <Graphic id={sticker.graphic} />;
  if (sticker.type === "text") return <TextFace sticker={sticker} />;
  if (sticker.type === "poll") {
    return (
      <div className="w-52 rounded-lg bg-paper p-3 text-ink shadow-sheet">
        <p className="text-sm font-semibold">{sticker.question}</p>
        <ul className="mt-2 flex flex-col gap-1.5">
          {sticker.options.map((option) => (
            <li key={option} className="rounded-full bg-blue-soft px-3 py-1.5 text-xs font-medium text-blue">
              {option}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (sticker.type === "time") {
    return <span className="rounded-full bg-paper px-3 py-1.5 text-sm font-semibold text-ink">{sticker.label}</span>;
  }
  if (sticker.type === "hashtag") {
    return <span className="rounded-full bg-blue px-3 py-1.5 text-sm font-semibold text-paper">#{sticker.tag}</span>;
  }
  if (sticker.type === "location") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-paper px-3 py-1.5 text-sm font-semibold text-ink">
        <MapPin className="size-3.5 text-blue" />
        {sticker.name}
      </span>
    );
  }
  if (sticker.type === "mention") {
    return <span className="rounded-full bg-paper px-3 py-1.5 text-sm font-semibold text-ink">@{sticker.handle}</span>;
  }
  return (
    <span className="inline-flex max-w-52 flex-col rounded-lg bg-paper px-3 py-2 text-ink shadow-sheet">
      <span className="text-xs font-semibold text-blue">Link</span>
      <span className="truncate text-sm font-medium">{sticker.label}</span>
    </span>
  );
}

function TextFace({ sticker }: { sticker: Extract<DropSticker, { type: "text" }> }) {
  const look = textLook(sticker);
  const ink = look.ground === "paper" ? "ink" : look.ground === "ink" ? "paper" : look.color;
  const motionClass =
    look.motion === "fade" ? "text-fade" : look.motion === "pop" ? "text-pop" : look.motion === "rise" ? "text-rise" : look.motion === "flicker" ? "text-flicker" : look.motion === "pulse" ? "text-pulse" : "";
  const letters = look.motion === "type" || look.motion === "wave";
  return (
    <p className={cn("max-w-64 leading-tight", look.align === "left" ? "text-left" : look.align === "right" ? "text-right" : "text-center")}>
      <span
        className={cn("whitespace-pre-wrap", `font-${look.font}`, look.outline && "sticker-outline", motionClass)}
        style={{
          display: "inline",
          fontSize: look.size,
          lineHeight: 1.35,
          color: storyColor(ink),
          background: look.ground === "paper" ? "var(--color-paper)" : look.ground === "ink" ? "var(--color-ink)" : "transparent",
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
          padding: look.ground === "none" ? 0 : "0.06em 0.28em",
          borderRadius: "0.2em",
          textShadow: look.glow ? `0 0 12px ${storyColor(look.color)}` : look.shadow ? "0 2px 8px rgb(12 20 36 / 0.45)" : undefined,
        }}
      >
        {letters
          ? sticker.text.split("").map((char, index) => (
              <span
                key={`${char}-${index}`}
                className={look.motion === "wave" ? "text-wave-char" : "text-type-char"}
                style={{ animationDelay: `${index * 0.05}s` }}
              >
                {char === " " ? "\u00a0" : char}
              </span>
            ))
          : sticker.text}
      </span>
    </p>
  );
}

export function Graphic({ id }: { id: GraphicId }) {
  if (id === "india") {
    return (
      <span className="grid h-24 w-24 place-items-center rounded-full border-4 border-blue bg-paper text-center text-xs font-semibold text-blue">
        Made in
        <br />
        India
      </span>
    );
  }
  if (id === "ai") {
    return <span className="grid h-20 w-24 place-items-center rounded-md bg-ink text-lg font-semibold text-paper">AI</span>;
  }
  if (id === "code") {
    return <span className="grid h-16 w-24 place-items-center rounded-md bg-blue text-lg font-semibold text-paper">{"</>"}</span>;
  }
  if (id === "neural") {
    return (
      <svg viewBox="0 0 80 80" className="h-20 w-20" aria-hidden="true">
        <circle cx="20" cy="24" r="6" className="fill-blue" />
        <circle cx="20" cy="56" r="6" className="fill-blue" />
        <circle cx="60" cy="40" r="7" className="fill-pink" />
        <path d="M26 24 L53 38 M26 56 L53 42" className="stroke-ink" strokeWidth="2" fill="none" />
      </svg>
    );
  }
  if (id === "lol") {
    return <span className="grid h-20 w-20 place-items-center rounded-full bg-pink text-sm font-semibold text-paper">LOL</span>;
  }
  if (id === "mood") {
    return <span className="grid h-20 w-20 place-items-center rounded-full bg-blue text-sm font-semibold text-paper">MOOD</span>;
  }
  if (id === "arrow") {
    return (
      <svg viewBox="0 0 80 48" className="h-12 w-20" aria-hidden="true">
        <path d="M4 24 H58 M46 10 L68 24 L46 38" className="stroke-paper" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (id === "frame") {
    return <span className="block h-24 w-20 rounded-md border-4 border-paper" />;
  }
  if (id === "star") {
    return (
      <svg viewBox="0 0 64 64" className="h-16 w-16" aria-hidden="true">
        <path d="M32 6 L39 26 H60 L43 38 L49 58 L32 46 L15 58 L21 38 L4 26 H25 Z" className="fill-blue" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 80" className="h-20 w-20" aria-hidden="true">
      <path d="M40 6 L46 30 L70 18 L52 40 L74 52 L48 50 L58 74 L40 54 L22 74 L32 50 L6 52 L28 40 L10 18 L34 30 Z" className="fill-pink" />
    </svg>
  );
}
