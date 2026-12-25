/** What is on the shelves, against each ingredient's minimum and par. */

import { useRecordFilters } from "@/pages/catalog/useRecordFilters";
import { useStock, useStockSummary, type Stock } from "@/api/inventory";
import { DataList, type Column } from "@/components/DataList";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import type { Tone } from "@/components/tone";
import { useDialog } from "@/components/useDialog";
import { useT } from "@/i18n/context";
import type { ListView } from "@/lib/listState";
import { quantity } from "@/lib/stock";

import { MovementsDialog } from "./MovementsDialog";

const TONE: Record<Stock["status"], Tone> = {
  out: "err",
  low: "err",
  below_par: "warn",
  ok: "ok",
};
const STATUSES = Object.keys(TONE) as Stock["status"][];

export interface StockPageProps {
  view: ListView;
  onViewChange: (change: Partial<ListView>) => void;
}

export function StockPage({ view, onViewChange }: StockPageProps) {
  const t = useT();
  const query = useStock(view);
  const summary = useStockSummary().data;
  const history = useDialog<Stock>();
  const recordFilters = useRecordFilters();

  const columns: [Column<Stock>, ...Column<Stock>[]] = [
    {
      key: "name_es",
      label: t("inv.ingredient"),
      sort: "name_es",
      cell: (row) => (
        <div>
          <strong>{row.ingredient_name}</strong>
          {row.brand_name ? <span className="cell-sub">{row.brand_name}</span> : null}
        </div>
      ),
    },
    {
      key: "on_hand",
      label: t("inv.onHand"),
      sort: "on_hand",
      numeric: true,
      cell: (row) => quantity(row.base_unit, row.on_hand),
    },
    {
      key: "min_on_hand_base",
      label: t("inv.minimum"),
      numeric: true,
      cell: (row) => quantity(row.base_unit, row.min_on_hand_base),
    },
    {
      key: "par_qty_base",
      label: t("inv.par"),
      numeric: true,
      cell: (row) => quantity(row.base_unit, row.par_qty_base),
    },
    {
      key: "status",
      label: t("inv.status"),
      cell: (row) => (
        <StatusBadge tone={TONE[row.status]}>{t(`inv.status.${row.status}`)}</StatusBadge>
      ),
    },
  ];

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.stock")}
        eyebrow={t("nav.section.inventory")}
        caption={
          summary
            ? t("inv.stock.caption", { count: summary.out + summary.low + summary.below_par })
            : undefined
        }
      />

      {summary && summary.out + summary.low > 0 ? (
        <div className="alert err" role="status">
          {t("inv.stock.alert", { out: summary.out, low: summary.low })}
        </div>
      ) : null}

      <DataList
        columns={columns}
        filters={[
          { field: "name_es", label: t("inv.ingredient"), kind: "text" },
          {
            field: "status",
            label: t("inv.status"),
            kind: "choice",
            options: STATUSES.map((value) => ({ value, label: t(`inv.status.${value}`) })),
          },
          ...recordFilters,
          { field: "on_hand", label: t("inv.onHand"), kind: "quantity" },
          { field: "min_on_hand_base", label: t("inv.minimum"), kind: "quantity" },
          { field: "par_qty_base", label: t("inv.par"), kind: "quantity" },
        ]}
        rowKey={(row) => row.id}
        actions={(row) => (
          <button
            type="button"
            className="btn"
            aria-label={t("inv.move.title", { name: row.ingredient_name })}
            onClick={() => history.show(row)}
          >
            {t("inv.history")}
          </button>
        )}
        query={query}
        view={view}
        onViewChange={onViewChange}
        empty={{ title: t("inv.stock.empty"), hint: t("inv.stock.emptyHint") }}
        label={t("nav.stock")}
      />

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
