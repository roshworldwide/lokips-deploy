/**
 * Every app update is mandatory (2026-10-29): an iOS app older than the
 * version live on the App Store gets `426 UpdateRequired` on every API call,
 * so it has no access until it's updated.
 *
 * - **The App Store decides what "latest" is.** Its public lookup is read
 *   every 10 minutes, so a release needs no other step: once Apple has it
 *   live, every older copy is refused. Until the first answer arrives, or
 *   if Apple can't be reached, nobody is refused.
 * - **Which version is asking.** Builds from 1.0.21 on send `X-App-Version`
 *   (and `X-OS-Version`). Older builds send only the system User-Agent,
 *   `Lokips/<build> CFNetwork/… Darwin/…`, so their build number is mapped
 *   to the version it shipped as (`LEGACY_BUILDS`). A newer build that
 *   somehow sent no header is let through rather than guessed at.
 * - **Only the iOS app.** Web, Android, the push extension and scripts never
 *   match the User-Agent and are never refused here.
 * - **Nobody is told to install what they can't.** If the live version needs
 *   a newer iOS than every build so far (17.0), only a client that says its
 *   OS is new enough is refused.
 *
 * The app shows its own Update screen on this answer (1.0.21+). Older builds
 * show the message wherever they show an error. `APP_UPDATE_ENFORCE=off`
 * turns all of it off.
 */

import { env } from '../env.js';

const LOOKUP_URL = 'https://itunes.apple.com/lookup?bundleId=com.lokips.ios&country=in';
const REFRESH_MS = 10 * 60_000;
/** The iOS every build up to now has required. */
const BASE_MINIMUM_OS = '17.0';

export const UPDATE_REQUIRED_MESSAGE =
  'This version of Lokips is no longer supported. Update the app from the App Store to keep using it.';

/** Builds that shipped before the app sent `X-App-Version`, by the version they were. */
const LEGACY_BUILDS: ReadonlyArray<readonly [maxBuild: number, version: string]> = [
  [45, '1.0.19'], // 1.0.19 (45) and everything before it
  [66, '1.0.20'], // 1.0.20: TestFlight 46–65, App Store 66
];

export type LiveVersion = { version: string; minimumOsVersion: string | null };
export type IosClient = { version: string; osVersion: string | null };

/** "1.0.9" < "1.0.20": number by number, a missing part counts as 0. */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map((p) => parseInt(p, 10) || 0);
  const y = b.split('.').map((p) => parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

const VERSION = /^\d+(\.\d+){0,3}$/;
const IOS_APP_AGENT = /^Lokips\/(\d+) CFNetwork\//;

/** The iOS app's version from a request's headers; null for anything else, or unknown. */
export function iosClient(headers: Record<string, string | string[] | undefined>): IosClient | null {
  const agent = headers['user-agent'];
  const match = typeof agent === 'string' ? IOS_APP_AGENT.exec(agent) : null;
  if (!match) return null;
  const sent = headers['x-app-version'];
  if (typeof sent === 'string' && VERSION.test(sent)) {
    const os = headers['x-os-version'];
    return { version: sent, osVersion: typeof os === 'string' && VERSION.test(os) ? os : null };
  }
  const build = Number(match[1]);
  const legacy = LEGACY_BUILDS.find(([maxBuild]) => build <= maxBuild);
  return legacy ? { version: legacy[1], osVersion: null } : null;
}

export const ANDROID_UPDATE_MESSAGE =
  'This version of Lokips is no longer supported. Update the app from Google Play to keep using it.';

/**
 * The Android app's build from `X-App-Platform: android` + `X-App-Build`
 * (its versionCode); null for anything else or an unreadable build.
 */
export function androidBuild(headers: Record<string, string | string[] | undefined>): number | null {
  if (headers['x-app-platform'] !== 'android') return null;
  const build = headers['x-app-build'];
  return typeof build === 'string' && /^\d{1,9}$/.test(build) ? Number(build) : null;
}

export function isAndroidUpdateRequired(build: number | null, minBuild: number): boolean {
  return build !== null && minBuild > 0 && build < minBuild;
}

export function isUpdateRequired(client: IosClient | null, live: LiveVersion | null): boolean {
  if (!client || !live) return false;
  if (compareVersions(client.version, live.version) >= 0) return false;
  const needs = live.minimumOsVersion;
  if (needs && compareVersions(needs, BASE_MINIMUM_OS) > 0) {
    return client.osVersion !== null && compareVersions(client.osVersion, needs) >= 0;
  }
  return true;
}

let live: LiveVersion | null = null;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;

/**
 * The App Store's live version as last read. Never waits: a stale value
 * starts a refresh in the background and is answered meanwhile.
 */
export function liveIosVersion(now = Date.now()): LiveVersion | null {
  // Tests set the answer themselves and never call Apple.
  if (env.NODE_ENV !== 'test' && now - fetchedAt > REFRESH_MS && !inflight) {
    inflight = refreshLiveIosVersion().finally(() => {
      inflight = null;
    });
  }
  return live;
}

export async function refreshLiveIosVersion(): Promise<void> {
  try {
    const res = await fetch(LOOKUP_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`lookup ${res.status}`);
    const body = (await res.json()) as { results?: Array<{ version?: unknown; minimumOsVersion?: unknown }> };
    const app = body.results?.[0];
    if (typeof app?.version === 'string' && VERSION.test(app.version)) {
      live = {
        version: app.version,
        minimumOsVersion: typeof app.minimumOsVersion === 'string' ? app.minimumOsVersion : null,
      };
    }
  } catch {
    // Keep the last answer (or none). Unknown never refuses anyone.
  } finally {
    fetchedAt = Date.now();
  }
}

/** Tests: what the App Store says, without asking it. */
export function setLiveIosVersionForTests(value: LiveVersion | null): void {
  live = value;
  fetchedAt = Date.now();
}
