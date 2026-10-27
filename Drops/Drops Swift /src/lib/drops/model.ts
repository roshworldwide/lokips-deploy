import type { DropSticker } from "@/lib/drops/sticker-model";

export const CHUNK_SECONDS = 59;
export const MAX_BYTES = 200 * 1024 * 1024;
export const PHOTO_SECONDS = [15, 30, 45, 60] as const;
export type PhotoSeconds = (typeof PHOTO_SECONDS)[number];

const MIN = 60_000;
const HOUR = 60 * MIN;

export type MediaKind = "photo" | "video";

export type Segment = {
  id: string;
  kind: MediaKind;
  src: string;
  blobKey?: string;
  start: number;
  end: number;
  postedAt?: number;
  agoMs?: number;
  audience?: "public" | "private";
  stickers?: DropSticker[];
  by?: "me";
  eventId?: string;
  authorId?: string;
};

export type Person = {
  id: string;
  name: string;
  avatar: string;
  line: string;
  agoMs: number;
  segments: Segment[];
};

export type Reply = {
  id: string;
  author: string;
  text: string;
  at: number;
};

export type MineMeta = {
  id: string;
  kind: MediaKind;
  blobKey: string;
  start: number;
  end: number;
  postedAt: number;
  audience?: "public" | "private";
  stickers?: DropSticker[];
  by?: "me";
  eventId?: string;
};

export type SeenPerson = {
  id: string;
  name: string;
  avatar: string;
  liked: boolean;
};

export function segmentTime(segment: Segment, now = Date.now()) {
  if (segment.agoMs != null) return now - segment.agoMs;
  return segment.postedAt ?? now;
}

export function formatAgoMs(ms: number) {
  const min = Math.floor(Math.max(0, ms) / MIN);
  if (min < 1) return "Just now";
  if (min < 60) return min === 1 ? "1 minute ago" : `${min} minutes ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr === 1 ? "1 hour ago" : `${hr} hours ago`;
  const day = Math.floor(hr / 24);
  return day === 1 ? "1 day ago" : `${day} days ago`;
}

export function formatAgo(ts: number, now = Date.now()) {
  return formatAgoMs(now - ts);
}

export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const remain = total % 60;
  if (minutes === 0) return `${remain} seconds`;
  if (remain === 0) return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  return `${minutes} min ${remain} sec`;
}

export function formatBytes(bytes: number) {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function splitRange(duration: number): { start: number; end: number }[] {
  if (!Number.isFinite(duration) || duration < 0.2) return [];
  const parts: { start: number; end: number }[] = [];
  let start = 0;
  while (start < duration - 0.05 && parts.length < 60) {
    const end = Math.min(duration, start + CHUNK_SECONDS);
    parts.push({ start, end });
    if (end >= duration - 0.05) break;
    start = end;
  }
  return parts;
}

export function isImageFile(file: File) {
  if (file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name);
}

export function isVideoFile(file: File) {
  if (file.type.startsWith("video/")) return true;
  return /\.(mp4|mov|m4v|webm)$/i.test(file.name);
}

export const PEOPLE: Person[] = [];

export const FOLLOWERS: readonly string[] = [];

export const MINE_SEEN: SeenPerson[] = [];

export type EventDrop = {
  id: string;
  name: string;
  cover: string;
  coverBlobKey?: string;
  location: string;
  hours: number;
  createdAt: number;
  owner: string;
  segments: Segment[];
};

export const EVENTS: EventDrop[] = [];
export const EVENT_HOURS = [12, 18, 24, 36, 48] as const;

export function dropAuthor(segment: Segment): { id: string; name: string; handle: string } | null {
  const id = segment.authorId ?? (segment.by === "me" ? "me" : null);
  if (!id) return null;
  if (id === "me") return { id: "me", name: "You", handle: "you" };
  const person = PEOPLE.find((item) => item.id === id);
  if (!person) return { id, name: id, handle: id };
  return { id, name: person.name, handle: id };
}

export function eventEnds(event: EventDrop) {
  return event.createdAt + event.hours * HOUR;
}

export function eventDropCount(event: EventDrop) {
  const count = event.segments.length;
  return count === 1 ? "1 drop" : `${count} drops`;
}

export function eventAsPerson(event: EventDrop): Person {
  return {
    id: `event:${event.id}`,
    name: event.name,
    avatar: event.cover,
    line: event.location,
    agoMs: Math.max(0, Date.now() - event.createdAt),
    segments: event.segments,
  };
}

export function repliesFor(_segmentId: string, mine?: Reply[]) {
  return mine ?? [];
}
