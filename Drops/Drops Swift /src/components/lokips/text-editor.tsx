import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, Sparkles } from "lucide-react";
import {
  STORY_COLORS,
  STORY_FONTS,
  storyColor,
  textLook,
  type DropSticker,
  type StoryColor,
  type StoryFont,
  type StickerDraft,
  type TextAlign,
  type TextGround,
  type TextMotion,
} from "@/lib/drops/sticker-model";
import { cn } from "@/lib/cn";
const LOOKS: { id: string; name: string; outline: boolean; shadow: boolean; glow: boolean; motion: TextMotion }[] = [
  { id: "clean", name: "Clean", outline: false, shadow: false, glow: false, motion: "none" },
  { id: "stroke", name: "Stroke", outline: true, shadow: false, glow: false, motion: "none" },
  { id: "shadow", name: "Shadow", outline: false, shadow: true, glow: false, motion: "none" },
  { id: "neon", name: "Neon", outline: false, shadow: false, glow: true, motion: "none" },
  { id: "fade", name: "Fade", outline: false, shadow: false, glow: false, motion: "fade" },
  { id: "pop", name: "Pop", outline: false, shadow: false, glow: false, motion: "pop" },
  { id: "rise", name: "Rise", outline: false, shadow: false, glow: false, motion: "rise" },
  { id: "flicker", name: "Flicker", outline: false, shadow: false, glow: false, motion: "flicker" },
  { id: "pulse", name: "Pulse", outline: false, shadow: false, glow: false, motion: "pulse" },
  { id: "wave", name: "Wave", outline: false, shadow: false, glow: false, motion: "wave" },
  { id: "type", name: "Type", outline: false, shadow: false, glow: false, motion: "type" },
];

function motionClass(motion: TextMotion) {
  if (motion === "fade" || motion === "type") return "text-fade";
  if (motion === "pop") return "text-pop";
  if (motion === "rise") return "text-rise";
  if (motion === "flicker") return "text-flicker";
  if (motion === "pulse") return "text-pulse";
  if (motion === "wave") return "text-wave-line";
  return "";
}

export function TextEditor({
  draft,
  onCommit,
  onClose,
}: {
  draft: Extract<DropSticker, { type: "text" }> | null;
  onCommit: (sticker: StickerDraft) => void;
  onClose: () => void;
}) {
  const look = draft ? textLook(draft) : null;
  const [text, setText] = useState(draft?.text ?? "");
  const [font, setFont] = useState<StoryFont>(look?.font ?? "modern");
  const [color, setColor] = useState<StoryColor>(look?.color ?? "paper");
  const [align, setAlign] = useState<TextAlign>(look?.align ?? "center");
  const [ground, setGround] = useState<TextGround>(look?.ground ?? "none");
  const [outline, setOutline] = useState(look?.outline ?? false);
  const [shadow, setShadow] = useState(look?.shadow ?? false);
  const [glow, setGlow] = useState(look?.glow ?? false);
  const [motion, setMotion] = useState<TextMotion>(look?.motion ?? "none");
  const [size, setSize] = useState(look?.size ?? 32);
  const [drawer, setDrawer] = useState<"color" | "effects" | null>(null);
  const [past, setPast] = useState<string[]>([]);
  const field = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const keyboard = usePinnedKeyboard();

  useLayoutEffect(() => {
    const node = field.current;
    if (node && node.textContent !== (draft?.text ?? "")) node.textContent = draft?.text ?? "";
    node?.focus({ preventScroll: true });
    document.getElementById("lokips-key")?.remove();
    const keep = (event: FocusEvent) => {
      if (closing.current) return;
      const next = event.relatedTarget;
      if (next instanceof HTMLElement && next.closest("[data-done]")) return;
      node?.focus({ preventScroll: true });
    };
    node?.addEventListener("blur", keep);
    return () => node?.removeEventListener("blur", keep);
  }, [draft?.id]);

  const remember = () => {
    setPast((current) => [...current.slice(-12), JSON.stringify({ text, font, color, align, ground, outline, shadow, glow, motion, size })]);
  };

  const undo = () => {
    const previous = past.at(-1);
    if (!previous) return;
    const parsed = JSON.parse(previous) as {
      text: string;
      font: StoryFont;
      color: StoryColor;
      align: TextAlign;
      ground: TextGround;
      outline: boolean;
      shadow: boolean;
      glow: boolean;
      motion: TextMotion;
      size: number;
    };
    setPast((current) => current.slice(0, -1));
    setText(parsed.text);
    setFont(parsed.font);
    setColor(parsed.color);
    setAlign(parsed.align);
    setGround(parsed.ground);
    setOutline(parsed.outline);
    setShadow(parsed.shadow);
    setGlow(parsed.glow);
    setMotion(parsed.motion);
    setSize(parsed.size);
    if (field.current) field.current.textContent = parsed.text;
  };

  const ink: StoryColor = ground === "paper" ? "ink" : ground === "ink" ? "paper" : color;
  const backed = ground !== "none" && text.trim().length > 0;
  const stroke = ink === "ink" ? "paper" : "ink";
  const activeLook = LOOKS.find((look) => look.outline === outline && look.shadow === shadow && look.glow === glow && look.motion === motion)?.id ?? "clean";
  const sample = text.trim().slice(0, 8) || "Aa";
  const Align = align === "left" ? AlignLeft : align === "right" ? AlignRight : AlignCenter;

  const finish = () => {
    closing.current = true;
    if (!text.trim()) {
      onClose();
      return;
    }
    onCommit({
      type: "text",
      text: text.trim(),
      font,
      color,
      align,
      ground,
      outline,
      shadow,
      glow: glow || font === "neon",
      motion,
      size,
      tone: color === "silver" ? "paper" : color,
      fill: ground === "none" ? (outline ? "outline" : "none") : "solid",
    });
  };

  return (
    <div
      className="absolute inset-x-0 z-40 flex flex-col bg-ink/45 text-paper"
      style={{ top: keyboard.top, bottom: keyboard.bottom }}
      onPointerDown={holdTyping}
      onMouseDown={holdTyping}
    >
      <div className="flex items-center justify-between px-4 pt-3 safe-pt">
        <button type="button" className="h-11 px-1 text-sm font-semibold text-paper disabled:opacity-40" disabled={past.length === 0} onClick={undo}>
          Undo
        </button>
        <button type="button" data-done="true" className="h-11 px-1 text-sm font-semibold text-paper" onClick={finish}>
          Done
        </button>
      </div>
      <div className={cn("relative min-h-0 flex-1 px-14 pt-16", align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center")}>
        <SizeRail
          value={size}
          onChange={(next, commit) => {
            if (commit) remember();
            setSize(next);
          }}
        />
        <div className="relative inline-block max-w-full align-top" style={{ textAlign: align }}>
          {!text ? (
            <p className="pointer-events-none text-paper/55" style={{ fontSize: size }}>
              Add text
              <span className="story-caret" />
            </p>
          ) : null}
          <div
            ref={field}
            contentEditable
            role="textbox"
            aria-label="Drop text"
            suppressContentEditableWarning
            className={cn("outline-none", `font-${font}`, !text && "absolute inset-0", text && motionClass(motion))}
            style={{
              display: text ? "inline" : "block",
              maxWidth: "100%",
              fontSize: size,
              lineHeight: 1.35,
              color: text ? storyColor(ink) : "transparent",
              caretColor: text ? storyColor(ink) : "transparent",
              WebkitTextFillColor: text ? storyColor(ink) : "transparent",
              background: !backed ? "transparent" : ground === "paper" ? "var(--color-paper)" : "var(--color-ink)",
              boxDecorationBreak: "clone",
              WebkitBoxDecorationBreak: "clone",
              padding: backed ? "0.06em 0.28em" : 0,
              borderRadius: "0.2em",
              WebkitTextStroke: outline ? `1.5px ${storyColor(stroke)}` : undefined,
              textShadow: glow ? `0 0 16px ${storyColor(color)}` : shadow ? "0 3px 10px rgb(12 20 36 / 0.55)" : undefined,
            }}
            onInput={(event) => setText(event.currentTarget.innerText.replace(/\n$/, ""))}
          />
        </div>
      </div>
      {drawer === "color" ? (
        <div className="flex justify-center gap-3 px-4 pb-3">
          {STORY_COLORS.map((item) => (
            <button
              key={item}
              type="button"
              aria-label={item}
              className={cn("size-9 rounded-full ring-2 ring-transparent", color === item && "ring-paper")}
              style={{ background: storyColor(item) }}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                remember();
                setColor(item);
              }}
            />
          ))}
        </div>
      ) : null}
      {drawer === "effects" ? (
        <div className="shrink-0 px-3 pb-2">
          <div className="rounded-2xl bg-ink/80 px-3 pt-3 pb-2 ring-1 ring-paper/15">
            <p className="px-1 text-[10px] font-semibold tracking-[0.18em] text-paper/60 uppercase">Effects</p>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {LOOKS.map((look) => {
                const on = activeLook === look.id;
                return (
                  <button
                    key={look.id}
                    type="button"
                    aria-pressed={on}
                    className="w-16 shrink-0"
                    onPointerDown={(event) => {
                      event.preventDefault();
                      remember();
                      setOutline(look.outline);
                      setShadow(look.shadow);
                      setGlow(look.glow);
                      setMotion(look.motion);
                    }}
                  >
                    <span className={cn("grid h-16 place-items-center overflow-hidden rounded-2xl bg-stage ring-1 ring-paper/15", on && "ring-2 ring-paper")}>
                      <span
                        className={cn("max-w-14 truncate px-1 text-lg leading-none font-semibold", `font-${font}`, motionClass(look.motion))}
                        style={{
                          color: storyColor(ink),
                          WebkitTextStroke: look.outline ? `1px ${storyColor(stroke)}` : undefined,
                          textShadow: look.glow ? `0 0 10px ${storyColor(color)}` : look.shadow ? "0 2px 6px rgb(12 20 36 / 0.6)" : undefined,
                        }}
                      >
                        {sample}
                      </span>
                    </span>
                    <span className={cn("mt-1 block text-center text-[10px] font-medium", on ? "text-paper" : "text-paper/60")}>{look.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
      <div className="flex gap-2 overflow-x-auto px-4 pb-2">
        {STORY_FONTS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cn("h-10 shrink-0 rounded-md px-3 text-base", `font-${item.id}`, font === item.id ? "bg-paper text-ink" : "text-paper")}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              remember();
              setFont(item.id);
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
      <div className="mx-3 mb-3 flex h-14 shrink-0 items-center justify-between rounded-full bg-ink/70 px-2">
        <ToolMark label="Fonts" pressed onClick={() => setDrawer(null)}>
          <span className="text-sm font-semibold">Aa</span>
        </ToolMark>
        <ToolMark label="Color" pressed={drawer === "color"} onClick={() => setDrawer((value) => (value === "color" ? null : "color"))}>
          <span className="size-6 rounded-full" style={{ background: "conic-gradient(var(--color-pink), var(--color-blue), var(--color-paper), var(--color-pink))" }} />
        </ToolMark>
        <ToolMark
          label="Background"
          pressed={ground !== "none"}
          onClick={() => {
            remember();
            setGround((value) => (value === "none" ? "paper" : value === "paper" ? "ink" : "none"));
          }}
        >
          <span className={cn("size-6 rounded-full border-2 border-paper", ground === "paper" && "bg-paper", ground === "ink" && "bg-ink")} />
        </ToolMark>
        <ToolMark
          label="Alignment"
          pressed={align !== "center"}
          onClick={() => {
            remember();
            setAlign((value) => (value === "left" ? "center" : value === "center" ? "right" : "left"));
          }}
        >
          <Align className="size-5" />
        </ToolMark>
        <ToolMark label="Effects" pressed={drawer === "effects"} onClick={() => setDrawer((value) => (value === "effects" ? null : "effects"))}>
          <Sparkles className="size-5" />
        </ToolMark>
      </div>
    </div>
  );
}

function SizeRail({ value, onChange }: { value: number; onChange: (next: number, commit: boolean) => void }) {
  const rail = useRef<HTMLDivElement>(null);
  const read = (clientY: number) => {
    const rect = rail.current?.getBoundingClientRect();
    if (!rect) return value;
    const ratio = 1 - (clientY - rect.top) / rect.height;
    return Math.round(18 + Math.min(1, Math.max(0, ratio)) * 46);
  };
  return (
    <div
      ref={rail}
      data-keep
      role="slider"
      aria-label="Text size"
      aria-valuemin={18}
      aria-valuemax={64}
      aria-valuenow={value}
      aria-orientation="vertical"
      className="absolute top-2 left-1 z-30 h-48 w-12 touch-none"
      onPointerDown={(event) => {
        event.stopPropagation();
        onChange(read(event.clientY), true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          /* the drag still tracks while the finger is down */
        }
      }}
      onPointerMove={(event) => {
        const holding = event.buttons === 1 || event.currentTarget.hasPointerCapture?.(event.pointerId);
        if (!holding) return;
        onChange(read(event.clientY), false);
      }}
    >
      <span className="absolute top-3 bottom-3 left-1/2 w-1 -translate-x-1/2 rounded-full bg-paper" />
      <span
        className="absolute left-1/2 size-7 -translate-x-1/2 rounded-full border border-ink/10 bg-paper shadow"
        style={{ top: `calc(${((64 - value) / 46) * 100}% - 14px)` }}
      />
    </div>
  );
}

function ToolMark({
  label,
  pressed = false,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      className={cn("grid size-11 place-items-center rounded-full", pressed && "bg-paper/15")}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

function holdTyping(event: { target: EventTarget | null; preventDefault: () => void }) {
  const target = event.target as HTMLElement | null;
  if (target?.closest("[data-done], [aria-label='Drop text']")) return;
  event.preventDefault();
}

export function primeKeyboard() {
  let node = document.getElementById("lokips-key") as HTMLInputElement | null;
  if (!node) {
    node = document.createElement("input");
    node.id = "lokips-key";
    node.setAttribute("aria-hidden", "true");
    node.tabIndex = -1;
    node.style.cssText = "position:fixed;opacity:0;height:0;width:0;bottom:0;left:0;font-size:16px;pointer-events:none";
    document.body.appendChild(node);
  }
  node.focus({ preventScroll: true });
}

function usePinnedKeyboard() {
  const [frame, setFrame] = useState(rememberedFrame);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const pin = () => {
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    let timer = 0;
    const apply = () => {
      const viewport = window.visualViewport;
      if (!viewport) return;
      const next = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      if (next <= 80) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        sessionStorage.setItem("lokips-kb", String(next));
        setFrame({ top: viewport.offsetTop, bottom: next });
      }, 50);
    };
    apply();
    window.addEventListener("scroll", pin);
    window.visualViewport?.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("scroll", apply);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previous;
      window.removeEventListener("scroll", pin);
      window.visualViewport?.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("scroll", apply);
    };
  }, []);
  return frame;
}

function rememberedFrame() {
  const saved = Number(sessionStorage.getItem("lokips-kb") || 0);
  const bottom = saved > 80 && saved < window.innerHeight * 0.72 ? saved : Math.round(window.innerHeight * 0.4);
  return { top: 0, bottom };
}
