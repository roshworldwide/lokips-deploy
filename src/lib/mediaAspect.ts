/**
 * Media aspect classification — the one place the "Fit, don't crop" rule lives.
 * ----------------------------------------------------------------------------
 * Product spec: "Lokips — Media format (video and image posts)", 1 Oct 2026.
 *
 * The rule in one line: `aspect = width / height`, and the player, the image
 * viewer and the feed card all use `object-fit: contain` unless the file is
 * vertical AND the frame it sits in is already vertical. A horizontal file is
 * never cover-cropped — that is precisely what was cutting the forehead off
 * 16:9 talking-head clips inside the 9:16 reels player.
 *
 * Why this is a module rather than three inline ternaries: the same two
 * thresholds have to agree across the reels player, the feed card, the detail
 * modal and the composer preview. They had already drifted — the same clip was
 * letterboxed on one surface and cropped on another. iOS
 * (`ios/LokipsiOS/Core/MediaAspect.swift`) and Android
 * (`core/common/MediaAspect.kt`) carry deliberate ports of these constants;
 * the three must change together or the clients disagree about the same file.
 *
 * Note this module never *rejects* anything. The spec is explicit that a file
 * is not refused for having a "wrong" ratio, so every entry point degrades to
 * `null` / a safe default rather than throwing.
 */

/** `aspect <= 0.7` is treated as 9:16 vertical. */
export const VERTICAL_MAX_ASPECT = 0.7;

/** `aspect >= 1.2` is treated as 16:9 horizontal. */
export const HORIZONTAL_MIN_ASPECT = 1.2;

/**
 * How tall and how wide a feed card is allowed to get, regardless of the file.
 *
 * The spec says the card takes "the file ratio", which is right for anything a
 * phone camera produces but not for the long tail — a 1:4 panorama screenshot
 * would otherwise render a card four viewports tall that nobody can scroll
 * past. Clamping keeps the card honest about shape (tall stays tall, wide stays
 * wide) while bounding the extreme. Inside the clamp the ratio is exact.
 */
export const FEED_CARD_MIN_ASPECT = 9 / 16;
export const FEED_CARD_MAX_ASPECT = 16 / 9;

export type MediaShape = 'vertical' | 'square' | 'horizontal';

/**
 * The frame the media is being placed into.
 *
 * - `vertical` — a frame that is tall no matter what the file is: the
 *   full-screen reels player. This is the only place `cover` is ever allowed.
 * - `natural` — a frame already sized to the media's own ratio (a feed card
 *   laid out by {@link feedCardAspect}). `contain` in a matched frame reads as
 *   full bleed, because there is no leftover area to letterbox.
 */
export type FrameKind = 'vertical' | 'natural';

/** `true` for a usable, finite, positive dimension pair. */
function usable(width: number | null | undefined, height: number | null | undefined): boolean {
  return (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  );
}

/** Classify a known aspect. Boundaries are inclusive on the outer edges. */
export function classifyAspect(aspect: number): MediaShape {
  if (!Number.isFinite(aspect) || aspect <= 0) return 'square';
  if (aspect <= VERTICAL_MAX_ASPECT) return 'vertical';
  if (aspect >= HORIZONTAL_MIN_ASPECT) return 'horizontal';
  return 'square';
}

/**
 * Measure a width/height pair. Returns `null` when the dimensions aren't known
 * yet — callers render the default (Fit) until then rather than guessing a
 * shape and snapping once metadata arrives.
 */
export function measureAspect(
  width: number | null | undefined,
  height: number | null | undefined,
): { aspect: number; shape: MediaShape } | null {
  if (!usable(width, height)) return null;
  const aspect = (width as number) / (height as number);
  return { aspect, shape: classifyAspect(aspect) };
}

/**
 * The CSS `object-fit` for this file in this frame.
 *
 * `cover` is reachable only for a vertical file in a vertical frame, which is
 * the one case where filling the frame cannot crop anything meaningful. Every
 * other combination contains, so faces survive.
 */
export function objectFitFor(
  shape: MediaShape | null,
  frame: FrameKind,
): 'contain' | 'cover' {
  if (frame === 'vertical' && shape === 'vertical') return 'cover';
  return 'contain';
}

/**
 * The aspect ratio a feed card should adopt for this media, clamped to
 * {@link FEED_CARD_MIN_ASPECT}..{@link FEED_CARD_MAX_ASPECT}.
 *
 * Returns `null` when the media hasn't reported its size yet, so the caller can
 * leave the card unconstrained instead of committing to a shape it will have to
 * undo.
 */
export function feedCardAspect(
  width: number | null | undefined,
  height: number | null | undefined,
): number | null {
  const measured = measureAspect(width, height);
  if (!measured) return null;
  return Math.min(Math.max(measured.aspect, FEED_CARD_MIN_ASPECT), FEED_CARD_MAX_ASPECT);
}

/** Intrinsic aspect of a loaded `<video>`, or `null` before metadata arrives. */
export function aspectFromVideo(el: HTMLVideoElement | null | undefined): number | null {
  if (!el) return null;
  const measured = measureAspect(el.videoWidth, el.videoHeight);
  return measured?.aspect ?? null;
}

/** Intrinsic aspect of a loaded `<img>`, or `null` before it decodes. */
export function aspectFromImage(el: HTMLImageElement | null | undefined): number | null {
  if (!el) return null;
  const measured = measureAspect(el.naturalWidth, el.naturalHeight);
  return measured?.aspect ?? null;
}
