/**
 * Ingredients.
 *
 * The container half of the container/presentational split: it owns the
 * query, the list controls and the dialogs, and hands rows to a pure table.
 *
 * Three decisions worth naming:
 *
 * - Quantities are rendered as the strings the API sent. They are Decimals on
 *   the server and `string` in the contract, and parsing them to a JS number
 *   would reintroduce exactly the float error the backend took care to avoid.
 *   Formatting lives in `lib/format.ts` and never calls Number().
 * - Every list control -- page, search, category, status, ordering -- lives in
 *   the URL, so a view is shareable and survives a reload.
 * - Write buttons are drawn only for `catalog.manage_products`. The server
 *   refuses the write either way; this decides what is on screen (ADR-0007).
 */

import { useState } from "react";

import { useDeleteIngredient } from "@/api/mutations";
import {
  useBrands,
  useCategories,
  useIngredients,
  type BaseUnit,
  type Ingredient,
  type IngredientListParams,
} from "@/api/queries";
import { useAuth } from "@/auth/context";
import { useDialog } from "@/components/useDialog";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { SelectField } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { RowActions } from "@/components/RowActions";
import { SearchInput } from "@/components/SearchInput";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { StatusBadge } from "@/components/StatusBadge";
import { useT } from "@/i18n/context";
import type { MessageKey } from "@/i18n/messages";
import { formatDecimalString, formatUnitMoney } from "@/lib/format";
import { ENTRY_UNITS, placesOf, shiftDecimal, UNIT_SYMBOL } from "@/lib/units";
import { IngredientForm } from "./catalog/IngredientForm";
import { LotsModal } from "@/pages/catalog/LotsModal";
import { PackagesModal } from "./catalog/PackagesModal";
import { SortableHeader } from "./catalog/SortableHeader";

const MANAGE = "catalog.manage_products";
const VIEW_STOCK = "inventory.view_stock";

/** How the three base units read to a human, in whichever language is on. */
const UNIT_LABEL_KEY: Record<BaseUnit, MessageKey> = {
  g: "unit.g",
  ml: "unit.ml",
  each: "unit.each",
};

/** The sortable columns, shared by the header row and the phone's sort select. */
const COLUMNS = [
  { key: "catalog.col.name", field: "name_es" },
  { key: "catalog.col.category" },
  { key: "catalog.col.baseUnit", field: "base_unit" },
  { key: "catalog.col.par", field: "par_qty_base", align: "right" },
  { key: "catalog.col.min", field: "min_on_hand_base", align: "right" },
  { key: "catalog.col.unitCost", field: "current_unit_cost", align: "right" },
  { key: "catalog.col.status" },
] as const satisfies readonly { key: MessageKey; field?: string; align?: "right" }[];

/** Everything the URL carries about this list. */
export interface IngredientsView {
  page: number;
  search: string;
  category: string;
  status: string;
  ordering: string;
}

type IngredientRowsProps = {
  rows: readonly Ingredient[];
  /**
   * Category id -> name. A lookup rather than rewritten rows: the row must
   * keep its real `category` id, because that is what the edit form posts
   * back. Replacing the id with the name in the row is how an edit ends up
   * sending "Lacteos" where the server expects 3.
   */
  categoryName?: ReadonlyMap<string, string>;
  brandName?: ReadonlyMap<string, string>;
  onEdit?: (row: Ingredient) => void;
  onDelete?: (row: Ingredient) => void;
  onPackages?: (row: Ingredient) => void;
  onLots?: ((row: Ingredient) => void) | undefined;
};

/** Presentational: no fetching, no page state. Translation only. */
export function IngredientRows({
  rows,
  categoryName,
  brandName,
  onEdit,
  onDelete,
  onPackages,
  onLots,
}: IngredientRowsProps) {
  const t = useT();

  return (
    <tbody>
      {rows.map((row) => {
        const categoryLabel =
          row.category === null || row.category === undefined
            ? t("catalog.noCategory")
            : (categoryName?.get(String(row.category)) ?? String(row.category));
        const packageCount = row.purchase_packages?.length ?? 0;
        const unit = ENTRY_UNITS[row.base_unit][0] ?? "each";
        const quantity = (value: string | undefined) =>
          `${formatDecimalString(shiftDecimal(value ?? "0", -placesOf(unit)))} ${UNIT_SYMBOL[unit]}`;
        const brand = row.brand ? brandName?.get(String(row.brand)) : undefined;

        return (
          <tr key={row.id}>
            <td data-label={t("catalog.col.name")}>
              <div>
                <strong>{row.name}</strong>
                {brand ? <span className="cell-sub">{brand}</span> : null}
              </div>
            </td>
            <td data-label={t("catalog.col.category")}>{categoryLabel}</td>
            <td data-label={t("catalog.col.baseUnit")}>
              <div>
                {row.base_unit === "each" ? UNIT_SYMBOL.each : row.base_unit}
                <span className="cell-sub">{t(UNIT_LABEL_KEY[row.base_unit])}</span>
              </div>
            </td>
            <td data-label={t("catalog.col.par")} className="r num">
              {quantity(row.par_qty_base)}
            </td>
            <td data-label={t("catalog.col.min")} className="r num">
              {quantity(row.min_on_hand_base)}
            </td>
            <td data-label={t("catalog.col.unitCost")} className="r num">
              {formatUnitMoney(shiftDecimal(row.current_unit_cost ?? "0", placesOf(unit)))} /{" "}
              {UNIT_SYMBOL[unit]}
            </td>
            <td data-label={t("catalog.col.status")}>
              <StatusBadge tone={row.active === false ? "neutral" : "ok"}>
                {row.active === false
                  ? t("catalog.ingredient.inactive")
                  : t("catalog.ingredient.active")}
              </StatusBadge>
            </td>
            <td className="noLabel">
              <div className="acts">
                {onPackages ? (
                  <button type="button" className="btn" onClick={() => onPackages(row)}>
                    {t("catalog.packages.manage")}
                    {packageCount > 0 ? ` (${packageCount})` : ""}
                  </button>
                ) : null}
                {onLots ? (
                  <button type="button" className="btn" onClick={() => onLots(row)}>
                    {t("lots.manage")}
                  </button>
                ) : null}
                {onEdit && onDelete ? (
                  <RowActions
                    permission={MANAGE}
                    name={row.name}
                    onEdit={() => onEdit(row)}
                    onDelete={() => onDelete(row)}
                  />
                ) : null}
              </div>
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

export interface IngredientsPageProps {
  view: IngredientsView;
  onViewChange: (next: Partial<IngredientsView>) => void;
}

export function IngredientsPage({ view, onViewChange }: IngredientsPageProps) {
  const t = useT();
  const { can } = useAuth();

  const params: IngredientListParams = {
    page: view.page > 1 ? view.page : undefined,
    search: view.search === "" ? undefined : view.search,
    category: view.category === "" ? undefined : Number(view.category),
    active: view.status === "" ? undefined : view.status === "active",
    ordering: view.ordering === "" ? undefined : view.ordering,
  };

  const query = useIngredients(params);
  // The picker needs the names; the list only carries category ids.
  const categories = useCategories({ active: true });
  const brands = useBrands({ active: true });
  const remove = useDeleteIngredient();

  const form = useDialog<Ingredient>();
  const [deleting, setDeleting] = useState<Ingredient | undefined>(undefined);
  const packages = useDialog<Ingredient>();
  const lots = useDialog<Ingredient>();

  const rows = query.data?.rows ?? [];
  const totalPages = query.data?.meta.pages ?? 1;
  const total = query.data?.meta.total;

  const categoryName = new Map(
    (categories.data?.rows ?? []).map((row) => [String(row.id), row.name]),
  );

  const brandName = new Map((brands.data?.rows ?? []).map((row) => [String(row.id), row.name]));

  const filtered = view.search !== "" || view.category !== "" || view.status !== "";

  const sort = (ordering: string) => onViewChange({ ordering, page: 1 });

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

      <div className="filters">
        <SearchInput
          value={view.search}
          placeholder={t("filter.searchPlaceholder")}
          onChange={(search) => onViewChange({ search, page: 1 })}
        />
        <SelectField
          label={t("filter.category")}
          value={view.category}
          onChange={(event) => onViewChange({ category: event.currentTarget.value, page: 1 })}
        >
          <option value="">{t("filter.all")}</option>
          {(categories.data?.rows ?? []).map((row) => (
            <option key={row.id} value={String(row.id)}>
              {row.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t("filter.status")}
          value={view.status}
          onChange={(event) => onViewChange({ status: event.currentTarget.value, page: 1 })}
        >
          <option value="">{t("filter.allStatus")}</option>
          <option value="active">{t("filter.active")}</option>
          <option value="inactive">{t("filter.inactive")}</option>
        </SelectField>
        <div className="field sort-field">
          <label htmlFor="ingredient-sort">{t("filter.sort")}</label>
          <select
            id="ingredient-sort"
            value={view.ordering}
            onChange={(event) => sort(event.currentTarget.value)}
          >
            <option value="">{t("filter.sortDefault")}</option>
            {COLUMNS.flatMap((column) =>
              "field" in column
                ? [
                    <option key={column.field} value={column.field}>
                      {t("filter.sortAsc", { column: t(column.key) })}
                    </option>,
                    <option key={`-${column.field}`} value={`-${column.field}`}>
                      {t("filter.sortDesc", { column: t(column.key) })}
                    </option>,
                  ]
                : [],
            )}
          </select>
        </div>
        {filtered ? (
          <button
            type="button"
            className="btn ghost"
            onClick={() => onViewChange({ search: "", category: "", status: "", page: 1 })}
          >
            {t("filter.clear")}
          </button>
        ) : null}
      </div>

      {query.isLoading ? <TableSkeleton /> : null}

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : null}

      {query.isSuccess && rows.length === 0 ? (
        <EmptyState title={t("catalog.empty.title")} hint={t("catalog.empty.hint")} />
      ) : null}

      {query.isSuccess && rows.length > 0 ? (
        <>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  {COLUMNS.map((column) =>
                    "field" in column ? (
                      <SortableHeader
                        key={column.key}
                        field={column.field}
                        label={t(column.key)}
                        align={"align" in column ? column.align : "left"}
                        ordering={view.ordering}
                        onChange={sort}
                      />
                    ) : (
                      <th key={column.key}>{t(column.key)}</th>
                    ),
                  )}
                  <th className="r">{t("catalog.col.actions")}</th>
                </tr>
              </thead>

              <IngredientRows
                rows={rows}
                categoryName={categoryName}
                brandName={brandName}
                onPackages={packages.show}
                onLots={can(VIEW_STOCK) ? lots.show : undefined}
                onEdit={form.show}
                onDelete={(row) => setDeleting(row)}
              />
            </table>
          </div>

          <Pager
            page={view.page}
            pages={totalPages}
            label={t("catalog.pagination")}
            onChange={(page) => onViewChange({ page })}
          />
        </>
      ) : null}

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
