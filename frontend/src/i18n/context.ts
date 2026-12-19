/**
 * The i18n context and its hooks.
 *
 * Separate from the provider component so the module exports either
 * components or plain functions, never both -- a mixed module breaks Vite's
 * fast refresh, which the lint rule enforces.
 */

import { createContext, use } from "react";

import { isLocale, type Locale, type MessageKey } from "./messages";

const STORAGE_KEY = "lafragua.locale";

export interface I18nValue {
  locale: Locale;
  /** Translate a key. Interpolates `{name}` placeholders when given values. */
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
  /** Change the interface language. Persisted locally; the server copy is the auth layer's job. */
  setLocale: (next: Locale) => void;
}

export const I18nContext = createContext<I18nValue | null>(null);

/** Read the stored locale. Never throws: Safari private mode denies access. */
export function readStoredLocale(): Locale | undefined {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isLocale(stored) ? stored : undefined;
  } catch {
    return undefined;
  }
}

export function writeStoredLocale(locale: Locale): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, locale);
  } catch {
    // A browser that refuses storage still gets a working app for this
    // session; the preference just does not survive a reload.
  }
}

export function useI18n(): I18nValue {
  const value = use(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>.");
  return value;
}

/** Shorthand for the common case: just the translate function. */
export function useT(): I18nValue["t"] {
  return useI18n().t;
}
