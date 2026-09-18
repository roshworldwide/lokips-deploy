import { track } from './analytics';

const started = new Set<string>();
const watched3s = new Set<string>();
const completed = new Set<string>();

const COMPLETION_FRACTION = 0.95;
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

export function __resetVideoEvents(): void {
  started.clear();
  watched3s.clear();
  completed.clear();
}
