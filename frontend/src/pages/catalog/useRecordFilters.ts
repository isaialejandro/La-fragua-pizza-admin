/** The filters every list of ingredients shares: category, brand and unit. */

import { useBrands, useCategories } from "@/api/queries";
import { useAuth } from "@/auth/context";
import type { FilterField } from "@/components/FilterBar";
import { useT } from "@/i18n/context";

// shortcut: offers the first 200 of each; phase 5's EntityPicker searches them all.
const ALL = { page_size: 200 };

export function useRecordFilters(): FilterField[] {
  const t = useT();
  const { can } = useAuth();
  const enabled = can("catalog.view_catalog");
  const categories = useCategories(ALL, { enabled });
  const brands = useBrands(ALL, { enabled });
  const options = (rows: readonly { id: number; name: string }[] | undefined) =>
    (rows ?? []).map((row) => ({ value: String(row.id), label: row.name }));

  return [
    // Without the catalogue there are no names to choose from.
    ...(enabled
      ? ([
          {
            field: "category",
            label: t("filter.category"),
            kind: "record",
            options: options(categories.data?.rows),
          },
          {
            field: "brand",
            label: t("filter.brand"),
            kind: "record",
            options: options(brands.data?.rows),
          },
        ] satisfies FilterField[])
      : []),
    {
      field: "base_unit",
      label: t("catalog.col.baseUnit"),
      kind: "choice",
      options: (["g", "ml", "each"] as const).map((value) => ({
        value,
        label: t(`unit.${value}`),
      })),
    },
  ];
}
