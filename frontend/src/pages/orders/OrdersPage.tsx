/**
 * Orders: every ticket of the shift, and what happened to it.
 *
 * Laid out from the approved template (docs/design/mockups/comandas.html): a
 * search, a status filter, a table that becomes labelled cards on a phone, and
 * a detail dialog that uses the template's smoke transition.
 *
 * The filter is component state rather than the URL here, because these rows
 * are placeholder data and a shareable link to a filtered view of examples
 * would promise more than it delivers. When the endpoint lands this moves into
 * the router's search params, like the catalogue's.
 *
 * **Preview.** Placeholder tickets; nothing here can be changed.
 */

import { useMemo, useState } from "react";

import { PageHeader } from "@/components/PageHeader";
import { useLast } from "@/components/useLast";
import { SmokeDialog } from "@/components/SmokeDialog";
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
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Order | null>(null);
  // Kept while the dialog leaves, so it does not empty as it fades.
  const view = useLast(selected);

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return ORDERS.filter((order) => filter === "all" || order.status === filter).filter(
      (order) =>
        term === "" ||
        `${order.id} ${order.server} ${where(order, t)}`.toLowerCase().includes(term),
    );
  }, [filter, query, t]);

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.orders")}
        eyebrow={t("nav.section.operate")}
        caption={t("orders.caption")}
        preview
      />

      <section className="panel">
        <header>
          <label className="search" style={{ flex: "1 1 260px" }}>
            <span className="sr">{t("orders.search")}</span>
            <input
              type="search"
              value={query}
              placeholder={t("orders.searchPlaceholder")}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </label>
          <span className="hint" aria-live="polite">
            {rows.length} / {ORDERS.length}
          </span>
        </header>

        <div className="body" style={{ paddingBottom: 0 }}>
          <div className="toolbar" role="group" aria-label={t("orders.filterLabel")}>
            {FILTERS.map((key) => (
              <button
                key={key}
                type="button"
                className="chip"
                aria-pressed={key === filter}
                onClick={() => setFilter(key)}
              >
                {key === "all" ? t("filter.all") : t(STATUS_LABEL[key])}
              </button>
            ))}
          </div>
        </div>

        <div className="tbl-wrap" style={{ marginTop: "var(--gap)" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("order.id")}</th>
                <th>{t("order.where")}</th>
                <th>{t("order.status")}</th>
                <th className="r">{t("order.items")}</th>
                <th className="r">{t("order.age")}</th>
                <th>{t("order.server")}</th>
                <th className="r">{t("order.total")}</th>
                <th>
                  <span className="visually-hidden">{t("orders.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((order) => (
                <tr key={order.id}>
                  <td data-label={t("order.id")} className="num">
                    {order.id}
                  </td>
                  <td data-label={t("order.where")}>{where(order, t)}</td>
                  <td data-label={t("order.status")}>
                    <StatusBadge tone={STATUS_TONE[order.status]}>
                      {t(STATUS_LABEL[order.status])}
                    </StatusBadge>
                  </td>
                  <td data-label={t("order.items")} className="r num">
                    {order.items}
                  </td>
                  <td data-label={t("order.age")} className="r num">
                    {t("order.minutes", { n: String(order.age) })}
                  </td>
                  <td data-label={t("order.server")}>{order.server}</td>
                  <td data-label={t("order.total")} className="r num">
                    {formatMoney(order.total)}
                  </td>
                  <td className="noLabel">
                    <div className="acts">
                      <button
                        type="button"
                        className="btn sm"
                        aria-label={t("orders.view", { id: order.id })}
                        onClick={() => setSelected(order)}
                      >
                        {t("action.view")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <div className="empty">{t("orders.noneWithStatus")}</div>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <SmokeDialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={view ? t("orders.detail", { id: view.id }) : ""}
        footer={
          <button type="button" className="btn" data-close onClick={() => setSelected(null)}>
            {t("action.cancel")}
          </button>
        }
      >
        {view ? (
          <div className="list">
            <Row label={t("order.where")} value={where(view, t)} />
            <Row
              label={t("order.status")}
              value={
                <StatusBadge tone={STATUS_TONE[view.status]}>
                  {t(STATUS_LABEL[view.status])}
                </StatusBadge>
              }
            />
            <Row label={t("order.server")} value={view.server} />
            <Row label={t("order.items")} value={String(view.items)} />
            <div className="trow big">
              <span>{t("order.total")}</span>
              <span className="figure">{formatMoney(view.total)}</span>
            </div>
            <p className="hint">{t("orders.detailPreviewNote")}</p>
          </div>
        ) : null}
      </SmokeDialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="trow">
      <span>{label}</span>
      <span style={{ color: "var(--text)", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

/** Where an order was taken: a table number, or its channel. */
function where(
  order: Order,
  t: (key: MessageKey, params?: Record<string, string>) => string,
): string {
  return order.table === null
    ? t(`order.channel.${order.channel}` as MessageKey)
    : t("order.table", { number: String(order.table) });
}
