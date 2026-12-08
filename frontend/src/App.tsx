/**
 * The app shell.
 *
 * Semantic landmarks (`header`, `nav`, `main`) rather than a stack of divs, so
 * a screen reader can jump between regions. One nav item today; the markup is
 * already shaped for more.
 */

import { Anchor, Box, Container, Group, Text } from "@mantine/core";

import { usePageParam } from "@/hooks/useSearchParam";
import { IngredientsPage } from "@/pages/IngredientsPage";

function Brand() {
  return (
    <Group gap="sm" wrap="nowrap" align="baseline">
      {/* The forge mark: a struck-anvil glyph, not a pizza cliche. */}
      <Box
        aria-hidden="true"
        style={{
          width: "0.875rem",
          height: "0.875rem",
          background: "var(--color-accent)",
          clipPath: "polygon(0 35%, 100% 0, 85% 65%, 15% 100%)",
        }}
      />
      <Text
        component="span"
        fw={700}
        style={{
          letterSpacing: "var(--tracking-tight)",
          fontSize: "var(--text-lead)",
        }}
      >
        La Fragua
      </Text>
      <Text
        component="span"
        size="xs"
        c="dimmed"
        tt="uppercase"
        style={{ letterSpacing: "var(--tracking-wide)" }}
      >
        Administración
      </Text>
    </Group>
  );
}

export function App() {
  const [page, setPage] = usePageParam();

  return (
    <>
      <Box
        component="header"
        style={{
          borderBottom: "1px solid var(--color-border)",
          background: "var(--color-surface)",
          position: "sticky",
          top: 0,
          zIndex: 10,
        }}
      >
        <Container size="xl" py="var(--space-3)">
          <Group justify="space-between" wrap="nowrap">
            <Brand />

            <nav aria-label="Navegación principal">
              <Group gap="var(--space-4)">
                <Anchor
                  href="/"
                  fw={600}
                  size="sm"
                  underline="never"
                  aria-current="page"
                  style={{
                    color: "var(--color-accent)",
                    // 44px tap target without changing the visual height.
                    display: "inline-flex",
                    alignItems: "center",
                    minHeight: "var(--touch-min)",
                  }}
                >
                  Ingredientes
                </Anchor>
                <Anchor
                  href="/admin/"
                  size="sm"
                  underline="never"
                  c="dimmed"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    minHeight: "var(--touch-min)",
                  }}
                >
                  Panel
                </Anchor>
              </Group>
            </nav>
          </Group>
        </Container>
      </Box>

      <Container component="main" size="xl" py="var(--space-8)">
        <IngredientsPage page={page} onPageChange={setPage} />
      </Container>
    </>
  );
}
