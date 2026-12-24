/** A bill line's draft, its rules and the body it becomes. */

import type { Ingredient } from "@/api/queries";
import type { components } from "@/api/schema";
import { unitsFor, type ReceivedUnit } from "@/lib/units";
import {
  date,
  dateOrder,
  decimal,
  integer,
  maxLength,
  money,
  range,
  required,
  type ErrorCode,
} from "@/lib/validate";

export interface Line {
  key: number;
  ingredient: string;
  package: string;
  count: string;
  qty: string;
  /** Empty until chosen: the ingredient decides which unit it starts on. */
  unit: string;
  amount: string;
  expires_on: string;
  /** Part of the line arrived unusable: bought and paid for, then thrown away. */
  damaged: boolean;
  damaged_qty: string;
  damaged_unit: string;
  damaged_reason: string;
  damaged_note: string;
}

export const ARRIVAL_REASONS = ["quality", "dropped", "spoilage"] as const;

export const damagedUnitOf = (line: Line, ingredient: Ingredient | undefined) =>
  (line.damaged_unit || unitOf(line, ingredient)) as ReceivedUnit;

export const unitOf = (line: Line, ingredient: Ingredient | undefined) =>
  (line.unit || unitsFor(ingredient?.base_unit ?? "each").fallback) as ReceivedUnit;

export function lineCodes(
  line: Line,
  ingredient: Ingredient | undefined,
  received: string,
): Record<string, ErrorCode | null> {
  const k = `l${line.key}_`;
  const packed = line.package !== "";
  const tracked = ingredient?.is_tracked !== false;
  return {
    [`${k}ingredient`]: required(line.ingredient),
    [`${k}count`]: packed
      ? (required(line.count) ?? integer(line.count) ?? range(line.count, 1, 1_000_000))
      : null,
    [`${k}qty`]: packed
      ? null
      : (required(line.qty) ?? decimal(line.qty, 3) ?? range(line.qty, 0.001, 99_999_999)),
    [`${k}amount`]: required(line.amount) ?? money(line.amount, 10_000_000),
    [`${k}expires_on`]: tracked
      ? (required(line.expires_on) ?? date(line.expires_on) ?? dateOrder(received, line.expires_on))
      : null,
    [`${k}damaged_qty`]:
      line.damaged && tracked
        ? (required(line.damaged_qty) ??
          decimal(line.damaged_qty, 3) ??
          range(line.damaged_qty, 0.001, 99_999_999))
        : null,
    [`${k}damaged_note`]: maxLength(line.damaged_note, 200),
  };
}

export function lineInput(
  line: Line,
  ingredient: Ingredient | undefined,
): components["schemas"]["ReceiptLineRequest"] {
  return {
    ingredient: Number(line.ingredient),
    line_total: line.amount.trim(),
    ...(line.package
      ? { package: Number(line.package), package_count: Number(line.count) }
      : { qty: line.qty.trim(), unit: unitOf(line, ingredient) }),
    ...(ingredient?.is_tracked === false ? {} : { expires_on: line.expires_on }),
    ...(line.damaged && ingredient?.is_tracked !== false
      ? {
          damaged: {
            qty: line.damaged_qty.trim(),
            unit: damagedUnitOf(line, ingredient),
            reason: line.damaged_reason as (typeof ARRIVAL_REASONS)[number],
            note: line.damaged_note.trim(),
          },
        }
      : {}),
  };
}
