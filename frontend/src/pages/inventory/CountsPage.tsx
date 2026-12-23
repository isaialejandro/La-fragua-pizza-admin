/** Physical counts: the list, and whichever one is open. */

import { useState } from "react";

import { useCounts, useCreateCount, useStock } from "@/api/inventory";
import { useAuth } from "@/auth/context";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useI18n, useT } from "@/i18n/context";
import { formatDay } from "@/lib/format";
import { today } from "@/lib/lots";

import { CountSheet } from "./CountSheet";

export function CountsPage() {
  const t = useT();
  const { locale } = useI18n();
  const { can } = useAuth();
  const query = useCounts();
  const stock = useStock();
  const create = useCreateCount();
  const [openId, setOpenId] = useState<number>();
  const rows = query.data?.rows ?? [];
  const open = rows.find((row) => row.id === openId);
  const hasDraft = rows.some((row) => row.state === "draft");

  function start() {
    create.mutate(
      {
        name: t("inv.ct.name", { date: formatDay(today(), locale) }),
        lines: (stock.data?.rows ?? []).map((row) => ({ ingredient: row.id })),
      },
      { onSuccess: (count) => setOpenId(count.id) },
    );
  }

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.counts")}
        eyebrow={t("nav.section.inventory")}
        actions={
          can("inventory.perform_count") && !open && query.isSuccess && !hasDraft ? (
            <button
              type="button"
              className="btn primary"
              disabled={!stock.isSuccess || create.isPending}
              onClick={start}
            >
              {t("inv.ct.new")}
            </button>
          ) : null
        }
      />

      {create.isError ? <ErrorState error={create.error} /> : null}
      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("inv.ct.empty")} hint={t("inv.ct.emptyHint")} />
      ) : null}

      {open ? (
        <CountSheet key={open.id} count={open} onBack={() => setOpenId(undefined)} />
      ) : rows.length > 0 ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("inv.ct.title")}</th>
                <th>{t("inv.date")}</th>
                <th>{t("inv.status")}</th>
                <th className="r">{t("inv.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label={t("inv.ct.title")}>
                    <strong>{row.name}</strong>
                  </td>
                  <td data-label={t("inv.date")}>{formatDay(row.business_date, locale)}</td>
                  <td data-label={t("inv.status")}>
                    <StatusBadge tone={row.state === "approved" ? "ok" : "warn"}>
                      {t(`inv.ct.state.${row.state}`)}
                    </StatusBadge>
                  </td>
                  <td className="noLabel r">
                    <button type="button" className="btn" onClick={() => setOpenId(row.id)}>
                      {t("inv.ct.open")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
