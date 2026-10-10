import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

function readSettings(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem('lokips_settings') || '{}');
  } catch {
    return {};
  }
}

/**
 * One-tap light/dark switch. Writes the same `lokips_settings.theme` that
 * Settings → Display's select writes and `main.tsx` applies on load, so the
 * two stay in agreement (picking here replaces an "auto" choice).
 */
export function ThemeToggle({ className, showLabel = false, labelClassName }: { className?: string; showLabel?: boolean; labelClassName?: string }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  // Follow a change made elsewhere (Settings) while this is on screen.
  useEffect(() => {
    const root = document.documentElement;
    const obs = new MutationObserver(() => setDark(root.classList.contains('dark')));
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('lokips_settings', JSON.stringify({ ...readSettings(), theme: next ? 'dark' : 'light' }));
    } catch {
      /* storage blocked: the switch still applies for this visit */
    }
    setDark(next);
  };

  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn('inline-flex items-center gap-3 rounded-full p-2 transition-colors hover:bg-muted', className)}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
      {showLabel && <span className={labelClassName}>{dark ? 'Light mode' : 'Dark mode'}</span>}
    </button>
  );
}
