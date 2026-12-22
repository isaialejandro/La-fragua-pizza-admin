/**
 * The frame the three session-less screens share: sign in, ask for a reset
 * link, set a new password.
 *
 * Extracted at the second caller, not the first. It carries the `main`
 * landmark and the `h1`, so each screen inside it is a heading and a form
 * rather than a layout.
 */

import { Box, Paper, Stack, Title } from "@mantine/core";
import type { ReactNode } from "react";

import { Brand } from "@/shell/Brand";

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "var(--space-4)",
      }}
    >
      <Paper
        component="main"
        withBorder
        p="var(--space-8)"
        style={{
          width: "min(26rem, 100%)",
          background: "var(--surface-raised)",
          borderColor: "var(--border)",
        }}
      >
        <Stack gap="var(--space-6)">
          <Brand />
          <Title order={1} style={{ fontSize: "var(--text-title)" }}>
            {title}
          </Title>
          {children}
        </Stack>
      </Paper>
    </Box>
  );
}
