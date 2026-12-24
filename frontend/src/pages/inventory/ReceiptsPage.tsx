/** Purchases: the bills that brought stock in. */

import { useState } from "react";

import { useReceipts, type Receipt } from "@/api/inventory";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useI18n, useT } from "@/i18n/context";
import { formatDay, formatMoney } from "@/lib/format";

import { ReceiptDialog } from "./ReceiptDialog";
import { ReceiptForm } from "./ReceiptForm";

export function ReceiptsPage() {
  const t = useT();
  const { locale } = useI18n();
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const query = useReceipts(page);
  const form = useDialog<never>();
  const view = useDialog<Receipt>();
  const rows = query.data?.rows ?? [];

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.receipts")}
        eyebrow={t("nav.section.inventory")}
        actions={
          can("inventory.register_purchase") ? (
            <button type="button" className="btn primary" onClick={() => form.show()}>
              {t("inv.rc.new")}
            </button>
          ) : null
        }
      />

      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("inv.rc.empty")} hint={t("inv.rc.emptyHint")} />
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("inv.rc.supplier")}</th>
                  <th>{t("inv.date")}</th>
                  <th className="r">{t("inv.rc.total")}</th>
                  <th>{t("inv.status")}</th>
                  <th className="r">{t("inv.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("inv.rc.supplier")}>
                      <div>
                        <strong>{row.supplier_name}</strong>
                        {row.folio ? <span className="cell-sub">{row.folio}</span> : null}
                      </div>
                    </td>
                    <td data-label={t("inv.date")}>{formatDay(row.business_date, locale)}</td>
                    <td data-label={t("inv.rc.total")} className="r num">
                      {row.total === null ? "—" : formatMoney(row.total)}
                    </td>
                    <td data-label={t("inv.status")}>
                      <StatusBadge tone={row.voided_at ? "neutral" : "ok"}>
                        {t(row.voided_at ? "inv.rc.voided" : "inv.rc.posted")}
                      </StatusBadge>
                    </td>
                    <td className="noLabel r">
                      <button
                        type="button"
                        className="btn"
                        aria-label={t("inv.rc.title", { name: row.supplier_name })}
                        onClick={() => view.show(row)}
                      >
                        {t("inv.rc.view")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={page}
            pages={query.data?.meta.pages ?? 1}
            label={t("nav.receipts")}
            onChange={setPage}
          />
        </>
      ) : null}

      {form.round > 0 ? (
        <ReceiptForm key={form.round} opened={form.open} onClose={form.hide} />
      ) : null}
      {view.round > 0 && view.value ? (
        <ReceiptDialog key={view.round} open={view.open} receipt={view.value} onClose={view.hide} />
      ) : null}
    </div>
  );
}
