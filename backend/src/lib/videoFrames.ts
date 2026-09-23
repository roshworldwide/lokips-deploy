/**
 * Video → sampled frames for Grok, via ffmpeg/ffprobe (installed in the
 * runtime image — see Dockerfile). Grok's `/v1/responses` has no confirmed
 * video-input contract (dev guide's `input_video` is unverified against the
 * live API — see webNetworkMedia.ts), so a video is sent as several JPEG
 * frames instead, exactly like a multi-photo message.
 *
 * Sampling rule (Bapu, 2026-09-10 — verbatim):
 *   "Don't take 10-12 from every file. Scale by duration. 1 second → 3-4
 *   frames. 60 seconds → 10-12. Consecutive 30fps frames are duplicates. We
 *   sample moments, not every camera frame." / "10-12 frames are not 1 second
 *   of video. They are 10-12 moments spaced across the full 30 seconds.
 *   Consecutive frames are twins. We sample the timeline, not the first
 *   second. If cuts are too fast, use scene-detect, not more frames."
 *
 * So: the frame COUNT scales with duration (not a flat 10-12 always), the
 * timestamps are spread across the WHOLE clip (midpoint-of-bucket sampling,
 * never clustered at the start), and when cuts are faster than that even
 * spacing would resolve, real scene-change timestamps (ffmpeg's `select`
 * scene filter) replace it rather than just requesting more frames.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { env } from '../env.js';

function run(bin: string, args: string[], timeoutMs = 20_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      // ffmpeg's scene-detect output is on stderr even on success — a non-zero
      // exit is the only real failure signal.
      if (err && !stdout && !stderr.includes('pts_time')) return reject(err);
      resolvePromise({ stdout, stderr });
    });
  });
}

export interface SampledFrame {
  atSeconds: number;
  jpegBase64: string;
}

/** 1s → 3 frames, 60s → 12, linear in between — see file-level doc for why. */
export function sampleFrameCount(durationSeconds: number): number {
  const d = Math.max(1, Math.min(60, durationSeconds || 1));
  return Math.round(3 + ((d - 1) * (12 - 3)) / 59);
}

/** ffprobe's container duration, in seconds. Throws if the file isn't readable media. */
async function probeDuration(filePath: string): Promise<number> {
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const seconds = parseFloat(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('could not read video duration');
  return seconds;
}

async function extractFrameAt(filePath: string, atSeconds: number, workDir: string): Promise<Buffer | null> {
  const out = join(workDir, `f_${Math.round(atSeconds * 1000)}.jpg`);
  try {
    // -ss BEFORE -i seeks by demuxing (fast, keyframe-nearest) rather than
    // decoding from zero — fine here: we want "a frame near this moment", not
    // frame-accurate seeking.
    await run('ffmpeg', ['-ss', atSeconds.toFixed(2), '-i', filePath, '-frames:v', '1', '-q:v', '3', '-y', out]);
    return await readFile(out);
  } catch {
    return null;
  }
}

/**
 * Scene-change timestamps via ffmpeg's `select='gt(scene,threshold)'` +
 * `showinfo` (stderr carries `pts_time:X.XXX` per selected frame — there's no
 * stdout API for this, ffmpeg is a filter graph, not a library call here).
 */
async function detectSceneChanges(filePath: string, threshold = 0.35): Promise<number[]> {
  const { stderr } = await run('ffmpeg', [
    '-i', filePath,
    '-vf', `select='gt(scene,${threshold})',showinfo`,
    '-f', 'null', '-',
  ]);
  const times: number[] = [];
  for (const m of stderr.matchAll(/pts_time:([\d.]+)/g)) {
    const t = parseFloat(m[1]);
    if (Number.isFinite(t)) times.push(t);
  }
  return times;
}

/** Downsample a sorted list to `count` entries, spread across it (not just the first `count`). */
function pickEvenlySpaced(values: number[], count: number): number[] {
  if (values.length <= count) return values;
  const step = (values.length - 1) / (count - 1 || 1);
  return Array.from({ length: count }, (_, i) => values[Math.round(i * step)]);
}

/**
 * Frame timestamps for a `durationSeconds` clip: real scene-change points when
 * cuts are fast enough that even spacing would blur past them, otherwise
 * timestamps spread evenly across the full duration (midpoint of each of
 * `target` equal buckets, so frame 1 of N is never t≈0).
 */
async function frameTimestamps(filePath: string, durationSeconds: number, target: number): Promise<number[]> {
  const scenes = await detectSceneChanges(filePath).catch(() => [] as number[]);
  // Meaningfully more cuts than our target resolves → scene-detect wins.
  if (scenes.length >= target * 1.5) return pickEvenlySpaced(scenes, target);
  return Array.from({ length: target }, (_, i) => ((i + 0.5) * durationSeconds) / target);
}

/**
 * Downloads `mediaUrl` to a temp file, measures its real duration, samples
 * frames per the rule above, and returns them as base64 JPEGs (ready for
 * `input_image` parts) alongside the measured duration. Always cleans up its
 * temp directory, success or failure.
 */
export async function sampleVideoFrames(mediaUrl: string): Promise<{ durationSeconds: number; frames: SampledFrame[] }> {
  const dir = await mkdtemp(join(tmpdir(), 'lokips-video-'));
  try {
    const src = await downloadOrLocate(mediaUrl, dir);
    const durationSeconds = await probeDuration(src);
    const target = sampleFrameCount(durationSeconds);
    const timestamps = await frameTimestamps(src, durationSeconds, target);

    const frames: SampledFrame[] = [];
    for (const t of timestamps) {
      const buf = await extractFrameAt(src, t, dir);
      if (buf) frames.push({ atSeconds: t, jpegBase64: buf.toString('base64') });
    }
    if (frames.length === 0) throw new Error('could not extract any frames from the video');
    return { durationSeconds, frames };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * `mediaUrl` is either a fetchable http(s) URL (S3/Supabase) or our own
 * relative `/uploads/<key>` (local-disk fallback — resolved straight off
 * UPLOAD_DIR rather than looping a request back through our own HTTP server).
 */
async function downloadOrLocate(mediaUrl: string, workDir: string): Promise<string> {
  if (!/^https?:\/\//.test(mediaUrl)) {
    return resolve(process.cwd(), env.UPLOAD_DIR, mediaUrl.replace(/^\/uploads\//, ''));
  }
  const res = await fetch(mediaUrl);
  if (!res.ok) throw new Error(`could not download media (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const path = join(workDir, 'source');
  await writeFile(path, buf);
  return path;
}
