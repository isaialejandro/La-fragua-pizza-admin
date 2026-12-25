/** What each list's URL may carry. The API's `filter_fields` is what enforces it. */

import type { ListSpec } from "./listState";

export const STOCK_LIST = {
  filters: {
    name_es: "text",
    status: "choice",
    category: "record",
    brand: "record",
    base_unit: "choice",
    on_hand: "quantity",
    min_on_hand_base: "quantity",
    par_qty_base: "quantity",
  },
  columns: ["name_es", "on_hand", "min_on_hand_base", "par_qty_base", "status"],
} as const satisfies ListSpec;

export const INGREDIENT_LIST = {
  filters: {
    name_es: "text",
    category: "record",
    brand: "record",
    active: "boolean",
    is_tracked: "boolean",
    base_unit: "choice",
    par_qty_base: "quantity",
    min_on_hand_base: "quantity",
    updated_at: "date",
  },
  columns: [
    "name_es",
    "category",
    "base_unit",
    "par_qty_base",
    "min_on_hand_base",
    "current_unit_cost",
    "active",
  ],
} as const satisfies ListSpec;
