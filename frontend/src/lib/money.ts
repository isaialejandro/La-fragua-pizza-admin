/**
 * Money arithmetic, in integer cents.
 *
 * The server sends money as decimal **strings** because it is `Decimal` in
 * Postgres (ADR-0002's sibling rule in `docs/frontend/state.md`). A till that
 * adds those with `Number()` will eventually tell somebody their change is
 * $0.01 short, and no amount of rounding at the end repairs a sum that drifted
 * on the way. So every total in this app is computed on integers and converted
 * back to a string exactly once, at the edge.
 *
 * Cents, not a decimal library: the shop's currency has two decimal places and
 * a `number` holds integer cents exactly up to ~90,000,000,000,000 -- far past
 * any till. A dependency would buy nothing here.
 */

/** Two decimal places: this app prices in MXN. */
const SCALE = 100;

/**
 * "12.50" -> 1250. Throws on anything that is not a plain decimal, because a
 * silent 0 in a total is worse than a crash in a test.
 */
export function toCents(decimal: string): number {
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(decimal.trim());
  if (!match) throw new RangeError(`not a money string: ${decimal}`);

  const [, sign, whole, fraction = ""] = match;
  const cents = Number(whole) * SCALE + Number(fraction.padEnd(2, "0"));
  return sign ? -cents : cents;
}

/** 1250 -> "12.50". The inverse, and the only way cents become text. */
export function fromCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  return `${sign}${Math.trunc(absolute / SCALE)}.${String(absolute % SCALE).padStart(2, "0")}`;
}

/** A line's total. Quantity is a whole count; nobody sells 1.5 pizzas. */
export function lineTotal(unitCents: number, quantity: number): number {
  return unitCents * quantity;
}

export function sumCents(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/**
 * Tax on a subtotal.
 *
 * `rate` is a percentage (16 for Mexico's IVA), and the result is rounded half
 * up on the whole subtotal -- never per line, which is how a receipt ends up a
 * cent away from the card terminal.
 */
export function taxOf(subtotalCents: number, ratePercent: number): number {
  return Math.round((subtotalCents * ratePercent) / 100);
}

/**
 * The tax already inside a price, as Mexican menu prices carry IVA.
 * Rounded on the net, so net + tax is exactly the price.
 */
export function includedTax(grossCents: number, ratePercent: number): number {
  return grossCents - Math.round((grossCents * 100) / (100 + ratePercent));
}

/** What the customer hands over minus what they owe. Negative means short. */
export function changeDue(tenderedCents: number, totalCents: number): number {
  return tenderedCents - totalCents;
}
