import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { pt } from './locales/pt';
import { zh } from './locales/zh';
import type { Locale, Messages } from './types';

export type { Locale, Messages } from './types';

export interface LocaleInfo {
  code: Locale;
  /** Fits the navbar pill. */
  short: string;
  name: string;
}

export const LOCALES: LocaleInfo[] = [
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'zh', short: '中文', name: '简体中文' },
  { code: 'es', short: 'ES', name: 'Español' },
  { code: 'ja', short: '日本語', name: '日本語' },
  { code: 'ko', short: '한국어', name: '한국어' },
  { code: 'fr', short: 'FR', name: 'Français' },
  { code: 'de', short: 'DE', name: 'Deutsch' },
  { code: 'pt', short: 'PT', name: 'Português' },
];

const MESSAGES: Record<Locale, Messages> = { en, zh, es, ja, ko, fr, de, pt };

const STORAGE_KEY = 'betrayal_bench_lang';
const DEFAULT_LOCALE: Locale = 'en';

/** Matches on the language prefix, so `pt-BR` and `zh-CN` both resolve. */
function toLocale(tag: string | null | undefined): Locale | null {
  const prefix = tag?.trim().toLowerCase().split(/[-_]/)[0];
  return LOCALES.find(({ code }) => code === prefix)?.code ?? null;
}

/** Storage throws when the browser blocks site data. The page works the same without it. */
function storedTag(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeLocale(locale: Locale) {
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // The choice still holds for this visit.
  }
}

/** URL first, then the saved choice, then the browser's own preferences. */
function detectLocale(): Locale {
  const tags = [
    new URLSearchParams(window.location.search).get('lang'),
    storedTag(),
    ...(navigator.languages ?? []),
    navigator.language,
  ];
  for (const tag of tags) {
    const locale = toLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/** Keeps the address bar shareable. The default language uses the bare URL. */
function writeLocaleToUrl(locale: Locale) {
  const url = new URL(window.location.href);
  if (locale === DEFAULT_LOCALE) url.searchParams.delete('lang');
  else url.searchParams.set('lang', locale);
  window.history.replaceState(window.history.state, '', url);
}

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Messages;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setActive] = useState<Locale>(detectLocale);
  const t = MESSAGES[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t.title;
  }, [locale, t]);

  const setLocale = useCallback((next: Locale) => {
    setActive(next);
    storeLocale(next);
    writeLocaleToUrl(next);
  }, []);

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider.');
  return value;
}
