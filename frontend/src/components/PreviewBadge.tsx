/**
 * "This screen is a preview."
 *
 * Some screens are drawn against placeholder data because their backend does
 * not exist yet. Shipping those unmarked would be the worst of both worlds: a
 * manager reads a number off a dashboard and acts on it.
 *
 * So the badge is loud rather than tasteful, and it says the one thing that
 * matters -- the figures are examples, nothing here is saved.
 */

import { Badge, Tooltip } from "@mantine/core";

import { useT } from "@/i18n/context";

export function PreviewBadge() {
  const t = useT();

  return (
    <Tooltip label={t("preview.explain")} multiline w={260} withArrow>
      <Badge
        variant="filled"
        radius="sm"
        tabIndex={0}
        style={{
          cursor: "help",
          background: "var(--state-warn)",
          color: "var(--state-warn-ink)",
          letterSpacing: "var(--tracking-wide)",
        }}
      >
        {t("preview.badge")}
      </Badge>
    </Tooltip>
  );
}
