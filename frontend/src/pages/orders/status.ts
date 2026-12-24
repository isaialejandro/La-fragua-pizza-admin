/**
 * How an order status is shown: its label, and its tone as a chip.
 *
 * Its own module because three screens need it -- the dashboard, the orders
 * table and (later) the register -- and a map exported from a component file
 * breaks Vite's fast refresh, which the lint rule enforces.
 */

import type { Tone } from "@/components/tone";
import type { MessageKey } from "@/i18n/messages";
import type { OrderStatus } from "@/mock/shop";

export const STATUS_LABEL: Record<OrderStatus, MessageKey> = {
  open: "order.status.open",
  preparing: "order.status.preparing",
  ready: "order.status.ready",
  served: "order.status.served",
  paid: "order.status.paid",
  void: "order.status.void",
};

/** Voided is the only failure; in-flight is a warning; done is fine. */
export const STATUS_TONE: Record<OrderStatus, Tone> = {
  open: "neutral",
  preparing: "warn",
  ready: "ok",
  served: "ok",
  paid: "ok",
  void: "err",
};
