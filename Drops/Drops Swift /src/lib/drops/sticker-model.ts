export type StickerGeom = {
  id: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

export type GraphicId = "india" | "ai" | "code" | "neural" | "lol" | "mood" | "arrow" | "frame" | "star" | "burst";
export type StoryFont =
  | "modern"
  | "classic"
  | "signature"
  | "typewriter"
  | "strong"
  | "neon"
  | "editor"
  | "poster"
  | "bubble"
  | "deco"
  | "squeeze";
export type StoryColor = "paper" | "ink" | "blue" | "pink" | "silver";
export type TextAlign = "left" | "center" | "right";
export type TextGround = "none" | "paper" | "ink";
export type TextMotion = "none" | "type" | "fade" | "pop" | "rise" | "flicker" | "pulse" | "wave";

export type DropSticker = StickerGeom &
  (
    | { type: "gif"; src: string; title: string }
    | { type: "poll"; question: string; options: string[] }
    | { type: "time"; label: string }
    | { type: "hashtag"; tag: string }
    | { type: "location"; name: string }
    | { type: "mention"; handle: string; name: string }
    | { type: "link"; href: string; label: string }
    | { type: "graphic"; graphic: GraphicId }
    | {
        type: "text";
        text: string;
        font: StoryFont | "sans" | "serif" | "mono";
        tone?: "paper" | "ink" | "blue" | "pink";
        fill?: "none" | "solid" | "outline";
        color?: StoryColor;
        align?: TextAlign;
        ground?: TextGround;
        outline?: boolean;
        shadow?: boolean;
        glow?: boolean;
        motion?: TextMotion;
        size?: number;
      }
    | { type: "emoji"; emoji: string }
  );

export type GifHit = { id: string; title: string; src: string; tags: string[] };

export type HandleHit = {
  id: string;
  name: string;
  handle: string;
  avatar: string;
  tier: "following" | "follower" | "other";
};

export const MOCK_GIFS: GifHit[] = [
  "ok",
  "lol",
  "wow",
  "hi",
  "bye",
  "yes",
  "no",
  "nah",
  "omg",
  "bruh",
  "mood",
  "same",
  "wait",
  "wild",
  "slay",
  "peak",
  "ship",
  "lessgo",
].map((name) => ({
  id: name,
  title: name.toUpperCase(),
  src: `/media/gifs/${name}.gif`,
  tags: [name],
}));

export const GRAPHICS: { id: GraphicId; name: string }[] = [
  { id: "india", name: "Made in India" },
  { id: "ai", name: "AI" },
  { id: "code", name: "Code" },
  { id: "neural", name: "Neural" },
  { id: "lol", name: "LOL" },
  { id: "mood", name: "Mood" },
  { id: "arrow", name: "Arrow" },
  { id: "frame", name: "Frame" },
  { id: "star", name: "Star" },
  { id: "burst", name: "Burst" },
];

export const EMOJIS = ["😀", "😂", "🔥", "❤️", "👏", "🙌", "✨", "💯", "😮", "😭", "🙏", "💙"];

const HASHTAGS = ["lokips", "mumbai", "drops", "cricket", "startup", "india", "today", "work"];

const LOCATIONS = ["Mumbai", "Bandra", "Worli", "Pune", "Bengaluru", "Delhi", "Kalaburagi"];

const HANDLES: HandleHit[] = [];

export function filterHashtags(query: string) {
  const q = query.replace(/^#/, "").trim().toLowerCase();
  if (!q) return HASHTAGS;
  return HASHTAGS.filter((tag) => tag.includes(q));
}

export function filterLocations(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return LOCATIONS;
  return LOCATIONS.filter((place) => place.toLowerCase().includes(q));
}

export function filterHandles(query: string) {
  const q = query.replace(/^@/, "").trim().toLowerCase();
  const list = q ? HANDLES.filter((person) => person.name.toLowerCase().includes(q) || person.handle.includes(q)) : HANDLES;
  const rank = { following: 0, follower: 1, other: 2 };
  return [...list].sort((a, b) => rank[a.tier] - rank[b.tier]);
}

export async function searchGifs(query: string) {
  const key = import.meta.env.VITE_TENOR_KEY as string | undefined;
  if (key) {
    try {
      const url = new URL("https://tenor.googleapis.com/v2/search");
      url.searchParams.set("key", key);
      url.searchParams.set("client_key", "lokips");
      url.searchParams.set("limit", "16");
      url.searchParams.set("media_filter", "gif,tinygif");
      if (query.trim()) url.searchParams.set("q", query.trim());
      else url.pathname = "/v2/featured";
      const response = await fetch(url);
      if (response.ok) {
        const body = (await response.json()) as {
          results?: { id: string; title?: string; media_formats?: { gif?: { url: string }; tinygif?: { url: string } } }[];
        };
        const hits: GifHit[] = [];
        for (const item of body.results ?? []) {
          const src = item.media_formats?.tinygif?.url ?? item.media_formats?.gif?.url;
          if (!src) continue;
          hits.push({ id: item.id, title: item.title || "GIF", src, tags: [] });
        }
        if (hits.length > 0) return hits;
      }
    } catch {
      /* mock library */
    }
  }
  const q = query.trim().toLowerCase();
  if (!q) return MOCK_GIFS;
  return MOCK_GIFS.filter((gif) => gif.title.toLowerCase().includes(q) || gif.tags.some((tag) => tag.includes(q)));
}

type WithoutGeom<T> = T extends unknown ? Omit<T, "id" | "x" | "y" | "scale" | "rotation"> : never;
export type StickerDraft = WithoutGeom<DropSticker>;

export function stickerOrigin(partial: StickerDraft): DropSticker {
  return { id: crypto.randomUUID(), x: 50, y: 44, scale: 1, rotation: 0, ...partial } as DropSticker;
}

export const STORY_FONTS: { id: StoryFont; name: string }[] = [
  { id: "modern", name: "Modern" },
  { id: "classic", name: "Classic" },
  { id: "signature", name: "Signature" },
  { id: "typewriter", name: "Typewriter" },
  { id: "strong", name: "Strong" },
  { id: "neon", name: "Neon" },
  { id: "editor", name: "Editor" },
  { id: "poster", name: "Poster" },
  { id: "bubble", name: "Bubble" },
  { id: "deco", name: "Deco" },
  { id: "squeeze", name: "Squeeze" },
];

export const STORY_COLORS: StoryColor[] = ["paper", "ink", "blue", "pink", "silver"];

export const TEXT_MOTIONS: { id: TextMotion; name: string }[] = [
  { id: "none", name: "Still" },
  { id: "type", name: "Type" },
  { id: "fade", name: "Fade" },
  { id: "pop", name: "Pop" },
  { id: "rise", name: "Rise" },
  { id: "flicker", name: "Flicker" },
  { id: "pulse", name: "Pulse" },
  { id: "wave", name: "Wave" },
];

const STORY_COLOR_VAR: Record<StoryColor, string> = {
  paper: "var(--color-paper)",
  ink: "var(--color-ink)",
  blue: "var(--color-blue)",
  pink: "var(--color-pink)",
  silver: "var(--color-silver)",
};

const STORY_FONT_IDS = new Set<string>(STORY_FONTS.map((font) => font.id));

export type TextLook = {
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

function readGround(sticker: Extract<DropSticker, { type: "text" }>): TextGround {
  const ground = sticker.ground as string | undefined;
  if (ground === "none" || ground === "paper" || ground === "ink") return ground;
  if (ground === "solid" || ground === "soft" || ground === "pill" || sticker.fill === "solid") {
    const tone = sticker.color ?? sticker.tone;
    return tone === "ink" ? "ink" : "paper";
  }
  return "none";
}

export function textLook(sticker: Extract<DropSticker, { type: "text" }>): TextLook {
  const font: StoryFont = STORY_FONT_IDS.has(sticker.font)
    ? (sticker.font as StoryFont)
    : sticker.font === "serif"
      ? "editor"
      : sticker.font === "mono"
        ? "typewriter"
        : "modern";
  const color: StoryColor =
    sticker.color ?? (sticker.tone === "ink" ? "ink" : sticker.tone === "blue" ? "blue" : sticker.tone === "pink" ? "pink" : "paper");
  return {
    font,
    color,
    align: sticker.align ?? "center",
    ground: readGround(sticker),
    outline: sticker.outline ?? sticker.fill === "outline",
    shadow: Boolean(sticker.shadow),
    glow: sticker.glow ?? font === "neon",
    motion: sticker.motion ?? "none",
    size: sticker.size ?? 32,
  };
}

export function storyColor(color: StoryColor) {
  return STORY_COLOR_VAR[color];
}

export function contrastColor(color: StoryColor): StoryColor {
  return color === "paper" || color === "silver" ? "ink" : "paper";
}
