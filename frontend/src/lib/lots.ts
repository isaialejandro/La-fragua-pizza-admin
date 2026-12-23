/** How a lot reads on screen. The days left are the server's (business date). */

import type { StockLot } from "@/api/queries";
import type { Tone } from "@/components/tone";

import { formatDecimalString } from "./format";
import { ENTRY_UNITS, placesOf, shiftDecimal, UNIT_SYMBOL } from "./units";

export const WARNING_DAYS = 7;

export function lotQuantity(lot: Pick<StockLot, "base_unit" | "qty_base">): string {
  const unit = ENTRY_UNITS[lot.base_unit as keyof typeof ENTRY_UNITS][0] ?? "each";
  return `${formatDecimalString(shiftDecimal(lot.qty_base, -placesOf(unit)))} ${UNIT_SYMBOL[unit]}`;
}

export function expiryKey(daysLeft: number) {
  if (daysLeft < 0) return "lots.expired";
  return daysLeft === 0 ? "lots.expiresToday" : "lots.expiresIn";
}

export function expiryTone(lot: Pick<StockLot, "active" | "days_left">): Tone {
  if (lot.active === false) return "neutral";
  if (lot.days_left < 0) return "err";
  return lot.days_left <= WARNING_DAYS ? "warn" : "ok";
}

/** The calendar date on this device, as a date input writes it. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
