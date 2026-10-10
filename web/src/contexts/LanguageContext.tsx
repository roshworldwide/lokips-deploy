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

export function translate(
  lang: SupportedLanguage,
  key: string,
  defaultEnglish?: string,
  interpolations?: Record<string, string | number>
): string {
  const langDict = translations[lang] || translations.en;
  let text = langDict[key] ?? translations.en[key] ?? defaultEnglish ?? key;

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

    window.addEventListener('storage', handleStorage);
    window.addEventListener('lokips-language-changed', handleCustomEvent);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('lokips-language-changed', handleCustomEvent);
    };
  }, []);

  const setLanguage = useCallback((nextLang: SupportedLanguage) => {
    if (!(nextLang in translations)) return;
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
