/**
 * The one table every long list is built on: search, filters, chosen columns,
 * sorting, mobile cards, loading, empty and error states, and pagination.
 */

import { useEffect, type ReactNode } from "react";

import { ApiError } from "@/api/errors";
import { ColumnChooser } from "@/components/ColumnChooser";
import { SelectField } from "@/components/Field";
import { FilterBar, type FilterField } from "@/components/FilterBar";
import { Pager } from "@/components/Pager";
import { SearchInput } from "@/components/SearchInput";
import { SortableHeader } from "@/components/SortableHeader";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/StateMessage";
import { useT } from "@/i18n/context";
import { MIN_SEARCH_LENGTH, PAGE_SIZES, type ListView } from "@/lib/listState";

export interface Column<Row> {
  /** Its name in the URL; one of the list spec's columns. */
  key: string;
  label: string;
  cell: (row: Row) => ReactNode;
  /** The API's `ordering` name; without it the column does not sort. */
  sort?: string;
  /** Right-aligned, in tabular figures. */
  numeric?: boolean;
}

export interface DataListProps<Row> {
  /** The first one identifies the row, so it is always shown. */
  columns: readonly [Column<Row>, ...Column<Row>[]];
  filters: readonly FilterField[];
  searchPlaceholder?: string;
  rowKey: (row: Row) => string | number;
  actions?: (row: Row) => ReactNode;
  query: {
    data: { rows: Row[]; meta: { total?: number; pages?: number } } | undefined;
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  view: ListView;
  onViewChange: (change: Partial<ListView>) => void;
  empty: { title: string; hint: string };
  /** Names the pagination landmark. */
  label: string;
}

export function DataList<Row>(props: DataListProps<Row>) {
  const { columns, filters, searchPlaceholder, view, onViewChange } = props;
  const t = useT();
  const [first, ...others] = columns;
  const chosen = view.columns.length > 0 ? view.columns : columns.map((column) => column.key);
  const shown = chosen.flatMap((key) => others.filter((column) => column.key === key));

  return (
    <>
      <div className="filters list-tools">
        <SearchInput
          minLength={MIN_SEARCH_LENGTH}
          value={view.search}
          {...(searchPlaceholder ? { placeholder: searchPlaceholder } : {})}
          onChange={(search) => onViewChange({ search, page: 1 })}
        />
        <ColumnChooser
          columns={others}
          shown={shown.map((column) => column.key)}
          onChange={(keys) => onViewChange({ columns: [first.key, ...keys] })}
          onReset={() => onViewChange({ columns: [] })}
        />
        {view.search !== "" || view.filters.length > 0 ? (
          <button
            type="button"
            className="btn ghost"
            onClick={() => onViewChange({ search: "", filters: [], page: 1 })}
          >
            {t("filter.clear")}
          </button>
        ) : null}
      </div>
      <FilterBar
        fields={filters}
        filters={view.filters}
        onChange={(next) => onViewChange({ filters: next, page: 1 })}
      />
      <Results {...props} shown={[first, ...shown]} />
    </>
  );
}

function Results<Row>({
  columns,
  shown,
  rowKey,
  actions,
  query,
  view,
  onViewChange,
  empty,
  label,
}: DataListProps<Row> & { shown: readonly Column<Row>[] }) {
  const t = useT();
  const rows = query.data?.rows ?? [];
  const sort = (ordering: string) => onViewChange({ ordering, page: 1 });

  // A page that no longer exists (an old link, rows since removed) starts over.
  const gone = query.error instanceof ApiError && query.error.status === 404 && view.page > 1;
  useEffect(() => {
    if (gone) onViewChange({ page: 1 });
  }, [gone, onViewChange]);

  if (query.isLoading) return <TableSkeleton />;
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (rows.length === 0) return <EmptyState title={empty.title} hint={empty.hint} />;

  return (
    <>
      {/* Card rows hide the header, so phones sort from here. */}
      <div className="sort-field">
        <SelectField
          label={t("filter.sort")}
          value={view.ordering}
          onChange={(event) => sort(event.currentTarget.value)}
        >
          <option value="">{t("filter.sortDefault")}</option>
          {columns.flatMap(({ sort: field, label: column }) =>
            field
              ? [
                  <option key={field} value={field}>
                    {t("filter.sortAsc", { column })}
                  </option>,
                  <option key={`-${field}`} value={`-${field}`}>
                    {t("filter.sortDesc", { column })}
                  </option>,
                ]
              : [],
          )}
        </SelectField>
      </div>

      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              {shown.map((column) =>
                column.sort ? (
                  <SortableHeader
                    key={column.key}
                    field={column.sort}
                    label={column.label}
                    ordering={view.ordering}
                    align={column.numeric ? "right" : "left"}
                    onChange={sort}
                  />
                ) : (
                  <th key={column.key} className={column.numeric ? "r" : undefined}>
                    {column.label}
                  </th>
                ),
              )}
              {actions ? <th className="r">{t("inv.actions")}</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)}>
                {shown.map((column) => (
                  <td
                    key={column.key}
                    data-label={column.label}
                    className={column.numeric ? "r num" : undefined}
                  >
                    {column.cell(row)}
                  </td>
                ))}
                {actions ? <td className="noLabel r">{actions(row)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="list-foot">
        <span aria-live="polite">{t("list.total", { count: query.data?.meta.total ?? 0 })}</span>
        <SelectField
          label={t("list.pageSize")}
          value={String(view.pageSize)}
          onChange={(event) =>
            onViewChange({ pageSize: Number(event.currentTarget.value), page: 1 })
          }
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </SelectField>
        <Pager
          numbered
          label={label}
          page={view.page}
          pages={query.data?.meta.pages ?? 1}
          onChange={(page) => onViewChange({ page })}
        />
      </div>
    </>
  );
}
