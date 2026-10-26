/**
 * A readable device and app name from a session's User-Agent — for "Where
 * you're logged in" and login alerts. The iOS app sends the CFNetwork default
 * (`Lokips/52 CFNetwork/1568.100.1 Darwin/24.0.0`), Android OkHttp, the web a
 * browser string.
 */
export function describeDevice(ua: string | null | undefined): { device: string | null; app: string | null } {
  if (!ua) return { device: null, app: null };
  const lokips = /\bLokips[^/\s]*\/(\d+)/i.exec(ua);
  if (lokips && /CFNetwork|Darwin/i.test(ua)) return { device: 'iPhone', app: `Lokips (build ${lokips[1]})` };
  if (/CFNetwork|Darwin/i.test(ua)) return { device: 'iPhone', app: 'Lokips' };
  if (/okhttp/i.test(ua)) return { device: 'Android', app: 'Lokips' };
  const device = /iPad/i.test(ua)
    ? 'iPad'
    : /iPhone/i.test(ua)
      ? 'iPhone'
      : /Android/i.test(ua)
        ? 'Android'
        : /Macintosh|Mac OS X/i.test(ua)
          ? 'Mac'
          : /Windows/i.test(ua)
            ? 'Windows'
            : /Linux/i.test(ua)
              ? 'Linux'
              : null;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : null;
  return { device, app: browser ? `${browser} (web)` : null };
}
