/**
 * Ingredients.
 *
 * Three decisions worth naming:
 *
 * - Quantities are rendered as the strings the API sent. They are Decimals on
 *   the server and `string` in the contract, and parsing them to a JS number
 *   would reintroduce exactly the float error the backend took care to avoid.
 *   Formatting lives in `lib/format.ts` and never calls Number().
 * - Every list control -- page, search, filters, columns, ordering -- lives in
 *   the URL, so a view is shareable and survives a reload.
 * - Write buttons are drawn only for `catalog.manage_products`. The server
 *   refuses the write either way; this decides what is on screen (ADR-0007).
 */

import { useState } from "react";

import { useDeleteIngredient } from "@/api/mutations";
import { useIngredients, type BaseUnit, type Ingredient } from "@/api/queries";
import { useAuth } from "@/auth/context";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { DataList, type Column } from "@/components/DataList";
import type { FilterField } from "@/components/FilterBar";
import { PageHeader } from "@/components/PageHeader";
import { RowActions } from "@/components/RowActions";
import { StatusBadge } from "@/components/StatusBadge";
import { useDialog } from "@/components/useDialog";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDecimalString, formatUnitMoney } from "@/lib/format";
import { toListParams, type ListView } from "@/lib/listState";
import { ENTRY_UNITS, placesOf, shiftDecimal, UNIT_SYMBOL } from "@/lib/units";
import { IngredientForm } from "./catalog/IngredientForm";
import { LotsModal } from "./catalog/LotsModal";
import { PackagesModal } from "./catalog/PackagesModal";
import { useRecordFilters } from "./catalog/useRecordFilters";

const MANAGE = "catalog.manage_products";
const VIEW_STOCK = "inventory.view_stock";

/** How the three base units read to a human, in whichever language is on. */
const UNIT_LABEL_KEY: Record<BaseUnit, MessageKey> = {
  g: "unit.g",
  ml: "unit.ml",
  each: "unit.each",
};

export interface IngredientsPageProps {
  view: ListView;
  onViewChange: (next: Partial<ListView>) => void;
}

export function IngredientsPage({ view, onViewChange }: IngredientsPageProps) {
  const t = useT();
  const { can } = useAuth();

  // The server blanks costs for anyone else; an empty column would read as zero.
  const seesPrices = can("inventory.view_cost") || can("sales.view_costing");
  const query = useIngredients(toListParams(view));
  // The list only carries category and brand ids; the names come from here.
  const recordFilters = useRecordFilters();
  const remove = useDeleteIngredient();

  const form = useDialog<Ingredient>();
  const [deleting, setDeleting] = useState<Ingredient | undefined>(undefined);
  const packages = useDialog<Ingredient>();
  const lots = useDialog<Ingredient>();

  const total = query.data?.meta.total;

  const nameOf = (field: "category" | "brand", id: number | null | undefined) =>
    recordFilters
      .find((item) => item.field === field)
      ?.options?.find((option) => option.value === String(id))?.label;

  const amount = (row: Ingredient, value: string | undefined) => {
    const unit = ENTRY_UNITS[row.base_unit][0] ?? "each";
    return `${formatDecimalString(shiftDecimal(value ?? "0", -placesOf(unit)))} ${UNIT_SYMBOL[unit]}`;
  };

  const columns: [Column<Ingredient>, ...Column<Ingredient>[]] = [
    {
      key: "name_es",
      label: t("catalog.col.name"),
      sort: "name_es",
      cell: (row) => {
        const brand = nameOf("brand", row.brand);
        return (
          <div>
            <strong>{row.name}</strong>
            {brand ? <span className="cell-sub">{brand}</span> : null}
          </div>
        );
      },
    },
    {
      key: "category",
      label: t("catalog.col.category"),
      cell: (row) =>
        row.category === null || row.category === undefined
          ? t("catalog.noCategory")
          : (nameOf("category", row.category) ?? String(row.category)),
    },
    {
      key: "base_unit",
      label: t("catalog.col.baseUnit"),
      sort: "base_unit",
      cell: (row) => (
        <div>
          {row.base_unit === "each" ? UNIT_SYMBOL.each : row.base_unit}
          <span className="cell-sub">{t(UNIT_LABEL_KEY[row.base_unit])}</span>
        </div>
      ),
    },
    {
      key: "par_qty_base",
      label: t("catalog.col.par"),
      sort: "par_qty_base",
      numeric: true,
      cell: (row) => amount(row, row.par_qty_base),
    },
    {
      key: "min_on_hand_base",
      label: t("catalog.col.min"),
      sort: "min_on_hand_base",
      numeric: true,
      cell: (row) => amount(row, row.min_on_hand_base),
    },
    ...(seesPrices
      ? [
          {
            key: "current_unit_cost",
            label: t("catalog.col.unitCost"),
            sort: "current_unit_cost",
            numeric: true,
            cell: (row) => {
              const unit = ENTRY_UNITS[row.base_unit][0] ?? "each";
              const cost = shiftDecimal(row.current_unit_cost ?? "0", placesOf(unit));
              return `${formatUnitMoney(cost)} / ${UNIT_SYMBOL[unit]}`;
            },
          } satisfies Column<Ingredient>,
        ]
      : []),
    {
      key: "active",
      label: t("catalog.col.status"),
      cell: (row) => (
        <StatusBadge tone={row.active === false ? "neutral" : "ok"}>
          {row.active === false ? t("catalog.ingredient.inactive") : t("catalog.ingredient.active")}
        </StatusBadge>
      ),
    },
  ];

  const filters: FilterField[] = [
    { field: "name_es", label: t("catalog.col.name"), kind: "text" },
    ...recordFilters,
    { field: "active", label: t("filter.isActive"), kind: "boolean" },
    { field: "is_tracked", label: t("filter.isTracked"), kind: "boolean" },
    { field: "par_qty_base", label: t("catalog.col.par"), kind: "quantity" },
    { field: "min_on_hand_base", label: t("catalog.col.min"), kind: "quantity" },
    { field: "updated_at", label: t("filter.updated"), kind: "date" },
  ];

  return (
    <div className="content-stack">
      <PageHeader
        title={t("nav.ingredients")}
        eyebrow={t("nav.section.catalog")}
        caption={
          total === undefined
            ? undefined
            : total === 1
              ? t("catalog.count.one")
              : t("catalog.count.other", { count: formatDecimalString(String(total)) })
        }
        actions={
          can(MANAGE) ? (
            <button type="button" className="btn primary" onClick={() => form.show()}>
              {t("catalog.ingredient.new")}
            </button>
          ) : null
        }
      />

      <DataList
        columns={columns}
        filters={filters}
        searchPlaceholder={t("filter.searchPlaceholder")}
        rowKey={(row) => row.id}
        actions={(row) => {
          const packageCount = row.purchase_packages?.length ?? 0;
          return (
            <div className="acts">
              <button type="button" className="btn" onClick={() => packages.show(row)}>
                {t("catalog.packages.manage")}
                {packageCount > 0 ? ` (${packageCount})` : ""}
              </button>
              {can(VIEW_STOCK) ? (
                <button type="button" className="btn" onClick={() => lots.show(row)}>
                  {t("lots.manage")}
                </button>
              ) : null}
              <RowActions
                permission={MANAGE}
                name={row.name}
                onEdit={() => form.show(row)}
                onDelete={() => setDeleting(row)}
              />
            </div>
          );
        }}
        query={query}
        view={view}
        onViewChange={onViewChange}
        empty={{ title: t("catalog.empty.title"), hint: t("catalog.empty.hint") }}
        label={t("catalog.pagination")}
      />

      {form.round > 0 ? (
        <IngredientForm
          key={`form-${form.round}`}
          opened={form.open}
          ingredient={form.value}
          onClose={form.hide}
        />
      ) : null}

      {packages.round > 0 ? (
        <PackagesModal
          key={`packages-${packages.round}`}
          opened={packages.open}
          ingredient={packages.value}
          onClose={packages.hide}
        />
      ) : null}

      {lots.round > 0 && lots.value ? (
        <LotsModal
          key={`lots-${lots.round}`}
          opened={lots.open}
          ingredient={lots.value}
          onClose={lots.hide}
        />
      ) : null}

      <ConfirmDelete
        opened={deleting !== undefined}
        name={deleting?.name ?? ""}
        error={remove.error}
        pending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(undefined) });
        }}
        onClose={() => {
          setDeleting(undefined);
          remove.reset();
        }}
      />
    </div>
  );
}
