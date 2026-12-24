/** The waste log. */

import { useState } from "react";

import { useVoidWaste, useWaste } from "@/api/inventory";
import { newIdempotencyKey } from "@/api/mutations";
import { useAuth } from "@/auth/context";
import { CheckField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useI18n, useT } from "@/i18n/context";
import { formatDay, formatMoney } from "@/lib/format";
import { quantity } from "@/lib/stock";

import { ConfirmAction } from "./ConfirmAction";
import { WasteForm } from "./WasteForm";

export function WastePage() {
  const t = useT();
  const { locale } = useI18n();
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [hideVoided, setHideVoided] = useState(false);
  const query = useWaste(page, hideVoided);
  const voiding = useVoidWaste();
  const [asking, setAsking] = useState<{ id: number; key: string }>();
  const form = useDialog<never>();
  const rows = query.data?.rows ?? [];

  function stop() {
    setAsking(undefined);
    voiding.reset();
  }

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

      <CheckField
        label={t("inv.ws.hideVoided")}
        checked={hideVoided}
        onChange={(checked) => {
          setHideVoided(checked);
          setPage(1);
        }}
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
                  {can("inventory.view_cost") ? <th className="r">{t("inv.ws.cost")}</th> : null}
                  <th>{t("inv.by")}</th>
                  <th className="r">{t("inv.actions")}</th>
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
                    {can("inventory.view_cost") ? (
                      <td data-label={t("inv.ws.cost")} className="r num">
                        {row.cost === null ? "—" : formatMoney(row.cost)}
                      </td>
                    ) : null}
                    <td data-label={t("inv.by")}>{row.actor_name}</td>
                    <td className="noLabel r">
                      {row.voided_at ? (
                        <div>
                          <StatusBadge tone="neutral">{t("inv.ws.voided")}</StatusBadge>
                          <span className="cell-sub">
                            {[
                              formatDay(row.voided_at.slice(0, 10), locale),
                              row.voided_by_name,
                              row.void_reason,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                      ) : can("inventory.adjust_stock") ? (
                        <button
                          type="button"
                          className="btn"
                          aria-label={t("inv.ws.voidOf", { name: row.ingredient_name })}
                          onClick={() => setAsking({ id: row.id, key: newIdempotencyKey() })}
                        >
                          {t("inv.ws.void")}
                        </button>
                      ) : null}
                    </td>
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

      {asking ? (
        <ConfirmAction
          open
          title={t("inv.ws.void")}
          message={t("inv.ws.voidAsk")}
          reasonLabel={t("inv.rc.voidReason")}
          error={voiding.error}
          pending={voiding.isPending}
          onConfirm={(note) => voiding.mutate({ ...asking, note }, { onSuccess: stop })}
          onClose={stop}
        />
      ) : null}

      {form.round > 0 ? (
        <WasteForm key={form.round} opened={form.open} onClose={form.hide} />
      ) : null}
    </div>
  );
}
