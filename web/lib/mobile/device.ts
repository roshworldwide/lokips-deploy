/**
 * Phone gating.
 *
 * The web app is desktop/tablet only — phone users belong in the native
 * Android/iOS apps, not in a cramped browser tab. Any request from a phone
 * browser is sent to the matching store/download page instead of the SPA.
 *
 * This module is deliberately dependency-free and DOM-free so the same
 * classifier runs in two places:
 *   - middleware.ts  — Vercel edge, redirects before the SPA is ever served
 *   - src/lib/mobileGate.ts — client-side fallback for non-edge hosting
 *     (vite dev, `vite preview`, static hosts) and for the very first paint.
 *
 * Tablets are intentionally NOT gated: "Android" without "Mobile" is a
 * tablet UA, iPad reports "iPad" (or, since iPadOS 13, "Macintosh"), and
 * neither matches below.
 */

export const ANDROID_DOWNLOAD_URL = 'https://download.lokips.com/';
export const IOS_APP_STORE_URL = 'https://apps.apple.com/in/app/lokips/id6795841896';

/** `?desktop=1` bypasses the gate, so QA/support can open the site on a phone. */
export const FORCE_DESKTOP_PARAM = 'desktop';
export const FORCE_DESKTOP_KEY = 'lokips_force_desktop';

export type PhonePlatform = 'ios' | 'android' | 'other';

const IOS_PHONE = /iPhone|iPod/i;
// Android tablets omit the "Mobile" token; phones always carry it.
const ANDROID_PHONE = /Android.*Mobile/i;
// Long tail of non-iOS/non-Android handsets.
const OTHER_PHONE = /Windows Phone|IEMobile|BlackBerry|BB10|webOS|Opera Mini|Opera Mobi|Mobile.*Firefox|KAIOS/i;

/** Returns the phone platform, or null for desktop/tablet/unknown UAs. */
export function detectPhone(userAgent: string | null | undefined): PhonePlatform | null {
  if (!userAgent) return null;
  if (IOS_PHONE.test(userAgent)) return 'ios';
  if (ANDROID_PHONE.test(userAgent)) return 'android';
  if (OTHER_PHONE.test(userAgent)) return 'other';
  return null;
}

/**
 * Where to send a phone. Platforms with no store listing fall back to the
 * downloads page, which links out to every build.
 */
export function phoneDestination(platform: PhonePlatform): string {
  return platform === 'ios' ? IOS_APP_STORE_URL : ANDROID_DOWNLOAD_URL;
}
