/**
 * Reports: the week behind the shift.
 *
 * The dashboard answers "how is today going"; this answers "how is the shop
 * doing". Same components, longer window -- a second chart library for a
 * second time range would be two systems to maintain.
 *
 * **Preview.** Placeholder figures. A report nobody can trace to a transaction
 * is a report nobody should act on, so the badge stays until the ledger does.
 */

import { Grid, SimpleGrid, Stack, Table, Text } from "@mantine/core";

import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatTile } from "@/components/StatTile";
import { BarChart } from "@/components/charts/BarChart";
import { DonutChart } from "@/components/charts/DonutChart";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { fromCents, sumCents, toCents } from "@/lib/money";
import { PAYMENT_MIX, SALES_BY_DAY, TOP_ITEMS } from "@/mock/shop";

const PAYMENT_LABEL: Record<(typeof PAYMENT_MIX)[number]["method"], MessageKey> = {
  card: "pay.card",
  cash: "pay.cash",
  transfer: "pay.transfer",
  app: "pay.app",
};

/** Weekday initial from an ISO date, without a date library. */
function weekdayLabel(iso: string, locale: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { weekday: "short" });
}

export function ReportsPage() {
  const { t, locale } = useI18n();

  const week = sumCents(SALES_BY_DAY.map((day) => toCents(day.amount)));
  const best = SALES_BY_DAY.reduce((top, day) =>
    toCents(day.amount) > toCents(top.amount) ? day : top,
  );
  const averageDay = fromCents(Math.round(week / SALES_BY_DAY.length));
  const unitsSold = TOP_ITEMS.reduce((total, item) => total + item.sold, 0);

  return (
    <Stack gap="var(--space-6)">
      <PageHeader
        title={t("nav.reports")}
        eyebrow={t("nav.section.insight")}
        caption={t("reports.caption")}
        preview
      />

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="var(--space-4)">
        <StatTile
          label={t("reports.weekTakings")}
          value={formatMoney(fromCents(week))}
          icon="cash"
          deltaPercent={9.6}
          deltaCaption={t("reports.vsLastWeek")}
        />
        <StatTile
          label={t("reports.averageDay")}
          value={formatMoney(averageDay)}
          icon="reports"
          deltaPercent={4.2}
          deltaCaption={t("reports.vsLastWeek")}
        />
        <StatTile
          label={t("reports.bestDay")}
          value={weekdayLabel(best.day, locale)}
          icon="trendUp"
        />
        <StatTile label={t("reports.unitsSold")} value={String(unitsSold)} icon="package" />
      </SimpleGrid>

      <Grid gap="var(--space-4)">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <SectionCard title={t("reports.byDay")}>
            <BarChart
              caption={t("reports.byDay")}
              valueHeader={t("dashboard.takings")}
              bars={SALES_BY_DAY.map((day) => ({
                label: weekdayLabel(day.day, locale),
                value: toCents(day.amount),
                display: formatMoney(day.amount),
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

        <Grid.Col span={12}>
          <SectionCard title={t("reports.bestSellers")} flush>
            <Table highlightOnHover striped="even">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("dashboard.item")}</Table.Th>
                  <Table.Th ta="right">{t("dashboard.sold")}</Table.Th>
                  <Table.Th ta="right">{t("dashboard.revenue")}</Table.Th>
                  <Table.Th ta="right">{t("reports.sharePercent")}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {TOP_ITEMS.map((item) => {
                  const share =
                    (toCents(item.revenue) /
                      sumCents(TOP_ITEMS.map((other) => toCents(other.revenue)))) *
                    100;

                  return (
                    <Table.Tr key={item.name}>
                      <Table.Td>{item.name}</Table.Td>
                      <Table.Td ta="right">
                        <span className="numeric">{item.sold}</span>
                      </Table.Td>
                      <Table.Td ta="right">
                        <span className="numeric">{formatMoney(item.revenue)}</span>
                      </Table.Td>
                      <Table.Td ta="right">
                        <span className="numeric">{share.toFixed(1)}%</span>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </SectionCard>
        </Grid.Col>
      </Grid>

      <Text size="xs" c="dimmed">
        {t("reports.previewNote")}
      </Text>
    </Stack>
  );
}
