/**
 * 403.
 *
 * The defect this page exists to prevent: an empty table where the real
 * answer was "you may not see this". An empty list and a refusal look
 * identical to whoever is standing at the counter, and only one of them is
 * fixed by asking an administrator.
 */

import { Button, Stack, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";

import { useT } from "@/i18n/context";

export function ForbiddenPage() {
  const t = useT();

  return (
    <Stack gap="var(--space-4)" align="flex-start" role="alert">
      <Title order={1} style={{ fontSize: "var(--text-title)" }}>
        {t("error.forbidden.title")}
      </Title>
      <Text c="dimmed">{t("error.forbidden.body")}</Text>
      <Button component={Link} to="/">
        {t("error.goHome")}
      </Button>
    </Stack>
  );
}
