/** The forge mark: a struck-anvil glyph, not a pizza cliche. */

import { Box, Group, Text } from "@mantine/core";

import { useT } from "@/i18n/context";

export function Brand() {
  const t = useT();

  return (
    <Group gap="sm" wrap="nowrap" align="baseline">
      <Box
        aria-hidden="true"
        style={{
          width: "0.875rem",
          height: "0.875rem",
          background: "var(--action)",
          clipPath: "polygon(0 35%, 100% 0, 85% 65%, 15% 100%)",
        }}
      />
      <Text
        component="span"
        fw={700}
        style={{ letterSpacing: "var(--tracking-tight)", fontSize: "var(--text-lead)" }}
      >
        {t("app.name")}
      </Text>
      <Text
        component="span"
        size="xs"
        c="dimmed"
        tt="uppercase"
        visibleFrom="sm"
        style={{ letterSpacing: "var(--tracking-wide)" }}
      >
        {t("app.subtitle")}
      </Text>
    </Group>
  );
}
