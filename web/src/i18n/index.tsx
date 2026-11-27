import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { en } from './en';
import type { Locale, Messages } from './types';
import { vi } from './vi';

export type { Locale, Messages };

const STORAGE_KEY = 'gh_locale_v1';

export function resolveInitialLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'vi' || stored === 'en') return stored;
  } catch {
    // ignore storage errors
  }
  return 'vi';
}

export function getMessages(locale: Locale): Messages {
  return locale === 'en' ? en : vi;
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  m: Messages;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'vi',
  setLocale: () => undefined,
  m: vi,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(resolveInitialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, m: getMessages(locale) }),
    [locale, setLocale]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
