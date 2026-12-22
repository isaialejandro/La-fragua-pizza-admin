/**
 * The block every screen starts with: where you are, what this is, and the
 * actions that belong to the whole screen.
 *
 * One component rather than a header hand-assembled per page, because the
 * eyebrow / title / count / actions arrangement was already repeated twice in
 * the catalogue and would have been repeated nine more times here.
 *
 * The rule beneath the title is the editorial device that carries the whole
 * look: a short heavy stroke under the heading, a hairline across the rest of
 * the measure. It is decorative, so it is `aria-hidden`.
 *
 * It renders a `div`, not a `<header>`: the site banner is the only banner
 * landmark, and a second one makes "jump to header" ambiguous. The `h1`
 * carries the structure.
 *
 * The breadcrumb trail is deliberately *not* here. It describes where you are
 * in the application, which is the shell's business -- drawing it per page
 * would mean every page component needed a router to render, including in a
 * test that only cares about a table.
 */

import { Box, Group, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";

import { PreviewBadge } from "./PreviewBadge";

export interface PageHeaderProps {
  title: string;
  /** Small uppercase line above the title: the section it belongs to. */
  eyebrow?: string;
  /** One quiet line under the title -- a count, a date range, a hint. */
  caption?: string;
  /** Screen-level actions, right-aligned. Already permission-filtered. */
  actions?: ReactNode;
  /** Marks a screen that is running on placeholder data. */
  preview?: boolean;
}

export function PageHeader({ title, eyebrow, caption, actions, preview }: PageHeaderProps) {
  return (
    <Stack gap="var(--space-4)">
      <Group justify="space-between" align="flex-end" wrap="wrap" gap="var(--space-4)">
        <Stack gap={4} style={{ maxWidth: "48rem" }}>
          {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}

          <Group gap="var(--space-3)" align="center" wrap="wrap">
            <Title order={1} fz="var(--text-title)">
              {title}
            </Title>
            {preview ? <PreviewBadge /> : null}
          </Group>

          {caption ? (
            <Text size="sm" c="dimmed">
              {caption}
            </Text>
          ) : null}
        </Stack>

        {actions ? <Group gap="var(--space-2)">{actions}</Group> : null}
      </Group>

      {/* The masthead rule. Thick under the title, hairline across the rest:
          the oldest trick in page layout, and the thing that stops a screen
          reading as a stack of identical boxes. */}
      <Box
        aria-hidden="true"
        style={{
          height: "1px",
          background: "var(--rule)",
          position: "relative",
        }}
      >
        <Box
          style={{
            position: "absolute",
            left: 0,
            top: "-1px",
            width: "4rem",
            height: "3px",
            background: "var(--action)",
          }}
        />
      </Box>
    </Stack>
  );
}
