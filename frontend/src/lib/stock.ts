/** Stored base units, shown as the kilos and litres the shop thinks in. */

import { formatDecimalString } from "./format";
import { ENTRY_UNITS, placesOf, shiftDecimal, UNIT_SYMBOL, type EntryUnit } from "./units";

/** The unit an amount of this ingredient is read and typed in. */
export function displayUnit(baseUnit: string): EntryUnit {
  return ENTRY_UNITS[baseUnit as keyof typeof ENTRY_UNITS]?.[0] ?? "each";
}

/** A base-unit decimal string in the display unit, without its symbol. */
export function inDisplayUnit(baseUnit: string, value: string): string {
  return shiftDecimal(value, -placesOf(displayUnit(baseUnit)));
}

/** "-1.5 kg". The sign is split off because the shifting works on magnitudes. */
export function quantity(baseUnit: string, value: string): string {
  const sign = value.startsWith("-") ? "-" : "";
  const amount = inDisplayUnit(baseUnit, value.slice(sign.length));
  return `${sign}${formatDecimalString(amount)} ${UNIT_SYMBOL[displayUnit(baseUnit)]}`;
}
