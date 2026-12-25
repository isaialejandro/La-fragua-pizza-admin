/**
 * A column header that sorts.
 *
 * The ordering lives in the URL like the page does, so a sorted view is
 * linkable and survives a reload. Clicking the active column flips it;
 * clicking another switches to it ascending, which is what every table in
 * every tool does and therefore needs no explaining.
 *
 * `aria-sort` is what makes the state audible rather than only visible.
 */

import { useT } from "@/i18n/context";

export interface SortableHeaderProps {
  /** The contract's field name, as `ordering` expects it. */
  field: string;
  label: string;
  /** The whole current `ordering` value, "-field" for descending. */
  ordering: string;
  align?: "left" | "right";
  onChange: (ordering: string) => void;
}

export function SortableHeader({
  field,
  label,
  ordering,
  align = "left",
  onChange,
}: SortableHeaderProps) {
  const t = useT();
  const descending = ordering === `-${field}`;
  const active = ordering === field || descending;

  return (
    <th
      className={align === "right" ? "r" : undefined}
      aria-sort={active ? (descending ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        className="th-sort"
        aria-label={t("filter.sortBy", { column: label })}
        onClick={() => onChange(active && !descending ? `-${field}` : field)}
      >
        {label}
        <span aria-hidden="true">{active ? (descending ? " ↓" : " ↑") : ""}</span>
      </button>
    </th>
  );
}
