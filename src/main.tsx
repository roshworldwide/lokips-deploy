import { createRoot } from 'react-dom/client'
import App from './App.tsx'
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

createRoot(document.getElementById("root")!).render(<App />);