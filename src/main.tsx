import { createRoot } from 'react-dom/client'
import { initAnalytics } from '@/lib/analytics/analytics'
import App from './App.tsx'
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

// Restores anything a previous page load could not deliver and starts the
// session before the first screen renders.
initAnalytics();

createRoot(document.getElementById("root")!).render(<App />);