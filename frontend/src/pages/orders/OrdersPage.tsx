/**
 * Registered orders. Whoever takes orders sees prices and IVA; the frozen costs are a
 * second request, made only for someone who may see them (the server enforces it).
 */

import { useState } from "react";

import { useOrderCosts, useOrders, type Order } from "@/api/sales";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { SmokeDialog } from "@/components/SmokeDialog";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useDialog } from "@/components/useDialog";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDay, formatMoney } from "@/lib/format";
import { shiftDecimal } from "@/lib/units";
import { BreakdownList } from "@/pages/costing/BreakdownList";

type Translate = (key: MessageKey, params?: Record<string, string>) => string;

function where(order: Order, t: Translate): string {
  if (order.order_type === "table") return t("order.table", { number: order.table ?? "" });
  return t(order.order_type === "togo" ? "pos.type.togo" : "pos.type.delivery");
}

const PAYMENT: Record<Order["payment_method"], MessageKey> = {
  cash: "pos.pay.cash",
  card: "pos.pay.card",
  transfer: "pos.transfer",
};

export function OrdersPage() {
  const { t, locale } = useI18n();
  const [page, setPage] = useState(1);
  const query = useOrders(page);
  const detail = useDialog<Order>();
  const rows = query.data?.rows ?? [];

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.orders")}
        eyebrow={t("nav.section.operate")}
        caption={t("orders.caption")}
      />
      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("orders.empty")} hint={t("orders.emptyHint")} />
      ) : null}
      {rows.length > 0 ? (
        <>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("order.id")}</th>
                  <th>{t("inv.date")}</th>
                  <th>{t("order.where")}</th>
                  <th>{t("order.customer")}</th>
                  <th className="r">{t("order.items")}</th>
                  <th className="r">{t("order.total")}</th>
                  <th>
                    <span className="sr">{t("orders.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr key={order.id}>
                    <td data-label={t("order.id")} className="num">
                      {order.folio}
                    </td>
                    <td data-label={t("inv.date")}>{formatDay(order.business_date, locale)}</td>
                    <td data-label={t("order.where")}>{where(order, t)}</td>
                    <td data-label={t("order.customer")}>{order.customer_name || "—"}</td>
                    <td data-label={t("order.items")} className="r num">
                      {order.lines.reduce((count, line) => count + line.quantity, 0)}
                    </td>
                    <td data-label={t("order.total")} className="r num">
                      {formatMoney(order.total)}
                    </td>
                    <td className="noLabel">
                      <div className="acts">
                        <button
                          type="button"
                          className="btn sm"
                          aria-label={t("orders.view", { id: order.folio })}
                          onClick={() => detail.show(order)}
                        >
                          {t("action.view")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={page}
            pages={query.data?.meta.pages ?? 1}
            label={t("nav.orders")}
            onChange={setPage}
          />
        </>
      ) : null}
      {detail.value ? (
        <OrderDialog open={detail.open} order={detail.value} onClose={detail.hide} />
      ) : null}
    </div>
  );
}

function OrderDialog({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { can } = useAuth();
  const seesCosts = can("sales.view_costing");
  const costs = useOrderCosts(order.id, seesCosts);
  const amounts: [string, string][] = [
    [t("pos.subtotal"), order.subtotal],
    [t("pos.discount"), order.discount],
    [t("pos.tax", { rate: shiftDecimal(order.iva_percent, 0) }), order.tax],
    [t("pos.tip"), order.tip],
  ];

  return (
    <SmokeDialog
      open={open}
      onClose={onClose}
      title={t("orders.detail", { id: order.folio })}
      subtitle={`${where(order, t)} · ${t(PAYMENT[order.payment_method])}`}
      footer={
        <button type="button" className="btn" data-close onClick={onClose}>
          {t("action.close")}
        </button>
      }
    >
      <div className="content-stack">
        {order.address ? <p className="hint">{order.address}</p> : null}
        {order.kitchen_note ? <p className="hint">{order.kitchen_note}</p> : null}
        {order.lines.map((line, index) => {
          const cost = costs.data?.lines[index];
          return (
            <div key={line.id}>
              <div className="trow">
                <span>{`${line.quantity} × ${line.name}`}</span>
                <span className="num">{formatMoney(line.unit_price)}</span>
              </div>
              {line.options.length ? (
                <p className="hint">{line.options.map((option) => option.name).join(" · ")}</p>
              ) : null}
              {line.note ? <p className="hint">{line.note}</p> : null}
              {cost?.breakdown ? (
                <details>
                  <summary>{t("cost.summary")}</summary>
                  <BreakdownList figures={cost.breakdown} />
                </details>
              ) : cost ? (
                <p className="hint">{t("cost.notCosted")}</p>
              ) : null}
            </div>
          );
        })}
        {costs.data && order.discount_percent > 0 ? (
          <p className="hint">{t("cost.beforeDiscount")}</p>
        ) : null}
        {costs.isError ? <ErrorState error={costs.error} /> : null}
        <div>
          {amounts.map(([label, amount]) => (
            <div className="trow" key={label}>
              <span>{label}</span>
              <span className="num">{formatMoney(amount)}</span>
            </div>
          ))}
          <div className="trow big">
            <span>{t("pos.total")}</span>
            <span className="figure">{formatMoney(order.total)}</span>
          </div>
        </div>
      </div>
    </SmokeDialog>
  );
}
