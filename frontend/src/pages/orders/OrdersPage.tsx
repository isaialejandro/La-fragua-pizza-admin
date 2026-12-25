/**
 * Registered orders. Whoever takes orders sees prices and IVA; the frozen costs are a
 * second request, made only for someone who may see them (the server enforces it).
 */

import { newIdempotencyKey } from "@/api/mutations";
import { useOrderCosts, useOrders, useVoidOrder, type Order } from "@/api/sales";
import { useAuth } from "@/auth/context";
import { DataList, type Column } from "@/components/DataList";
import { PageHeader } from "@/components/PageHeader";
import { SmokeDialog } from "@/components/SmokeDialog";
import { ErrorState } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useI18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDay, formatMoney } from "@/lib/format";
import type { ListView } from "@/lib/listState";
import { fromCents, lineTotal, toCents } from "@/lib/money";
import { shiftDecimal } from "@/lib/units";
import { BreakdownList } from "@/pages/costing/BreakdownList";
import { ConfirmAction } from "@/pages/inventory/ConfirmAction";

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

const TYPE: Record<Order["order_type"], MessageKey> = {
  table: "pos.type.table",
  togo: "pos.type.togo",
  delivery: "pos.type.delivery",
};

export interface OrdersPageProps {
  view: ListView;
  onViewChange: (change: Partial<ListView>) => void;
}

export function OrdersPage({ view, onViewChange }: OrdersPageProps) {
  const { t, locale } = useI18n();
  const query = useOrders(view);
  const detail = useDialog<Order>();
  const narrowed = view.search !== "" || view.filters.length > 0;

  const columns: [Column<Order>, ...Column<Order>[]] = [
    { key: "folio", label: t("order.id"), cell: (order) => <strong>{order.folio}</strong> },
    {
      key: "business_date",
      label: t("inv.date"),
      sort: "occurred_at",
      cell: (order) => formatDay(order.business_date, locale),
    },
    { key: "where", label: t("order.where"), cell: (order) => where(order, t) },
    {
      key: "customer_name",
      label: t("order.customer"),
      sort: "customer_name",
      cell: (order) => order.customer_name || "—",
    },
    {
      key: "items",
      label: t("order.items"),
      numeric: true,
      cell: (order) => order.lines.reduce((count, line) => count + line.quantity, 0),
    },
    {
      key: "total",
      label: t("order.total"),
      sort: "total",
      numeric: true,
      cell: (order) => formatMoney(order.total),
    },
    {
      key: "status",
      label: t("order.status"),
      cell: (order) =>
        order.void ? (
          <StatusBadge tone="err">{t("orders.voided")}</StatusBadge>
        ) : (
          <StatusBadge tone="ok">{t("orders.registered")}</StatusBadge>
        ),
    },
  ];

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.orders")}
        eyebrow={t("nav.section.operate")}
        caption={t("orders.caption")}
      />
      <DataList
        columns={columns}
        filters={[
          { field: "business_date", label: t("inv.date"), kind: "date" },
          { field: "customer_name", label: t("order.customer"), kind: "text" },
          {
            field: "order_type",
            label: t("pos.orderType"),
            kind: "choice",
            options: Object.entries(TYPE).map(([value, key]) => ({ value, label: t(key) })),
          },
          {
            field: "payment_method",
            label: t("orders.payment"),
            kind: "choice",
            options: Object.entries(PAYMENT).map(([value, key]) => ({ value, label: t(key) })),
          },
          { field: "voided", label: t("orders.voided"), kind: "boolean" },
        ]}
        searchPlaceholder={t("orders.search")}
        rowKey={(order) => order.id}
        actions={(order) => (
          <button
            type="button"
            className="btn"
            aria-label={t("orders.view", { id: order.folio })}
            onClick={() => detail.show(order)}
          >
            {t("action.view")}
          </button>
        )}
        query={query}
        view={view}
        onViewChange={onViewChange}
        empty={
          narrowed
            ? { title: t("list.noMatch"), hint: t("list.noMatchHint") }
            : { title: t("orders.empty"), hint: t("orders.emptyHint") }
        }
        label={t("nav.orders")}
      />
      {detail.value ? (
        <OrderDialog
          key={detail.round}
          open={detail.open}
          // The list's own row when it has one: somebody else may have voided it meanwhile.
          order={query.data?.rows.find((row) => row.id === detail.value?.id) ?? detail.value}
          onClose={detail.hide}
        />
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
  const { t, locale } = useI18n();
  const { can } = useAuth();
  const voiding = useVoidOrder();
  // The key is made on asking, so confirming twice voids once.
  const asking = useDialog<string>();
  const seesCosts = can("sales.view_costing");
  const costs = useOrderCosts(order.id, seesCosts);
  const amounts: [string, string][] = [
    [t("pos.subtotal"), order.subtotal],
    [t("pos.discount"), order.discount],
    [t("pos.tax", { rate: shiftDecimal(order.iva_percent, 0) }), order.tax],
    [t("pos.tip"), order.tip],
  ];

  function stop() {
    asking.hide();
    voiding.reset();
  }

  return (
    <>
      <SmokeDialog
        open={open}
        onClose={onClose}
        title={t("orders.detail", { id: order.folio })}
        subtitle={`${where(order, t)} · ${t(PAYMENT[order.payment_method])}`}
        footer={
          <>
            {can("sales.void_ticket") && !order.void ? (
              <button
                type="button"
                className="btn"
                onClick={() => asking.show(newIdempotencyKey())}
              >
                {t("orders.void")}
              </button>
            ) : null}
            <button type="button" className="btn" data-close onClick={onClose}>
              {t("action.close")}
            </button>
          </>
        }
      >
        <div className="content-stack">
          {order.void ? (
            <div className="alert err">
              {t("orders.voidedBy", {
                name: order.void.voided_by_name,
                date: formatDay(order.void.business_date, locale),
                reason: order.void.reason,
              })}
            </div>
          ) : null}
          {order.address ? <p className="hint">{order.address}</p> : null}
          {order.kitchen_note ? <p className="hint">{order.kitchen_note}</p> : null}
          {order.lines.map((line, index) => {
            const cost = costs.data?.lines[index];
            return (
              <div key={line.id}>
                <div className="trow">
                  <span>{`${line.quantity} × ${line.name}`}</span>
                  <span className="num">
                    {formatMoney(fromCents(lineTotal(toCents(line.unit_price), line.quantity)))}
                  </span>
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
      {asking.value ? (
        <ConfirmAction
          key={asking.round}
          open={asking.open}
          title={t("orders.voidOf", { id: order.folio })}
          message={t("orders.voidAsk")}
          reasonLabel={t("inv.rc.voidReason")}
          error={voiding.error}
          pending={voiding.isPending}
          onConfirm={(note) =>
            voiding.mutate(
              { id: order.id, key: asking.value ?? "", note },
              {
                onSuccess: () => {
                  stop();
                  onClose();
                },
              },
            )
          }
          onClose={stop}
        />
      ) : null}
    </>
  );
}
