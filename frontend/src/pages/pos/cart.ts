/**
 * The ticket: what is on it, and what it comes to.
 *
 * Pure functions over a plain array, kept apart from the screen that draws it.
 * A till's arithmetic is the one part of a point of sale that absolutely must
 * be right, and logic that needs a rendered component to exercise it is logic
 * that gets tested loosely or not at all.
 *
 * Every function returns a new ticket rather than mutating the one it was
 * given, so React sees a changed reference and the previous state stays
 * intact for an undo.
 *
 * Money is integer cents throughout (src/lib/money.ts). Each rounding happens
 * once: prices include IVA, so the tax is split out of the discounted total, not
 * per line; the tip is on the discounted amount before tax.
 */

import { newUuid } from "@/lib/identity";
import { fromCents, includedTax, lineTotal, sumCents, toCents } from "@/lib/money";
import type { Menu, MenuProduct } from "@/api/sales";

/** A size or an extra chosen on a product, with what it adds to the price. */
export interface LineOption {
  id: number;
  label: string;
  /** Decimal string; may be "0.00" for an option included in the price. */
  priceDelta: string;
}

export interface CartLine {
  /** The order line's id, minted here so sending the ticket again sends the same one. */
  id: string;
  /** Identifies a line: the same product with the same options and note is one line. */
  key: string;
  itemId: number;
  name: string;
  /** Decimal string, as priced, before options. */
  unitPrice: string;
  options: readonly LineOption[];
  note: string;
  quantity: number;
}

export interface LineConfig {
  options?: readonly LineOption[];
  note?: string;
  quantity?: number;
}

export interface TotalsConfig {
  /** Whole percent, 0 to 30. */
  discountPercent?: number;
  /** Whole percent of the discounted subtotal. */
  tipPercent?: number;
}

export interface CartTotals {
  /** Decimal strings, ready to render. */
  subtotal: string;
  discount: string;
  tax: string;
  tip: string;
  total: string;
  /** The count shown on the Charge button. */
  itemCount: number;
}

export const MAX_DISCOUNT_PERCENT = 30;
/** Per line; the server refuses more. */
export const MAX_QUANTITY = 99;

const capped = (quantity: number) => Math.min(quantity, MAX_QUANTITY);

/** The key that makes two configurations of one product the same line. */
function keyFor(itemId: number, options: readonly LineOption[], note: string): string {
  const chosen = options
    .map((option) => option.label)
    .sort()
    .join("|");
  return `${itemId}#${chosen}#${note.trim()}`;
}

/** What one unit of a line costs, options included, in cents. */
function unitCents(line: CartLine): number {
  return line.options.reduce(
    (sum, option) => sum + toCents(option.priceDelta),
    toCents(line.unitPrice),
  );
}

/**
 * Add a configured product.
 *
 * The same product with the same options and note raises the quantity of the
 * existing line rather than adding a second one: a ticket with "Margherita"
 * three times is a ticket nobody can read back to a customer.
 */
export function addItem(
  lines: readonly CartLine[],
  item: Pick<MenuProduct, "id" | "name" | "price">,
  config: LineConfig = {},
): CartLine[] {
  const options = config.options ?? [];
  const note = config.note ?? "";
  const quantity = config.quantity ?? 1;
  const key = keyFor(item.id, options, note);
  const existing = lines.find((line) => line.key === key);

  if (existing) {
    return lines.map((line) =>
      line.key === key ? { ...line, quantity: capped(line.quantity + quantity) } : line,
    );
  }

  return [
    ...lines,
    {
      id: newUuid(),
      key,
      itemId: item.id,
      name: item.name,
      unitPrice: item.price,
      options,
      note,
      quantity,
    },
  ];
}

/**
 * Set a line's quantity.
 *
 * Dropping to zero removes the line: a zero-quantity row on a receipt is a
 * mistake waiting to be charged for.
 */
export function setQuantity(lines: readonly CartLine[], key: string, quantity: number): CartLine[] {
  if (quantity <= 0) return removeItem(lines, key);

  return lines.map((line) => (line.key === key ? { ...line, quantity: capped(quantity) } : line));
}

export function removeItem(lines: readonly CartLine[], key: string): CartLine[] {
  return lines.filter((line) => line.key !== key);
}

/**
 * The ticket at the menu's current prices, so one opened before a price was published
 * is charged what the menu says now. The server refuses any other total.
 */
export function repriced(lines: readonly CartLine[], menu: Menu | undefined): readonly CartLine[] {
  if (!menu) return lines;
  const products = new Map(menu.products.map((row) => [row.id, row.price]));
  const options = new Map(menu.options.map((row) => [row.id, row.price]));
  return lines.map((line) => ({
    ...line,
    unitPrice: products.get(line.itemId) ?? line.unitPrice,
    options: line.options.map((option) => ({
      ...option,
      priceDelta: options.get(option.id) ?? option.priceDelta,
    })),
  }));
}

/** The first line the menu no longer sells as it was ordered, options included. */
export function unavailable(
  lines: readonly CartLine[],
  menu: Menu | undefined,
): CartLine | undefined {
  if (!menu) return undefined;
  const products = new Set(menu.products.filter((row) => row.available).map((row) => row.id));
  const options = new Set(menu.options.map((row) => row.id));
  return lines.find(
    (line) => !products.has(line.itemId) || line.options.some((option) => !options.has(option.id)),
  );
}

/** What one line comes to, as a decimal string. */
export function lineSubtotal(line: CartLine): string {
  return fromCents(lineTotal(unitCents(line), line.quantity));
}

/**
 * The foot of the ticket, in the order a till shows it:
 *
 *   subtotal, minus the discount, plus tax on what remains, plus the tip.
 *
 * Tax is taken once on the discounted subtotal, never per line -- per-line
 * rounding is how a receipt ends up a cent away from the card terminal. The
 * tip is not taxed.
 */
export function totals(
  lines: readonly CartLine[],
  taxPercent: number,
  config: TotalsConfig = {},
): CartTotals {
  const subtotalCents = sumCents(lines.map((line) => lineTotal(unitCents(line), line.quantity)));

  const discountPercent = Math.min(Math.max(config.discountPercent ?? 0, 0), MAX_DISCOUNT_PERCENT);
  const discountCents = Math.round((subtotalCents * discountPercent) / 100);
  const afterDiscount = subtotalCents - discountCents;

  const taxCents = includedTax(afterDiscount, taxPercent);
  const beforeTax = afterDiscount - taxCents;
  const tipCents = Math.round((beforeTax * Math.max(config.tipPercent ?? 0, 0)) / 100);

  return {
    subtotal: fromCents(subtotalCents),
    discount: fromCents(discountCents),
    tax: fromCents(taxCents),
    tip: fromCents(tipCents),
    total: fromCents(afterDiscount + tipCents),
    itemCount: lines.reduce((count, line) => count + line.quantity, 0),
  };
}
