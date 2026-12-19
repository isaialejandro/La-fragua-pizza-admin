/**
 * Light and dark, switched by hand.
 *
 * Mantine persists the choice and respects the OS setting until someone
 * overrides it, which is the behaviour people expect. The button announces
 * the action it will perform, not the state it is in -- "switch to dark",
 * never "dark" -- because a toggle labelled with its own state is ambiguous
 * to anyone who cannot see which way it is pointing.
 */

import { ActionIcon, useMantineColorScheme } from "@mantine/core";

import { useT } from "@/i18n/context";

export function ThemeToggle() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const t = useT();

  // "auto" follows the OS; the first click should move to the opposite of
  // what is currently on screen, which for auto we take as light.
  const isDark = colorScheme === "dark";
  const label = isDark ? t("prefs.theme.toLight") : t("prefs.theme.toDark");

  return (
    <ActionIcon
      onClick={() => setColorScheme(isDark ? "light" : "dark")}
      aria-label={label}
      title={label}
      variant="subtle"
      style={{ minWidth: "var(--touch-min)", minHeight: "var(--touch-min)" }}
    >
      <span aria-hidden="true" style={{ fontSize: "1rem", lineHeight: 1 }}>
        {isDark ? "☀" : "☾"}
      </span>
    </ActionIcon>
  );
}
