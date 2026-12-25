/**
 * One list filter, written "field:operator:value" in the URL and in the API.
 * The operators mirror `_OPERATORS` in backend/apps/core/api/lists.py, which
 * is what enforces them.
 */

export const OPERATORS = {
  text: ["contains", "eq", "empty"],
  record: ["in", "not_in"],
  choice: ["in", "not_in"],
  quantity: ["range", "eq"],
  date: ["preset", "range"],
  boolean: ["is"],
} as const;

export type FilterKind = keyof typeof OPERATORS;
export type Operator = (typeof OPERATORS)[FilterKind][number];

export const DATE_PRESETS = ["today", "this_week", "this_month", "last_30_days"] as const;
export const MAX_FILTERS = 20;

export interface Condition {
  field: string;
  operator: Operator;
  value: string;
}

const QUANTITY = /^\d{1,9}(\.\d{1,3})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validRange(value: string, bound: RegExp): boolean {
  const [low = "", high = "", ...more] = value.split(",");
  return more.length === 0 && low + high !== "" && [low, high].every((v) => !v || bound.test(v));
}

export function isValidValue(kind: FilterKind, operator: Operator, value: string): boolean {
  switch (operator) {
    case "empty":
      return true;
    case "range":
      return validRange(value, kind === "date" ? DAY : QUANTITY);
    case "preset":
      return (DATE_PRESETS as readonly string[]).includes(value);
    case "is":
      return value === "true" || value === "false";
    case "eq":
      return kind === "quantity" ? QUANTITY.test(value) : value.trim() !== "";
    case "in":
    case "not_in":
      return kind === "record" ? /^\d+(,\d+)*$/.test(value) : value !== "";
    case "contains":
      return value.trim() !== "";
  }
}

export function formatFilter({ field, operator, value }: Condition): string {
  return `${field}:${operator}:${value.trim()}`;
}

/** `null` for anything the filter bar could not have written. */
export function parseFilter(
  raw: unknown,
  kinds: Readonly<Record<string, FilterKind>>,
): Condition | null {
  const match = typeof raw === "string" ? /^(\w+):(\w+):(.*)$/.exec(raw) : null;
  const [, field = "", operator = "", value = ""] = match ?? [];
  const kind = Object.hasOwn(kinds, field) ? kinds[field] : undefined;
  if (!kind || !(OPERATORS[kind] as readonly string[]).includes(operator)) return null;
  const condition = { field, operator: operator as Operator, value };
  return isValidValue(kind, condition.operator, value) ? condition : null;
}
