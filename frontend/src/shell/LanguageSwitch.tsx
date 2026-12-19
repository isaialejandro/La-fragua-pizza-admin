/**
 * Language switch.
 *
 * Each option is written in its own language, never translated: somebody
 * looking for English should not have to read Spanish to find it.
 *
 * Switching is instant and does not reload. When there is a session the
 * choice is also written to the user's row, so it follows the person to
 * another device rather than staying in this browser.
 */

import { SegmentedControl } from "@mantine/core";

import { useAuth } from "@/auth/context";
import { useI18n } from "@/i18n/context";
import { LANGUAGE_NAMES, LOCALES, isLocale } from "@/i18n/messages";

export function LanguageSwitch() {
  const { locale, t } = useI18n();
  const { setLanguage } = useAuth();

  return (
    <SegmentedControl
      size="xs"
      value={locale}
      onChange={(next) => {
        if (isLocale(next)) setLanguage(next);
      }}
      data={LOCALES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
      aria-label={t("prefs.language")}
    />
  );
}
