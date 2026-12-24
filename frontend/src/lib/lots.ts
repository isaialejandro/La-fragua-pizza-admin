/** How a lot reads on screen. The days left are the server's (business date). */

import type { StockLot } from "@/api/queries";
import type { Tone } from "@/components/tone";

import { quantity } from "./stock";

export const WARNING_DAYS = 7;

/** What is left of the lot, not what arrived. */
export function lotQuantity(lot: Pick<StockLot, "base_unit" | "remaining">): string {
  return quantity(lot.base_unit, lot.remaining);
}

export function expiryKey(daysLeft: number) {
  if (daysLeft < 0) return "lots.expired";
  return daysLeft === 0 ? "lots.expiresToday" : "lots.expiresIn";
}

/** A decimal string such as "0.000": nothing left of the lot. */
export function isUsedUp(lot: Pick<StockLot, "remaining">): boolean {
  return /^-?0(\.0+)?$/.test(lot.remaining);
}

export function expiryTone(lot: Pick<StockLot, "remaining" | "days_left">): Tone {
  if (isUsedUp(lot)) return "neutral";
  if (lot.days_left < 0) return "err";
  return lot.days_left <= WARNING_DAYS ? "warn" : "ok";
}

/** The calendar date on this device, as a date input writes it. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The `occurred_at` to send for a day: today is "now" to the server, an earlier day its midday. */
export function occurredAt(day: string): { occurred_at?: string } {
  return day === today() ? {} : { occurred_at: new Date(`${day}T12:00:00`).toISOString() };
}
