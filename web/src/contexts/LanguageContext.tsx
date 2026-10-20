import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  SupportedLanguage,
  SUPPORTED_LANGUAGES,
  translations,
  LanguageOption,
} from '@/lib/translations';
import { patchAccountProfile } from '@/lib/multiAccountStore';

interface LanguageContextType {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  t: (key: string, defaultEnglish?: string, interpolations?: Record<string, string | number>) => string;
  supportedLanguages: LanguageOption[];
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const LANGUAGE_STORAGE_KEY = 'lokips_language';

/**
 * How long an explicit pick here outranks an account value arriving from the
 * server. Long enough to cover the PATCH plus a profile refetch, short enough
 * that a genuine change made on the phone still reaches this tab quickly.
 */
const LOCAL_CHANGE_GRACE_MS = 8000;
let lastLocalChangeAt = 0;

function getInitialLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved && (saved in translations)) {
      return saved as SupportedLanguage;
    }
    const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
    if (settings.language && (settings.language in translations)) {
      return settings.language as SupportedLanguage;
    }
    const user = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
    if (user?.language && (user.language in translations)) {
      return user.language as SupportedLanguage;
    }
  } catch {
    // fallback
  }
  return 'en';
}

/**
 * Last-resort label for a key with no translation and no inline English.
 *
 * The spec is explicit: "Never show a blank label, a raw key, or a
 * placeholder." Returning the key itself put `nav.help_centre` on screen, so
 * the final fallback renders the key's own last segment as words instead —
 * wrong tone at worst, never debug output in front of a user.
 */
function humanizeKey(key: string): string {
  const last = key.split('.').pop() ?? key;
  const words = last.replace(/[_-]+/g, ' ').trim();
  if (!words) return '';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function translate(
  lang: SupportedLanguage,
  key: string,
  defaultEnglish?: string,
  interpolations?: Record<string, string | number>
): string {
  const langDict = translations[lang] || translations.en;
  // Chain: chosen language → English source → the caller's inline English →
  // a humanized key. English is the source language AND the fallback, so a key
  // missing from one of the six never leaves a gap.
  let text = langDict[key] ?? translations.en[key] ?? defaultEnglish;
  if (text === undefined) {
    if (import.meta.env.DEV) {
      console.warn(`[i18n] missing key "${key}" (${lang}) — add it to translations.ts`);
    }
    text = humanizeKey(key);
  }

  if (interpolations) {
    for (const [k, v] of Object.entries(interpolations)) {
      text = text.replace(new RegExp(`{${k}}`, 'g'), String(v));
    }
  }

  return text;
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(getInitialLanguage);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === LANGUAGE_STORAGE_KEY && e.newValue && (e.newValue in translations)) {
        setLanguageState(e.newValue as SupportedLanguage);
      }
    };
    const handleCustomEvent = (e: Event) => {
      const customEvent = e as CustomEvent<SupportedLanguage>;
      if (customEvent.detail && (customEvent.detail in translations)) {
        setLanguageState(customEvent.detail);
      }
    };

    // The account is the source of truth across devices, so a profile load
    // that reports a different language adopts it. The guard stops a refetch
    // that is still carrying the pre-change server value from yanking the UI
    // back for a moment after someone picks a language here: a local choice
    // wins until its PATCH has had time to land.
    const handleAccountLanguage = (e: Event) => {
      const next = (e as CustomEvent<string>).detail;
      if (!next || !(next in translations)) return;
      if (Date.now() - lastLocalChangeAt < LOCAL_CHANGE_GRACE_MS) return;
      setLanguageState((cur) => (cur === next ? cur : (next as SupportedLanguage)));
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('lokips-language-changed', handleCustomEvent);
    window.addEventListener('lokips-account-language', handleAccountLanguage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('lokips-language-changed', handleCustomEvent);
      window.removeEventListener('lokips-account-language', handleAccountLanguage);
    };
  }, []);

  const setLanguage = useCallback((nextLang: SupportedLanguage) => {
    if (!(nextLang in translations)) return;
    lastLocalChangeAt = Date.now();
    setLanguageState(nextLang);

    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLang);

      // Save in settings
      const settings = JSON.parse(localStorage.getItem('lokips_settings') || '{}');
      settings.language = nextLang;
      localStorage.setItem('lokips_settings', JSON.stringify(settings));

      // Save on current user
      const currentUser = JSON.parse(localStorage.getItem('lokips_current_user') || 'null');
      if (currentUser) {
        currentUser.language = nextLang;
        localStorage.setItem('lokips_current_user', JSON.stringify(currentUser));
        if (currentUser.id) {
          patchAccountProfile(currentUser.id, { language: nextLang } as any);
        }
      }

      window.dispatchEvent(new CustomEvent('lokips-language-changed', { detail: nextLang }));
    } catch {
      // quota or private mode
    }
  }, []);

  const t = useCallback(
    (key: string, defaultEnglish?: string, interpolations?: Record<string, string | number>) => {
      return translate(language, key, defaultEnglish, interpolations);
    },
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        t,
        supportedLanguages: SUPPORTED_LANGUAGES,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextType {
  const context = useContext(LanguageContext);
  if (!context) {
    // Return a safe fallback so components can be used anywhere even in isolated tests
    return {
      language: 'en',
      setLanguage: () => {},
      t: (key: string, defaultEnglish?: string, interpolations?: Record<string, string | number>) =>
        translate('en', key, defaultEnglish, interpolations),
      supportedLanguages: SUPPORTED_LANGUAGES,
    };
  }
  return context;
}
