/** 404, inside the shell so the navigation is still there to get out with. */

import { Button, Stack, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";

import { useT } from "@/i18n/context";

export function NotFoundPage() {
  const t = useT();

  return (
    <Stack gap="var(--space-4)" align="flex-start">
      <Title order={1} style={{ fontSize: "var(--text-title)" }}>
        {t("error.notFound.title")}
      </Title>
      <Text c="dimmed">{t("error.notFound.body")}</Text>
      <Button component={Link} to="/">
        {t("error.goHome")}
      </Button>
    </Stack>
  );
}
