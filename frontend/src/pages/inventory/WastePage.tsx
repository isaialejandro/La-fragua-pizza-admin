/** The waste log. */

import { useState } from "react";

import { useWaste } from "@/api/inventory";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useDialog } from "@/components/useDialog";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { quantity } from "@/lib/stock";

import { WasteForm } from "./WasteForm";

export function WastePage() {
  const t = useT();
  const { locale } = useI18n();
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const query = useWaste(page);
  const form = useDialog<never>();
  const rows = query.data?.rows ?? [];

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.waste")}
        eyebrow={t("nav.section.inventory")}
        actions={
          can("inventory.register_waste") ? (
            <button type="button" className="btn primary" onClick={() => form.show()}>
              {t("inv.ws.new")}
            </button>
          ) : null
        }
      />

      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("inv.ws.empty")} hint={t("inv.ws.emptyHint")} />
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("inv.ingredient")}</th>
                  <th>{t("inv.date")}</th>
                  <th className="r">{t("inv.qty")}</th>
                  <th>{t("inv.ws.reason")}</th>
                  <th>{t("inv.by")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("inv.ingredient")}>
                      <div>
                        <strong>{row.ingredient_name}</strong>
                        {row.note ? <span className="cell-sub">{row.note}</span> : null}
                      </div>
                    </td>
                    <td data-label={t("inv.date")}>{formatDay(row.business_date, locale)}</td>
                    <td data-label={t("inv.qty")} className="r num">
                      {quantity(row.base_unit, row.qty_base)}
                    </td>
                    <td data-label={t("inv.ws.reason")}>{t(`inv.reason.${row.reason}`)}</td>
                    <td data-label={t("inv.by")}>{row.actor_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            page={page}
            pages={query.data?.meta.pages ?? 1}
            label={t("nav.waste")}
            onChange={setPage}
          />
        </>
      ) : null}

      {form.round > 0 ? (
        <WasteForm key={form.round} opened={form.open} onClose={form.hide} />
      ) : null}
    </div>
  );
}
