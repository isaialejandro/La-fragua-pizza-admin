/**
 * Orders: every ticket of the shift, and what happened to it.
 *
 * A table with a status filter above it and a detail panel beside it -- the
 * same shape as the catalogue lists, on purpose. Two list screens that behave
 * differently are two things to learn.
 *
 * The filter is component state rather than the URL here, because these rows
 * are placeholder data and a shareable link to a filtered view of examples
 * would be a link that promises more than it delivers. When the endpoint
 * lands this moves into the router's search params like the catalogue's.
 *
 * **Preview.** Placeholder tickets; nothing here can be changed.
 */

import { Button, Drawer, Group, Stack, Table, Text } from "@mantine/core";
import { useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { ORDERS, type Order, type OrderStatus } from "@/mock/shop";
import { STATUS_LABEL, STATUS_TONE } from "./status";

/** "All", then the statuses worth filtering by on a busy night. */
const FILTERS: readonly (OrderStatus | "all")[] = ["all", "preparing", "ready", "paid", "void"];

export function OrdersPage() {
  const { t } = useI18n();
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [selected, setSelected] = useState<Order | null>(null);

  const rows = filter === "all" ? ORDERS : ORDERS.filter((order) => order.status === filter);

  function where(order: Order): string {
    return order.table === null
      ? t(`order.channel.${order.channel}` as MessageKey)
      : t("order.table", { number: String(order.table) });
  }

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.orders")}
        eyebrow={t("nav.section.operate")}
        caption={t("orders.caption")}
        preview
      />

      <Group gap="var(--space-2)" role="group" aria-label={t("orders.filterLabel")}>
        {FILTERS.map((key) => {
          const active = key === filter;
          return (
            <Button
              key={key}
              size="sm"
              variant={active ? "filled" : "default"}
              aria-pressed={active}
              onClick={() => setFilter(key)}
            >
              {key === "all" ? t("filter.all") : t(STATUS_LABEL[key])}
            </Button>
          );
        })}
      </Group>

      <Table.ScrollContainer minWidth={760}>
        <Table highlightOnHover striped="even">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t("order.id")}</Table.Th>
              <Table.Th>{t("order.where")}</Table.Th>
              <Table.Th>{t("order.status")}</Table.Th>
              <Table.Th ta="right">{t("order.items")}</Table.Th>
              <Table.Th ta="right">{t("order.age")}</Table.Th>
              <Table.Th>{t("order.server")}</Table.Th>
              <Table.Th ta="right">{t("order.total")}</Table.Th>
              <Table.Th>
                <span className="visually-hidden">t("catalog.col.actions")</span>
              </Table.Th>
            </Table.Tr>
          </Table.Thead>

          <Table.Tbody>
            {rows.map((order) => (
              <Table.Tr key={order.id}>
                <Table.Td>
                  <Text size="sm" fw={600} className="numeric">
                    {order.id}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{where(order)}</Text>
                </Table.Td>
                <Table.Td>
                  <StatusBadge tone={STATUS_TONE[order.status]}>
                    {t(STATUS_LABEL[order.status])}
                  </StatusBadge>
                </Table.Td>
                <Table.Td ta="right">
                  <span className="numeric">{order.items}</span>
                </Table.Td>
                <Table.Td ta="right">
                  <span className="numeric">{t("order.minutes", { n: String(order.age) })}</span>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{order.server}</Text>
                </Table.Td>
                <Table.Td ta="right">
                  <span className="numeric">{formatMoney(order.total)}</span>
                </Table.Td>
                <Table.Td>
                  <Button
                    variant="subtle"
                    size="compact-sm"
                    aria-label={t("orders.view", { id: order.id })}
                    onClick={() => setSelected(order)}
                  >
                    {t("action.view")}
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      {rows.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("orders.noneWithStatus")}
        </Text>
      ) : null}

      <Drawer
        opened={selected !== null}
        onClose={() => setSelected(null)}
        position="right"
        title={selected ? t("orders.detail", { id: selected.id }) : ""}
      >
        {selected ? (
          <Stack gap="var(--space-4)">
            <Group justify="space-between">
              <Text c="dimmed">{t("order.where")}</Text>
              <Text fw={600}>{where(selected)}</Text>
            </Group>
            <Group justify="space-between">
              <Text c="dimmed">{t("order.status")}</Text>
              <StatusBadge tone={STATUS_TONE[selected.status]}>
                {t(STATUS_LABEL[selected.status])}
              </StatusBadge>
            </Group>
            <Group justify="space-between">
              <Text c="dimmed">{t("order.server")}</Text>
              <Text fw={600}>{selected.server}</Text>
            </Group>
            <Group justify="space-between">
              <Text c="dimmed">{t("order.items")}</Text>
              <Text fw={600} className="numeric">
                {selected.items}
              </Text>
            </Group>
            <Group justify="space-between">
              <Text c="dimmed">{t("order.total")}</Text>
              <Text fw={650} fz="var(--text-lead)" className="numeric">
                {formatMoney(selected.total)}
              </Text>
            </Group>

            <Text size="xs" c="dimmed">
              {t("orders.detailPreviewNote")}
            </Text>
          </Stack>
        ) : null}
      </Drawer>
    </Stack>
  );
}
