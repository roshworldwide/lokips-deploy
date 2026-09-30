import {
  detectPhone,
  phoneDestination,
  FORCE_DESKTOP_PARAM,
  FORCE_DESKTOP_KEY,
} from '../../lib/mobile/device';

export { detectPhone, phoneDestination } from '../../lib/mobile/device';

/**
 * Client-side half of the phone gate (see lib/mobile/device.ts).
 *
 * On Vercel the edge middleware already redirects phones before the SPA is
 * served, so this normally never fires in production. It exists for the paths
 * the edge doesn't cover: `vite dev`, `vite preview`, any static host without
 * middleware, and a phone that resumes a bfcache'd tab.
 *
 * Called from main.tsx before React mounts, so a phone never renders a frame
 * of the desktop app.
 */
export function enforceMobileGate(): boolean {
  if (typeof window === 'undefined') return false;

  let forced = false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get(FORCE_DESKTOP_PARAM) === '1') {
      window.localStorage.setItem(FORCE_DESKTOP_KEY, '1');
      forced = true;
    } else {
      forced = window.localStorage.getItem(FORCE_DESKTOP_KEY) === '1';
    }
  } catch {
    // Private mode / storage disabled — fall through to the normal gate.
  }
  if (forced) return false;

  const platform = detectPhone(window.navigator.userAgent);
  if (!platform) return false;

  // replace(), not assign() — the phone must not be able to "back" into the app.
  window.location.replace(phoneDestination(platform));
  return true;
}
