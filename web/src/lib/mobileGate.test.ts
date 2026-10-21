import { describe, it, expect } from 'vitest';
import { detectPhone, isCrawler } from '../../lib/mobile/device';

/**
 * The phone gate redirects phone browsers to the app stores. These tests exist
 * because it was also redirecting Googlebot, which made the whole site
 * unindexable: Google crawls mobile-first, so its smartphone UA — which
 * contains both `Android` and `Mobile` — matched the Android phone pattern.
 *
 * See `docs/seo.md` section 4.
 */

const UA = {
  googlebotSmartphone:
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  googlebotDesktop:
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/125.0.0.0 Safari/537.36',
  googleInspection:
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36 (compatible; Google-InspectionTool/1.0)',
  bingbotMobile:
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.92 Mobile Safari/537.36 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  applebot:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Mobile/15E148 Safari/604.1 (Applebot/0.1; +http://www.apple.com/go/applebot)',
  whatsapp: 'WhatsApp/2.19.81 A',
  twitterbot: 'Twitterbot/1.0',
  facebook: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  // Real devices, which must still be gated.
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  androidPhone:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/604.1',
  desktop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
};

describe('crawlers are never gated', () => {
  it('does not treat Googlebot smartphone as a phone', () => {
    // The regression that made every Lokips URL unindexable.
    expect(detectPhone(UA.googlebotSmartphone)).toBeNull();
  });

  it.each([
    ['Googlebot desktop', UA.googlebotDesktop],
    ['Google-InspectionTool', UA.googleInspection],
    ['bingbot mobile', UA.bingbotMobile],
    ['Applebot', UA.applebot],
    ['WhatsApp', UA.whatsapp],
    ['Twitterbot', UA.twitterbot],
    ['facebookexternalhit', UA.facebook],
  ])('does not gate %s', (_name, ua) => {
    expect(detectPhone(ua)).toBeNull();
  });

  it('recognises them as crawlers', () => {
    for (const ua of [
      UA.googlebotSmartphone,
      UA.bingbotMobile,
      UA.whatsapp,
      UA.twitterbot,
      UA.facebook,
    ]) {
      expect(isCrawler(ua), ua.slice(0, 40)).toBe(true);
    }
  });

  it('does not mistake a real browser for a crawler', () => {
    for (const ua of [UA.iphone, UA.androidPhone, UA.androidTablet, UA.ipad, UA.desktop]) {
      expect(isCrawler(ua), ua.slice(0, 40)).toBe(false);
    }
  });
});

describe('real phones are still gated', () => {
  it('gates an iPhone', () => {
    expect(detectPhone(UA.iphone)).toBe('ios');
  });

  it('gates an Android phone', () => {
    expect(detectPhone(UA.androidPhone)).toBe('android');
  });

  it('leaves tablets and desktops alone', () => {
    // Tablets are intentionally not gated: an Android tablet UA omits
    // "Mobile", and an iPad reports "iPad" or "Macintosh".
    expect(detectPhone(UA.androidTablet)).toBeNull();
    expect(detectPhone(UA.ipad)).toBeNull();
    expect(detectPhone(UA.desktop)).toBeNull();
  });

  it('handles a missing user agent', () => {
    expect(detectPhone(null)).toBeNull();
    expect(detectPhone(undefined)).toBeNull();
    expect(detectPhone('')).toBeNull();
  });
});
