/**
 * Interface language.
 *
 * The locale lives in three places, in this order of authority:
 *
 *   1. the signed-in user's `language` column, so the choice follows the
 *      person to the tablet at the counter rather than living in one browser;
 *   2. `localStorage`, which is what we have before anyone has signed in;
 *   3. `es`, because the shop runs in Spanish.
 *
 * This provider owns (2) and (3). The auth layer pushes (1) down into it when
 * `/me` resolves, and writes changes back to the server. Keeping the server
 * round-trip out of here is what lets the login screen switch language before
 * there is a session to save it to.
 */

import { useCallback, useMemo, useState, type ReactNode } from "react";

import { I18nContext, readStoredLocale, writeStoredLocale, type I18nValue } from "./context";
import { messages, type Locale } from "./messages";

export function I18nProvider({
  children,
  initialLocale,
}: {
  children: ReactNode;
  initialLocale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(
    () => initialLocale ?? readStoredLocale() ?? "es",
  );

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    writeStoredLocale(next);
    // Keeps `lang` honest for screen readers and for CSS `:lang()`.
    if (typeof document !== "undefined") document.documentElement.lang = next;
  }, []);

  const value = useMemo<I18nValue>(() => {
    const table = messages[locale];
    return {
      locale,
      setLocale,
      t: (key, values) => {
        const template = table[key];
        if (!values) return template;
        return template.replace(/\{(\w+)\}/g, (match, name: string) =>
          name in values ? String(values[name]) : match,
        );
      },
    };
  }, [locale, setLocale]);

  return <I18nContext value={value}>{children}</I18nContext>;
}
