/**
 * The day at a glance: takings, tickets, the hours, what sold, how it was paid.
 *
 * Laid out from the approved template (docs/design/mockups/resumen.html). Every
 * chart comes with its figures in a table, so the numbers are never only in a picture.
 *
 * **Preview.** Placeholder figures; a manager must not act on them.
 */

import { Can } from "@/auth/Can";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney } from "@/lib/format";
import { fromCents, sumCents, toCents } from "@/lib/money";
import { ORDERS, PAYMENT_MIX, SALES_BY_HOUR, TOP_ITEMS } from "@/mock/shop";

import { STATUS_LABEL, STATUS_TONE } from "../orders/status";
import { WasteCostPanel } from "./WasteCostPanel";

export function DashboardPage() {
  const { t } = useI18n();
  const { can } = useAuth();

  const takingsCents = sumCents(SALES_BY_HOUR.map((h) => toCents(h.amount)));
  const takings = fromCents(takingsCents);
  const open = ORDERS.filter((o) => o.status === "preparing" || o.status === "ready");
  const paid = ORDERS.filter((o) => o.status === "paid");
  const peak = Math.max(...SALES_BY_HOUR.map((h) => toCents(h.amount)));
  const topSold = Math.max(...TOP_ITEMS.map((i) => i.sold));
  const paidCents = sumCents(paid.map((o) => toCents(o.total)));
  const average = paid.length ? fromCents(Math.round(paidCents / paid.length)) : "0.00";

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.dashboard")}
        eyebrow={t("nav.section.operate")}
        caption={t("dashboard.caption")}
        preview={can("inventory.view_cost") ? "partly" : true}
      />

      <Can permission="inventory.view_cost">
        <WasteCostPanel />
      </Can>

      <div className="grid-stats">
        <div className="stat">
          <div className="k">{t("dashboard.takings")}</div>
          <div className="figure">{formatMoney(takings)}</div>
          <div className="d">
            <b>+12.4%</b> {t("stat.vsYesterday")}
          </div>
        </div>
        <div className="stat">
          <div className="k">{t("dashboard.tickets")}</div>
          <div className="figure">{ORDERS.length}</div>
          <div className="d">
            <b>+8.1%</b> {t("stat.vsYesterday")}
          </div>
          <div className="d">{t("dashboard.paidNote", { count: String(paid.length) })}</div>
        </div>
        <div className="stat">
          <div className="k">{t("dashboard.averageTicket")}</div>
          <div className="figure">{formatMoney(average)}</div>
          <div className="d">
            <b>+3.9%</b> {t("stat.vsYesterday")}
          </div>
        </div>
        <div className="stat">
          <div className="k">{t("dashboard.voided")}</div>
          <div className="figure">{ORDERS.filter((o) => o.status === "void").length}</div>
        </div>
      </div>

      <div className="split">
        <section className="panel" aria-labelledby="by-hour">
          <header>
            <h2 id="by-hour" style={{ fontSize: "1.1rem" }}>
              {t("dashboard.byHour")}
            </h2>
          </header>
          <div className="body">
            <div className="bars" role="img" aria-label={t("dashboard.byHour")}>
              {SALES_BY_HOUR.map((h) => {
                const cents = toCents(h.amount);
                return (
                  <div
                    key={h.hour}
                    className={cents === peak ? "peak" : undefined}
                    style={{ height: `${(cents / peak) * 100}%` }}
                  >
                    <span>{h.hour}h</span>
                  </div>
                );
              })}
            </div>
            <details>
              <summary className="hint" style={{ cursor: "pointer" }}>
                {t("reports.asTable")}
              </summary>
              <div className="tbl-wrap" style={{ marginTop: 8 }}>
                <table className="tbl" aria-label={t("dashboard.byHour")}>
                  <thead>
                    <tr>
                      <th>{t("dashboard.hour")}</th>
                      <th className="r">{t("dashboard.takings")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SALES_BY_HOUR.map((h) => (
                      <tr key={h.hour}>
                        <th scope="row">{h.hour}h</th>
                        <td data-label={t("dashboard.takings")} className="r num">
                          {formatMoney(h.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </section>

        <section className="panel" aria-labelledby="open-title">
          <header>
            <h2 id="open-title" style={{ fontSize: "1.1rem" }}>
              {t("dashboard.openTickets")}
            </h2>
          </header>
          <div className="body flush">
            {open.length === 0 ? (
              <div className="empty">{t("dashboard.noOpenTickets")}</div>
            ) : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t("order.id")}</th>
                      <th>{t("order.where")}</th>
                      <th>{t("order.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {open.map((o) => (
                      <tr key={o.id}>
                        <td data-label={t("order.id")} className="num">
                          {o.id}
                        </td>
                        <td data-label={t("order.where")}>
                          {o.table === null
                            ? t(`order.channel.${o.channel}` as MessageKey)
                            : t("order.table", { number: String(o.table) })}
                        </td>
                        <td data-label={t("order.status")}>
                          <StatusBadge tone={STATUS_TONE[o.status]}>
                            {t(STATUS_LABEL[o.status])}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="split even">
        <section className="panel" aria-labelledby="top-items">
          <header>
            <h2 id="top-items" style={{ fontSize: "1.1rem" }}>
              {t("dashboard.topItems")}
            </h2>
          </header>
          <div className="body">
            <div className="bars-h">
              {TOP_ITEMS.map((item) => (
                <div className="bar-row" key={item.name}>
                  <span>{item.name}</span>
                  <span className="track">
                    <i style={{ width: `${(item.sold / topSold) * 100}%` }} />
                  </span>
                  <span className="num">{item.sold}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="panel" aria-labelledby="mix">
          <header>
            <h2 id="mix" style={{ fontSize: "1.1rem" }}>
              {t("dashboard.paymentMix")}
            </h2>
          </header>
          <div className="body">
            <div className="list">
              {PAYMENT_MIX.map((m) => (
                <div className="trow" key={m.method}>
                  <span>{t(`pos.pay.${m.method}` as MessageKey)}</span>
                  <span className="num">{formatMoney(m.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
