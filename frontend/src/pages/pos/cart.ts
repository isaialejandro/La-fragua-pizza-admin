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
 */

import { fromCents, lineTotal, sumCents, taxOf, toCents } from "@/lib/money";
import type { MenuItem } from "@/mock/shop";

export interface CartLine {
  itemId: number;
  name: string;
  /** Decimal string, as priced. */
  unitPrice: string;
  quantity: number;
}

export interface CartTotals {
  /** Decimal strings, ready to render. */
  subtotal: string;
  tax: string;
  total: string;
  /** The count shown on the Charge button. */
  itemCount: number;
}

/**
 * Add one of an item.
 *
 * A second tap on the same product raises its quantity rather than adding a
 * second line -- a ticket with "Margherita" on it three times is a ticket
 * nobody can read back to a customer.
 */
export function addItem(lines: readonly CartLine[], item: MenuItem): CartLine[] {
  const existing = lines.find((line) => line.itemId === item.id);

  if (existing) {
    return lines.map((line) =>
      line.itemId === item.id ? { ...line, quantity: line.quantity + 1 } : line,
    );
  }

  return [...lines, { itemId: item.id, name: item.name, unitPrice: item.price, quantity: 1 }];
}

/**
 * Set a line's quantity.
 *
 * Dropping to zero removes the line: a zero-quantity row on a receipt is a
 * mistake waiting to be charged for.
 */
export function setQuantity(
  lines: readonly CartLine[],
  itemId: number,
  quantity: number,
): CartLine[] {
  if (quantity <= 0) return removeItem(lines, itemId);

  return lines.map((line) => (line.itemId === itemId ? { ...line, quantity } : line));
}

export function removeItem(lines: readonly CartLine[], itemId: number): CartLine[] {
  return lines.filter((line) => line.itemId !== itemId);
}

/** What one line comes to, as a decimal string. */
export function lineSubtotal(line: CartLine): string {
  return fromCents(lineTotal(toCents(line.unitPrice), line.quantity));
}

/**
 * The foot of the ticket.
 *
 * Tax is taken once on the subtotal, never per line -- per-line rounding is
 * how a receipt ends up a cent away from the card terminal.
 */
export function totals(lines: readonly CartLine[], taxPercent: number): CartTotals {
  const subtotalCents = sumCents(
    lines.map((line) => lineTotal(toCents(line.unitPrice), line.quantity)),
  );
  const taxCents = taxOf(subtotalCents, taxPercent);

  return {
    subtotal: fromCents(subtotalCents),
    tax: fromCents(taxCents),
    total: fromCents(subtotalCents + taxCents),
    itemCount: lines.reduce((count, line) => count + line.quantity, 0),
  };
}
