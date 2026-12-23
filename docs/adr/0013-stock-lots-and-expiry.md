# 13. Stock lots carry the expiry date

Status: accepted, 2026-12-22

## Context

The same ingredient arrives in separate deliveries that expire on different
days, and the shop wants a warning a week before. The inventory ledger (slice 1)
is not built.

## Decision

- A new `inventory.StockLot` holds ingredient, optional package, quantity in base
  units, received date and a required expiry date. An ingredient is not
  duplicated per delivery.
- Name plus brand is unique, case-insensitive. No brand counts as one value.
- A lot stores what arrived, never what remains. Slice 1's movements will
  reference lots and the balance stays their sum (ADR-0001). `active` only marks a
  lot as used up.
- The warning is a query (`?expiring=true`, 7 days, business date) read by the
  bell. No scheduled job and no stored notifications.

## Consequences

- Until slice 1, a partly used lot still shows its received quantity.
- `lot_code`, `source` and `prep_batch` from the plan arrive with their slices.
- Alerts appear only while somebody has the app open; email or Telegram would
  need a scheduled task.
