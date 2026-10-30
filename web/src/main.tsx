import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { enforceMobileGate } from './lib/mobileGate'
import { migrateLegacyMediaUrls } from './lib/storageUtils'
import { startSession } from './lib/analytics'
// Self-hosted fonts (bundled, no external CDN request). Inter for UI text,
// JetBrains Mono for code. Replaces the Google Fonts @import in index.css.
import '@fontsource/inter/latin-300.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import './index.css'

// Suppress third-party cross-origin errors (Google, YouTube, Stripe, etc.)
const originalError = console.error;
console.error = (...args) => {
  const errorMessage = args[0]?.toString() || '';
  
  // Suppress known third-party errors
  const suppressedErrors = [
    'postMessage',
    'target origin',
    'does not match',
    'Cookie',
    'SameSite',
    'cross-site context',
    'Partitioned cookie',
    'Reporting Header',
    'invalid JSON value'
  ];
  
  if (suppressedErrors.some(msg => errorMessage.includes(msg))) {
    return; // Suppress these errors
  }
  
  originalError.apply(console, args);
};

// Old shared links used the hash router: lokips.com/#/profile/bapu. The part
// after `#` is never sent to the server, so neither the page renderer nor
// Google ever sees that path — only the app can rescue it. Rewrite it to a real
// path BEFORE React Router starts, so the router reads the right URL and the
// address bar is the canonical one people can share again (spec section 9.1).
if (location.hash.startsWith('#/')) {
  history.replaceState(null, '', location.hash.slice(1));
}

// Apply theme on initial load
const applyInitialTheme = () => {
  const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
  const theme = settings.theme || 'light';
  
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else if (theme === 'light') {
    document.documentElement.classList.remove('dark');
  } else if (theme === 'auto') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (prefersDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }
};

applyInitialTheme();

// Repair cached posts/users that still point at the dead direct-S3 URLs.
// Before render, so the first paint already uses the working media proxy.
migrateLegacyMediaUrls();

// Phones get the native app, not the web app. Runs before render so a phone
// never paints a frame of the desktop UI (on Vercel the edge middleware has
// usually redirected long before this point — see src/lib/mobileGate.ts).
if (!enforceMobileGate()) {
  // One `session_started` per session. After the gate, so a phone being sent
  // to the app store is not counted as a web session; before render, so a
  // visitor who leaves immediately is still counted. This is the only source
  // of daily/weekly/monthly active users — see lib/analytics.ts.
  startSession();
  createRoot(document.getElementById("root")!).render(<App />);
}