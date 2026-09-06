import { track } from './analytics';

/**
 * Turns a stream of playback progress into the spec's playback events, each
 * fired at most once per reel.
 *
 * `onTimeUpdate` fires several times a second, so every one of these would
 * otherwise fire dozens of times per video. `video_watched_3s` is defined in
 * seconds while progress is a fraction, so it needs the duration — three
 * seconds of a 10s clip and of a 10-minute one are very different fractions.
 *
 * Reels loop, which is why completion is latched rather than re-fired on
 * every lap. Mirrors `VideoEventTracker` on iOS.
 */
const started = new Set<string>();
const watched3s = new Set<string>();
const completed = new Set<string>();

const COMPLETION_FRACTION = 0.95; // spec: "Reached end or >= 95%"
const WATCHED_SECONDS = 3;

export function reportVideoProgress(videoId: string, currentTime: number, duration: number): void {
  if (!videoId || !Number.isFinite(duration) || duration <= 0) return;

  if (!started.has(videoId) && currentTime > 0) {
    started.add(videoId);
    track('video_started', { video_id: videoId });
  }
  if (!watched3s.has(videoId) && currentTime >= WATCHED_SECONDS) {
    watched3s.add(videoId);
    track('video_watched_3s', { video_id: videoId });
  }
  if (!completed.has(videoId) && currentTime / duration >= COMPLETION_FRACTION) {
    completed.add(videoId);
    track('video_completed', { video_id: videoId, duration_sec: Math.round(duration) });
  }
}

/** Exposed for tests. */
export function __resetVideoEvents(): void {
  started.clear();
  watched3s.clear();
  completed.clear();
}
