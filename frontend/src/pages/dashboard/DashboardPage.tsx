/**
 * The dashboard: the shift at a glance.
 *
 * Four figures across the top because that is what fits on a tablet without
 * scrolling, then the shape of the day, then what sold. Deliberately not a
 * wall of widgets -- a dashboard nobody can read in ten seconds is a dashboard
 * nobody reads.
 *
 * **Preview.** Every figure here is an example until the sales endpoints
 * exist. The badge in the header says so, and so does the sidebar.
 */

import { Grid, Group, SimpleGrid, Stack, Table, Text } from "@mantine/core";

import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatTile } from "@/components/StatTile";
import { StatusBadge } from "@/components/StatusBadge";
import { BarChart } from "@/components/charts/BarChart";
import { DonutChart } from "@/components/charts/DonutChart";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { fromCents, sumCents, toCents } from "@/lib/money";
import { ORDERS, PAYMENT_MIX, SALES_BY_HOUR, TOP_ITEMS } from "@/mock/shop";
import { STATUS_LABEL, STATUS_TONE } from "../orders/status";

const PAYMENT_LABEL: Record<(typeof PAYMENT_MIX)[number]["method"], MessageKey> = {
  card: "pay.card",
  cash: "pay.cash",
  transfer: "pay.transfer",
  app: "pay.app",
};

export function DashboardPage() {
  const { t } = useI18n();

  // Derived during render, not stored: these are a function of the data.
  const takings = sumCents(SALES_BY_HOUR.map((hour) => toCents(hour.amount)));
  const paidOrders = ORDERS.filter((order) => order.status === "paid");
  const ticketCount = 184;
  const averageTicket = fromCents(Math.round(takings / ticketCount));
  const openTickets = ORDERS.filter((order) => order.status !== "paid" && order.status !== "void");

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.dashboard")}
        eyebrow={t("nav.section.operate")}
        caption={t("dashboard.caption")}
        preview
      />

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="var(--space-4)">
        <StatTile
          label={t("dashboard.takings")}
          value={formatMoney(fromCents(takings))}
          icon="cash"
          deltaPercent={12.4}
          deltaCaption={t("stat.vsYesterday")}
        />
        <StatTile
          label={t("dashboard.tickets")}
          value={String(ticketCount)}
          icon="orders"
          deltaPercent={8.1}
          deltaCaption={t("stat.vsYesterday")}
        />
        <StatTile
          label={t("dashboard.averageTicket")}
          value={formatMoney(averageTicket)}
          icon="reports"
          deltaPercent={3.9}
          deltaCaption={t("stat.vsYesterday")}
        />
        <StatTile
          label={t("dashboard.voided")}
          value={String(ORDERS.filter((order) => order.status === "void").length)}
          icon="alert"
          deltaPercent={-1.2}
          deltaCaption={t("stat.vsYesterday")}
          upIsBad
        />
      </SimpleGrid>

      <Grid gap="var(--space-4)">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <SectionCard title={t("dashboard.byHour")}>
            <BarChart
              caption={t("dashboard.byHour")}
              valueHeader={t("dashboard.takings")}
              bars={SALES_BY_HOUR.map((hour) => ({
                label: `${hour.hour}h`,
                value: toCents(hour.amount),
                display: formatMoney(hour.amount),
              }))}
            />
          </SectionCard>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <SectionCard title={t("dashboard.paymentMix")}>
            <DonutChart
              caption={t("dashboard.paymentMix")}
              slices={PAYMENT_MIX.map((entry) => ({
                label: t(PAYMENT_LABEL[entry.method]),
                value: toCents(entry.amount),
                display: formatMoney(entry.amount),
              }))}
            />
          </SectionCard>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 6 }}>
          <SectionCard title={t("dashboard.topItems")} flush>
            <Table highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("dashboard.item")}</Table.Th>
                  <Table.Th ta="right">{t("dashboard.sold")}</Table.Th>
                  <Table.Th ta="right">{t("dashboard.revenue")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {TOP_ITEMS.map((item) => (
                  <Table.Tr key={item.name}>
                    <Table.Td>{item.name}</Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">{item.sold}</span>
                    </Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">{formatMoney(item.revenue)}</span>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </SectionCard>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 6 }}>
          <SectionCard title={t("dashboard.openTickets")} flush>
            <Table highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("order.id")}</Table.Th>
                  <Table.Th>{t("order.where")}</Table.Th>
                  <Table.Th>{t("order.status")}</Table.Th>
                  <Table.Th ta="right">{t("order.total")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {openTickets.map((order) => (
                  <Table.Tr key={order.id}>
                    <Table.Td>
                      <Text size="sm" fw={600} className="numeric">
                        {order.id}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {order.table === null
                          ? t(`order.channel.${order.channel}` as MessageKey)
                          : t("order.table", { number: String(order.table) })}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge tone={STATUS_TONE[order.status]}>
                        {t(STATUS_LABEL[order.status])}
                      </StatusBadge>
                    </Table.Td>
                    <Table.Td ta="right">
                      <span className="numeric">{formatMoney(order.total)}</span>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>

            {openTickets.length === 0 ? (
              <Group p="var(--space-4)">
                <Text size="sm" c="dimmed">
                  {t("dashboard.noOpenTickets")}
                </Text>
              </Group>
            ) : null}
          </SectionCard>
        </Grid.Col>
      </Grid>

      <Text size="xs" c="dimmed">
        {t("dashboard.paidNote", { count: String(paidOrders.length) })}
      </Text>
    </Stack>
  );
}
