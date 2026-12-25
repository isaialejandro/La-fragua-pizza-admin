/** A list's state as its URL holds it: page, size, search, sort, filters and columns. */

import { MAX_FILTERS, parseFilter, type FilterKind } from "./filters";

export const PAGE_SIZES = [25, 50, 100, 200] as const;
const DEFAULT_PAGE_SIZE = 50;
/** The server ignores anything shorter: it cannot use the search index. */
export const MIN_SEARCH_LENGTH = 3;

export interface ListView {
  page: number;
  pageSize: number;
  search: string;
  /** "field" ascending, "-field" descending, "" the list's own order. */
  ordering: string;
  /** Each one "field:operator:value"; all must match. */
  filters: readonly string[];
  /** Keys of the columns shown, in order; empty for the list's own set. */
  columns: readonly string[];
}

/** What a list accepts from its URL. The first column is always shown, and first. */
export interface ListSpec {
  filters: Readonly<Record<string, FilterKind>>;
  columns: readonly [string, ...string[]];
}

export interface ListSearch {
  page?: number | undefined;
  size?: number | undefined;
  search?: string | undefined;
  ordering?: string | undefined;
  filter?: string[] | undefined;
  columns?: string | undefined;
}

/** Drops whatever the list's own controls could not have written. */
export function toListView(raw: Record<string, unknown> | ListSearch, spec: ListSpec): ListView {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const page = Number(raw.page);
  const size = Number(raw.size);
  const filters = Array.isArray(raw.filter) ? (raw.filter as unknown[]) : [raw.filter];
  const [first, ...others] = spec.columns;
  const chosen = new Set(text(raw.columns).split(","));

  return {
    page: Number.isInteger(page) && page > 1 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE,
    // The router parses "?search=123" into a number.
    search: typeof raw.search === "number" ? String(raw.search) : text(raw.search),
    ordering: text(raw.ordering),
    filters: filters
      .filter((item): item is string => parseFilter(item, spec.filters) !== null)
      .slice(0, MAX_FILTERS),
    columns: chosen.has(first) ? [first, ...[...chosen].filter((key) => others.includes(key))] : [],
  };
}

/** Defaults become `undefined`, so an untouched list has a clean URL. */
export function toListSearch(view: ListView): ListSearch {
  return {
    page: view.page > 1 ? view.page : undefined,
    size: view.pageSize === DEFAULT_PAGE_SIZE ? undefined : view.pageSize,
    search: view.search || undefined,
    ordering: view.ordering || undefined,
    filter: view.filters.length > 0 ? [...view.filters] : undefined,
    columns: view.columns.join(",") || undefined,
  };
}

/** The same state as the API's query parameters. */
export function toListParams(view: ListView) {
  return {
    ...(view.page > 1 ? { page: view.page } : {}),
    ...(view.pageSize === DEFAULT_PAGE_SIZE ? {} : { page_size: view.pageSize }),
    ...(view.search ? { search: view.search } : {}),
    ...(view.ordering ? { ordering: view.ordering } : {}),
    ...(view.filters.length > 0 ? { filter: [...view.filters] } : {}),
  };
}
