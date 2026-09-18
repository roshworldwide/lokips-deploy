import { createRoot } from 'react-dom/client'
import { initAnalytics } from '@/lib/analytics/analytics'
import App from './App.tsx'
import '@fontsource/inter/latin-300.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import './index.css'

const originalError = console.error;
console.error = (...args) => {
  const errorMessage = args[0]?.toString() || '';
  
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
    return;
  }
  
  originalError.apply(console, args);
};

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

initAnalytics();

createRoot(document.getElementById("root")!).render(<App />);