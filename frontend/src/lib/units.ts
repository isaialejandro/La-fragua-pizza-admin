/**
 * The units a person types and reads amounts in.
 *
 * Grams and millilitres are what is stored; people buy and price in kilos and
 * litres. The server converts what is saved (ADR-0002). This only moves the
 * decimal point for display, on strings, so no amount passes through a float.
 */

export type BaseUnit = "g" | "ml" | "each";
export type EntryUnit = "kg" | "g" | "l" | "ml" | "each";

/** The first entry is the one a form starts on. */
export const ENTRY_UNITS: Record<BaseUnit, readonly EntryUnit[]> = {
  g: ["kg", "g"],
  ml: ["l", "ml"],
  each: ["each"],
};

export const UNIT_SYMBOL: Record<EntryUnit, string> = {
  kg: "kg",
  g: "g",
  l: "L",
  ml: "ml",
  each: "pza",
};

/** How many decimal places separate the unit from its base unit. */
export function placesOf(unit: EntryUnit): number {
  return unit === "kg" || unit === "l" ? 3 : 0;
}

/**
 * Multiply a non-negative decimal string by 10^places (negative divides).
 * Anything that is not such a number comes back as it was.
 */
export function shiftDecimal(value: string, places: number): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return value;

  const [, whole = "", fraction = ""] = match;
  const point = whole.length + places;
  const digits = (whole + fraction)
    .padStart((whole + fraction).length + Math.max(0, 1 - point), "0")
    .padEnd(Math.max(point, 0), "0");
  const at = Math.max(point, 1);
  const integer = digits.slice(0, at).replace(/^0+(?=\d)/, "");
  const decimals = digits.slice(at).replace(/0+$/, "");

  return decimals ? `${integer}.${decimals}` : integer;
}

/** Every unit a received quantity may be given in; the server converts them. */
export type ReceivedUnit =
  "mg" | "g" | "kg" | "oz" | "lb" | "ml" | "cl" | "l" | "fl_oz" | "each" | "dozen";

interface Units {
  readonly units: readonly ReceivedUnit[];
  /** Stated, not "the last one": the shop buys in kilos and litres. */
  readonly fallback: ReceivedUnit;
}

const EACH: Units = { units: ["each"], fallback: "each" };

const BY_BASE: Record<string, Units> = {
  g: { units: ["mg", "g", "kg", "oz", "lb"], fallback: "kg" },
  ml: { units: ["ml", "cl", "l", "fl_oz"], fallback: "l" },
  each: { units: ["each", "dozen"], fallback: "each" },
};

export function unitsFor(baseUnit: string): Units {
  return BY_BASE[baseUnit] ?? EACH;
}
