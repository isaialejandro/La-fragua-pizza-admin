/**
 * Reports: the week by day, the best sellers, and how people paid.
 *
 * Laid out from the approved template (docs/design/mockups/reportes.html).
 *
 * The period filters the daily takings only: the best sellers and the payments
 * are fixtures for the full week, and say so.
 *
 * **Preview.** Placeholder figures; a manager must not act on them.
 */

import { useState } from "react";

import { BarChart } from "@/components/charts/BarChart";
import { DonutChart } from "@/components/charts/DonutChart";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/StateMessage";
import { useDialog } from "@/components/useDialog";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDay, formatMoney } from "@/lib/format";
import { fromCents, sumCents, toCents } from "@/lib/money";
import { PAYMENT_MIX, SALES_BY_DAY, TOP_ITEMS } from "@/mock/shop";

import { PeriodForm, type Period } from "./PeriodForm";

const WEEK: Period = {
  from: SALES_BY_DAY[0]?.day ?? "",
  to: SALES_BY_DAY[SALES_BY_DAY.length - 1]?.day ?? "",
};

export function ReportsPage() {
  const { t, locale } = useI18n();
  const [period, setPeriod] = useState<Period>(WEEK);
  const periodForm = useDialog<never>();

  const full = period.from === WEEK.from && period.to === WEEK.to;
  const days = SALES_BY_DAY.filter((d) => d.day >= period.from && d.day <= period.to);
  const weekCents = sumCents(days.map((d) => toCents(d.amount)));
  const peak = Math.max(...days.map((d) => toCents(d.amount)), 0);
  const soldTotal = TOP_ITEMS.reduce((sum, item) => sum + toCents(item.revenue), 0);
  const bestDay = days.find((d) => toCents(d.amount) === peak);
  const paymentTotal = sumCents(PAYMENT_MIX.map((m) => toCents(m.amount)));
  const fullWeekNote = full ? null : <span className="hint">{t("reports.fullWeek")}</span>;
  const delta = (value: string) =>
    full ? (
      <div className="d">
        <b>{value}</b> {t("reports.vsLastWeek")}
      </div>
    ) : null;

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.reports")}
        eyebrow={t("nav.section.insight")}
        caption={t("reports.caption")}
        preview
        actions={
          <button type="button" className="btn" onClick={() => periodForm.show()}>
            {t("reports.period", {
              from: formatDay(period.from, locale),
              to: formatDay(period.to, locale),
            })}
          </button>
        }
      />

      {days.length === 0 ? (
        <EmptyState title={t("reports.noDays.title")} hint={t("reports.noDays.hint")} />
      ) : (
        <div className="grid-stats">
          <div className="stat">
            <div className="k">{t(full ? "reports.weekTakings" : "reports.periodTakings")}</div>
            <div className="figure">{formatMoney(fromCents(weekCents))}</div>
            {delta("+9.6%")}
          </div>
          <div className="stat">
            <div className="k">{t("reports.bestDay")}</div>
            <div className="figure">{bestDay ? formatDay(bestDay.day, locale) : "—"}</div>
          </div>
          <div className="stat">
            <div className="k">{t("reports.averageDay")}</div>
            <div className="figure">
              {formatMoney(fromCents(Math.round(weekCents / days.length)))}
            </div>
            {delta("+4.2%")}
          </div>
        </div>
      )}

      <div className="split">
        <section className="panel" aria-labelledby="by-day">
          <header>
            <h2 id="by-day">{t("reports.byDay")}</h2>
          </header>
          <div className="body">
            <BarChart
              caption={t("reports.byDay")}
              categoryHeader={t("reports.day")}
              valueHeader={t("dashboard.takings")}
              bars={days.map((d) => ({
                label: formatDay(d.day, locale, { weekday: "short", day: "numeric" }),
                value: toCents(d.amount),
                display: formatMoney(d.amount),
              }))}
            />
          </div>
        </section>

        <section className="panel" aria-labelledby="mix">
          <header>
            <h2 id="mix">{t("dashboard.paymentMix")}</h2>
            {fullWeekNote}
          </header>
          <div className="body">
            <DonutChart
              caption={t("dashboard.paymentMix")}
              slices={PAYMENT_MIX.map((m) => ({
                label: t(`pos.pay.${m.method}` as MessageKey),
                value: toCents(m.amount),
                display: `${Math.round((toCents(m.amount) / paymentTotal) * 100)}%`,
              }))}
            />
          </div>
        </section>
      </div>

      <section className="panel" aria-labelledby="best">
        <header>
          <h2 id="best">{t("reports.bestSellers")}</h2>
          {fullWeekNote}
        </header>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("dashboard.item")}</th>
                <th className="r">{t("reports.unitsSold")}</th>
                <th className="r">{t("dashboard.revenue")}</th>
                <th className="r">{t("reports.sharePercent")}</th>
              </tr>
            </thead>
            <tbody>
              {TOP_ITEMS.map((item) => {
                const revenue = toCents(item.revenue);
                return (
                  <tr key={item.name}>
                    <td data-label={t("dashboard.item")}>{item.name}</td>
                    <td data-label={t("reports.unitsSold")} className="r num">
                      {item.sold}
                    </td>
                    <td data-label={t("dashboard.revenue")} className="r num">
                      {formatMoney(item.revenue)}
                    </td>
                    <td data-label={t("reports.sharePercent")} className="r num">
                      {((revenue / soldTotal) * 100).toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {periodForm.round > 0 ? (
        <PeriodForm
          key={periodForm.round}
          opened={periodForm.open}
          period={period}
          onApply={setPeriod}
          onClose={periodForm.hide}
        />
      ) : null}
    </div>
  );
}
