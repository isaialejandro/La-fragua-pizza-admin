/** What is on the shelves, against each ingredient's minimum and par. */

import { useState } from "react";

import { useStock, type Stock } from "@/api/inventory";
import { SelectField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { SearchInput } from "@/components/SearchInput";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import type { Tone } from "@/components/tone";
import { useDialog } from "@/components/useDialog";
import { useT } from "@/i18n/context";
import { quantity } from "@/lib/stock";

import { MovementsDialog } from "./MovementsDialog";

const TONE: Record<Stock["status"], Tone> = {
  out: "err",
  low: "err",
  below_par: "warn",
  ok: "ok",
};
const STATUSES = Object.keys(TONE) as Stock["status"][];

export function StockPage() {
  const t = useT();
  const query = useStock();
  const history = useDialog<Stock>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const all = query.data?.rows ?? [];
  const count = (wanted: Stock["status"]) => all.filter((row) => row.status === wanted).length;
  const [out, low] = [count("out"), count("low")];
  const rows = all.filter(
    (row) =>
      (status === "" || row.status === status) &&
      row.ingredient_name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.stock")}
        eyebrow={t("nav.section.inventory")}
        caption={
          query.isSuccess
            ? t("inv.stock.caption", { count: out + low + count("below_par") })
            : undefined
        }
      />

      {out + low > 0 ? (
        <div className="alert err" role="status">
          {t("inv.stock.alert", { out, low })}
        </div>
      ) : null}

      <div className="filters">
        <SearchInput value={search} onChange={setSearch} />
        <SelectField
          label={t("inv.status")}
          value={status}
          onChange={(event) => setStatus(event.currentTarget.value)}
        >
          <option value="">{t("inv.all")}</option>
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`inv.status.${value}`)}
            </option>
          ))}
        </SelectField>
      </div>

      {query.isLoading ? <TableSkeleton /> : null}
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("inv.stock.empty")} hint={t("inv.stock.emptyHint")} />
      ) : null}

      {rows.length > 0 ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("inv.ingredient")}</th>
                <th className="r">{t("inv.onHand")}</th>
                <th className="r">{t("inv.minimum")}</th>
                <th className="r">{t("inv.par")}</th>
                <th>{t("inv.status")}</th>
                <th className="r">{t("inv.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label={t("inv.ingredient")}>
                    <div>
                      <strong>{row.ingredient_name}</strong>
                      {row.brand_name ? <span className="cell-sub">{row.brand_name}</span> : null}
                    </div>
                  </td>
                  <td data-label={t("inv.onHand")} className="r num">
                    {quantity(row.base_unit, row.on_hand)}
                  </td>
                  <td data-label={t("inv.minimum")} className="r num">
                    {quantity(row.base_unit, row.min_on_hand_base)}
                  </td>
                  <td data-label={t("inv.par")} className="r num">
                    {quantity(row.base_unit, row.par_qty_base)}
                  </td>
                  <td data-label={t("inv.status")}>
                    <StatusBadge tone={TONE[row.status]}>
                      {t(`inv.status.${row.status}`)}
                    </StatusBadge>
                  </td>
                  <td className="noLabel r">
                    <button
                      type="button"
                      className="btn"
                      aria-label={t("inv.move.title", { name: row.ingredient_name })}
                      onClick={() => history.show(row)}
                    >
                      {t("inv.history")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {history.round > 0 && history.value ? (
        <MovementsDialog
          key={history.round}
          open={history.open}
          row={history.value}
          onClose={history.hide}
        />
      ) : null}
    </div>
  );
}
