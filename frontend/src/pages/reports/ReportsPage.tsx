/**
 * Reports: the week by day, the best sellers, and how people paid.
 *
 * Laid out from the approved template (docs/design/mockups/reportes.html). Every
 * chart has its figures in a table beside it, for a screen reader and for a
 * manager who wants the exact number.
 *
 * **Preview.** Placeholder figures; a manager must not act on them.
 */

import { PageHeader } from "@/components/PageHeader";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDay, formatMoney } from "@/lib/format";
import { fromCents, sumCents, toCents } from "@/lib/money";
import { PAYMENT_MIX, SALES_BY_DAY, TOP_ITEMS } from "@/mock/shop";

export function ReportsPage() {
  const { t, locale } = useI18n();

  const weekCents = sumCents(SALES_BY_DAY.map((d) => toCents(d.amount)));
  const peak = Math.max(...SALES_BY_DAY.map((d) => toCents(d.amount)));
  const soldTotal = TOP_ITEMS.reduce((sum, item) => sum + toCents(item.revenue), 0);
  const bestDay = SALES_BY_DAY.find((d) => toCents(d.amount) === peak);
  const paymentTotal = sumCents(PAYMENT_MIX.map((m) => toCents(m.amount)));

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.reports")}
        eyebrow={t("nav.section.insight")}
        caption={t("reports.caption")}
        preview
      />

      <div className="grid-stats">
        <div className="stat">
          <div className="k">{t("reports.weekTakings")}</div>
          <div className="figure">{formatMoney(fromCents(weekCents))}</div>
          <div className="d">
            <b>+9.6%</b> {t("reports.vsLastWeek")}
          </div>
        </div>
        <div className="stat">
          <div className="k">{t("reports.bestDay")}</div>
          <div className="figure">{bestDay ? formatDay(bestDay.day, locale) : "—"}</div>
        </div>
        <div className="stat">
          <div className="k">{t("reports.averageDay")}</div>
          <div className="figure">
            {formatMoney(fromCents(Math.round(weekCents / SALES_BY_DAY.length)))}
          </div>
          <div className="d">
            <b>+4.2%</b> {t("reports.vsLastWeek")}
          </div>
        </div>
      </div>

      <div className="split">
        <section className="panel" aria-labelledby="by-day">
          <header>
            <h2 id="by-day" style={{ fontSize: "1.1rem" }}>
              {t("reports.byDay")}
            </h2>
          </header>
          <div className="body">
            <div className="bars" role="img" aria-label={t("reports.byDay")}>
              {SALES_BY_DAY.map((d) => {
                const cents = toCents(d.amount);
                return (
                  <div
                    key={d.day}
                    className={cents === peak ? "peak" : undefined}
                    style={{ height: `${(cents / peak) * 100}%` }}
                  >
                    <span>{formatDay(d.day, locale, { weekday: "short" })}</span>
                  </div>
                );
              })}
            </div>
            <details>
              <summary className="hint" style={{ cursor: "pointer" }}>
                {t("reports.asTable")}
              </summary>
              <div className="tbl-wrap" style={{ marginTop: 8 }}>
                <table className="tbl" aria-label={t("reports.byDay")}>
                  <thead>
                    <tr>
                      <th>{t("reports.day")}</th>
                      <th className="r">{t("dashboard.takings")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SALES_BY_DAY.map((d) => (
                      <tr key={d.day}>
                        <th scope="row">{formatDay(d.day, locale)}</th>
                        <td className="r num">{formatMoney(d.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </section>

        <section className="panel" aria-labelledby="mix">
          <header>
            <h2 id="mix" style={{ fontSize: "1.1rem" }}>
              {t("dashboard.paymentMix")}
            </h2>
          </header>
          <div className="body">
            <div className="bars-h">
              {PAYMENT_MIX.map((m) => {
                const share = Math.round((toCents(m.amount) / paymentTotal) * 100);
                return (
                  <div className="bar-row" key={m.method}>
                    <span>{t(`pos.pay.${m.method}` as MessageKey)}</span>
                    <span className="track">
                      <i style={{ width: `${share}%` }} />
                    </span>
                    <span className="num">{share}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      <section className="panel" aria-labelledby="best">
        <header>
          <h2 id="best" style={{ fontSize: "1.1rem" }}>
            {t("reports.bestSellers")}
          </h2>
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
    </div>
  );
}
