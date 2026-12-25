/** A sale product as it is typed: its rules, and the body it becomes. */

import type {
  CostLine,
  CostLineInput,
  MenuCategory,
  SaleProduct,
  SaleProductInput,
} from "@/api/sales";
import { displayUnit, inDisplayUnit } from "@/lib/stock";
import { shiftDecimal } from "@/lib/units";
import { decimal, integer, range, required, type ErrorCode } from "@/lib/validate";

export interface LineDraft {
  /** Identifies the row while its neighbours come and go. */
  key: number;
  kind: CostLine["kind"];
  basis: CostLine["basis"];
  from: "amount" | "ingredient";
  description: string;
  amount: string;
  expenseType: string;
  ingredient: string;
  ingredientName: string;
  baseUnit: string;
  qty: string;
  unit: string;
}

export interface ProductDraft {
  name: string;
  category: MenuCategory;
  available: boolean;
  active: boolean;
  batchYield: string;
  laborMinutes: string;
  kwh: string;
  waterLitres: string;
  markup: string;
  lines: readonly LineDraft[];
}

export const newLine = (key: number, patch: Partial<LineDraft>): LineDraft => ({
  key,
  kind: "base",
  basis: "unit",
  from: "amount",
  description: "",
  amount: "",
  expenseType: "",
  ingredient: "",
  ingredientName: "",
  baseUnit: "",
  qty: "",
  unit: "",
  ...patch,
});

/** "12.500" is what the server stores; "12.5" is what a person typed. */
const plain = (value: string | null | undefined) => shiftDecimal(value ?? "", 0);

const QTY_PLACES = 3;

/** In kilos or litres, unless that takes more decimals than the field accepts. */
function amountOf(baseUnit: string, value: string): { qty: string; unit: string } {
  const qty = inDisplayUnit(baseUnit, value);
  return (qty.split(".")[1]?.length ?? 0) <= QTY_PLACES
    ? { qty, unit: displayUnit(baseUnit) }
    : { qty: plain(value), unit: baseUnit };
}

function toLine(line: CostLine, key: number): LineDraft {
  const baseUnit = line.base_unit ?? "";
  return newLine(key, {
    kind: line.kind,
    basis: line.basis,
    from: line.ingredient ? "ingredient" : "amount",
    description: line.description ?? "",
    amount: plain(line.amount),
    expenseType: String(line.expense_type ?? ""),
    ingredient: String(line.ingredient ?? ""),
    ingredientName: line.ingredient ? line.name : "",
    baseUnit,
    ...(line.ingredient ? amountOf(baseUnit, line.qty_base) : {}),
  });
}

export function toDraft(product?: SaleProduct): ProductDraft {
  return {
    name: product?.name ?? "",
    category: product?.category ?? "pizza",
    available: product?.available ?? true,
    active: product?.active ?? true,
    batchYield: String(product?.batch_yield ?? 1),
    laborMinutes: String(product?.labor_minutes ?? 0),
    kwh: plain(product?.kwh ?? "0"),
    waterLitres: plain(product?.water_litres ?? "0"),
    markup: plain(product?.markup_percent),
    lines: product?.cost_lines?.map(toLine) ?? [newLine(0, {})],
  };
}

const number = (value: string, places: number, min: number, max: number) =>
  required(value) ?? decimal(value, places) ?? range(value, min, max);
const whole = (value: string, min: number, max: number) =>
  required(value) ?? integer(value) ?? range(value, min, max);

/** Mirrors the server's rules (ADR-0011). */
export function draftErrors(draft: ProductDraft): Record<string, ErrorCode | null> {
  const lines = draft.lines.flatMap((line): [string, ErrorCode | null][] => {
    const k = `l${line.key}_`;
    return [
      [`${k}expense`, line.kind === "expense" ? required(line.expenseType) : null],
      ...(line.from === "ingredient"
        ? ([
            [`${k}ingredient`, required(line.ingredient)],
            [`${k}qty`, number(line.qty, QTY_PLACES, 0.001, 99_999_999)],
          ] as [string, ErrorCode | null][])
        : ([
            [`${k}description`, line.kind === "base" ? required(line.description) : null],
            [`${k}amount`, number(line.amount, 4, 0, 99_999_999)],
          ] as [string, ErrorCode | null][])),
    ];
  });

  return {
    name: required(draft.name),
    batch_yield: whole(draft.batchYield, 1, 10_000),
    labor_minutes: whole(draft.laborMinutes, 0, 10_000),
    kwh: number(draft.kwh, 3, 0, 10_000),
    water_litres: number(draft.waterLitres, 3, 0, 100_000),
    markup_percent: decimal(draft.markup, 2) ?? range(draft.markup, 0, 2000),
    ...Object.fromEntries(lines),
  };
}

function lineBody(line: LineDraft): CostLineInput {
  const shared = {
    kind: line.kind,
    basis: line.basis,
    description: line.from === "amount" ? line.description.trim() : "",
    expense_type: line.kind === "expense" ? Number(line.expenseType) : null,
  };
  return line.from === "ingredient"
    ? {
        ...shared,
        ingredient: Number(line.ingredient),
        qty: line.qty.trim(),
        entry_unit: line.unit as NonNullable<CostLineInput["entry_unit"]>,
      }
    : { ...shared, amount: line.amount.trim() };
}

export function toBody(draft: ProductDraft): SaleProductInput {
  return {
    name: draft.name.trim(),
    category: draft.category,
    available: draft.available,
    active: draft.active,
    batch_yield: Number(draft.batchYield),
    labor_minutes: Number(draft.laborMinutes),
    kwh: draft.kwh.trim(),
    water_litres: draft.waterLitres.trim(),
    markup_percent: draft.markup.trim() || null,
    cost_lines: draft.lines.map(lineBody),
  };
}
