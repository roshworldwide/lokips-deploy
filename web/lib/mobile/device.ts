/**
 * Phone gating.
 *
 * The web app is desktop/tablet only — phone users belong in the native
 * Android/iOS apps, not in a cramped browser tab. Any request from a phone
 * browser is sent to the matching app store instead of the SPA.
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

export const IOS_APP_STORE_URL = 'https://apps.apple.com/in/app/lokips/id6795841896';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.lokips.app&hl=en_IN';

/** `?desktop=1` bypasses the gate, so QA/support can open the site on a phone. */
export const FORCE_DESKTOP_PARAM = 'desktop';
export const FORCE_DESKTOP_KEY = 'lokips_force_desktop';

export type PhonePlatform = 'ios' | 'android' | 'other';

const IOS_PHONE = /iPhone|iPod/i;
// Android tablets omit the "Mobile" token; phones always carry it.
const ANDROID_PHONE = /Android.*Mobile/i;
// Long tail of non-iOS/non-Android handsets.
const OTHER_PHONE = /Windows Phone|IEMobile|BlackBerry|BB10|webOS|Opera Mini|Opera Mobi|Mobile.*Firefox|KAIOS/i;

/**
 * Crawlers, which must NEVER be gated.
 *
 * Googlebot's smartphone user agent is the one Google indexes with — it is
 * mobile-first, so this is the *primary* crawler for the site:
 *
 *   Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P)
 *   AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36
 *   (compatible; Googlebot/2.1; +http://www.google.com/bot.html)
 *
 * It contains both `Android` and `Mobile`, so `ANDROID_PHONE` matched it and
 * the gate redirected Googlebot to the Play Store. Googlebot runs JavaScript,
 * so the client-side gate fired too. Every Lokips URL answered Google's main
 * crawler with an off-site redirect, which is why nothing could be indexed.
 * bingbot's mobile UA has the same shape.
 *
 * This is **not** cloaking, and it is not the user-agent bot detection the SEO
 * spec forbids in section 5. That rule is about serving bots *different
 * content*. Here the HTML is byte-identical to a desktop visitor's; all this
 * does is decline to redirect the crawler away from it. Google's own guidance
 * treats redirecting a smartphone crawler to an app store as a mobile
 * usability fault.
 *
 * Matching on `bot`/`crawler`/`spider` would be too broad — plenty of real
 * phone browsers carry neither, but some phone UAs contain "bot" inside a
 * build token — so the known crawlers are named. Link-preview fetchers
 * (WhatsApp, Twitterbot, facebookexternalhit, Slack, Discord, Telegram) never
 * matched the phone patterns in the first place, but they are listed so a
 * future pattern change cannot start gating them either.
 */
const CRAWLER =
  /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google|Mediapartners-Google|APIs-Google|Google-Extended|bingbot|BingPreview|Slurp|DuckDuckBot|Baiduspider|YandexBot|Applebot|PetalBot|SeznamBot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|WhatsApp|Pinterest|redditbot|Embedly|OAI-SearchBot|ChatGPT-User|Claude-SearchBot|ClaudeBot|PerplexityBot|CCBot|GPTBot|ia_archiver|archive\.org_bot/i;

/** True for a known search, social-preview or AI crawler. */
export function isCrawler(userAgent: string | null | undefined): boolean {
  return !!userAgent && CRAWLER.test(userAgent);
}

/**
 * Returns the phone platform, or null for desktop/tablet/unknown UAs.
 *
 * Crawlers always return null: see `CRAWLER` above. Without that, the phone
 * gate redirects Googlebot to the Play Store and the site cannot be indexed at
 * all.
 */
export function detectPhone(userAgent: string | null | undefined): PhonePlatform | null {
  if (!userAgent) return null;
  if (isCrawler(userAgent)) return null;
  if (IOS_PHONE.test(userAgent)) return 'ios';
  if (ANDROID_PHONE.test(userAgent)) return 'android';
  if (OTHER_PHONE.test(userAgent)) return 'other';
  return null;
}

/**
 * Where to send a phone: iOS → the App Store, everything else → Google Play
 * (a non-iOS, non-Android handset has no app either way; Play is the nearer
 * miss). Straight to the stores since 2026-10-10 — the downloads.lokips.com
 * page is retired (its DNS is gone). Its code stays in the repo, but nothing
 * here may point at it again.
 */
export function phoneDestination(platform: PhonePlatform): string {
  return platform === 'ios' ? IOS_APP_STORE_URL : PLAY_STORE_URL;
}
