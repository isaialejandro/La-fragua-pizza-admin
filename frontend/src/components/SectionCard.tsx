/**
 * A titled panel.
 *
 * The dashboard, the reports and the register are all a grid of these, so the
 * padding, the border and the header row live in one place. The heading level
 * is a prop because a panel inside a screen is an `h2` and a panel inside a
 * panel is an `h3`, and getting that wrong makes a screen reader's outline
 * nonsense.
 *
 * The header sits on the linen surface rather than the raised white, so the
 * panel reads as a sheet with a masthead rather than as one flat rectangle --
 * the cheapest layering there is, and it costs no shadow.
 */

import { Box, Group, Stack, Title } from "@mantine/core";
import type { ReactNode } from "react";

export interface SectionCardProps {
  title: string;
  /** 2 under the page's h1, 3 when nested. */
  order?: 2 | 3;
  /** Small print under the title: a date range, a count, a unit. */
  caption?: string;
  actions?: ReactNode;
  children: ReactNode;
  /** Removes the body padding, for a panel whose child is a table. */
  flush?: boolean;
}

export function SectionCard({
  title,
  order = 2,
  caption,
  actions,
  children,
  flush,
}: SectionCardProps) {
  return (
    <Box
      style={{
        display: "flex",
        flexDirection: "column",
        background: "var(--surface-raised)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-raised)",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <Group
        justify="space-between"
        wrap="wrap"
        gap="var(--space-3)"
        p="var(--space-4)"
        style={{
          background: "var(--surface)",
          borderBottom: "1px solid var(--rule)",
        }}
      >
        <Stack gap={2}>
          <Title order={order} fz="var(--text-subhead)">
            {title}
          </Title>
          {caption ? <span className="eyebrow">{caption}</span> : null}
        </Stack>
        {actions ? <Group gap="var(--space-2)">{actions}</Group> : null}
      </Group>

      <Stack gap="var(--space-4)" p={flush ? 0 : "var(--space-4)"} style={{ flex: 1 }}>
        {children}
      </Stack>
    </Box>
  );
}
