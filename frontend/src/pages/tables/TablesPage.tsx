/**
 * The floor: every table, what state it is in, and for how long.
 *
 * A grid of tiles rather than a drawn floor plan. A real plan has to be
 * authored per shop and maintained when the furniture moves; a grid is read
 * just as fast and is right on the first day.
 *
 * State is carried by a word on every tile, not only by its colour.
 *
 * **Preview.** Placeholder tables; nothing here seats or clears anybody.
 */

import { Card, Group, SimpleGrid, Stack, Text } from "@mantine/core";

import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import type { Tone } from "@/components/tone";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { TABLES, type TableState } from "@/mock/shop";

const STATE_LABEL: Record<TableState, MessageKey> = {
  free: "tables.free",
  seated: "tables.seated",
  ordered: "tables.ordered",
  bill: "tables.bill",
  dirty: "tables.dirty",
};

const STATE_TONE: Record<TableState, Tone> = {
  free: "ok",
  seated: "neutral",
  ordered: "warn",
  bill: "warn",
  dirty: "err",
};

export function TablesPage() {
  const { t } = useI18n();

  const free = TABLES.filter((table) => table.state === "free").length;
  const seats = TABLES.reduce((total, table) => total + table.seats, 0);

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.tables")}
        eyebrow={t("nav.section.operate")}
        caption={t("tables.caption", { free: String(free), seats: String(seats) })}
        preview
      />

      <SimpleGrid cols={{ base: 2, sm: 3, lg: 4, xl: 6 }} spacing="var(--space-4)">
        {TABLES.map((table) => (
          <Card
            key={table.number}
            padding="var(--space-4)"
            radius="md"
            style={{
              background: "var(--surface-raised)",
              border: "1px solid var(--border)",
              boxShadow: "var(--shadow-raised)",
            }}
          >
            <Stack gap="var(--space-3)" align="flex-start">
              <Group justify="space-between" w="100%" wrap="nowrap">
                <Text className="figure" fz="calc(var(--text-subhead) * 1.4)" span>
                  {table.number}
                </Text>
                <Text size="xs" c="dimmed">
                  {t("tables.seats", { n: String(table.seats) })}
                </Text>
              </Group>

              <StatusBadge tone={STATE_TONE[table.state]}>
                {t(STATE_LABEL[table.state])}
              </StatusBadge>

              {table.occupiedFor === undefined ? null : (
                <Text size="xs" c="dimmed">
                  {t("tables.occupiedFor", { n: String(table.occupiedFor) })}
                </Text>
              )}

              {table.total === undefined ? null : (
                <Text size="sm" fw={600} className="numeric">
                  {formatMoney(table.total)}
                </Text>
              )}
            </Stack>
          </Card>
        ))}
      </SimpleGrid>
    </Stack>
  );
}
