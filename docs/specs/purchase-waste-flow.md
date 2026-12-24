# Purchase, stock and waste flow

Status: part A built (2026-12-24). Part B (Telegram) pending, to be done later.

## Flow

1. Someone buys at the store and gets a receipt.
2. The receipt is entered by hand (**Record purchase**), or a photo is sent to a
   Telegram bot that reads it, validates it and creates the same receipt.
3. Each bought product adds to the matching product in Inventory. A product with
   different properties is a separate, similar product.
4. Damaged or poor-condition products are still bought and paid for, then recorded
   as waste.
5. The Overview shows the money lost to waste.

## Rule: no new module, no duplicated data

Waste stays a `WasteLog` tagged with a reason and linked to a lot. Money lost is
computed from the stock movements (quantity x unit cost); nothing is stored twice.

## Already built

- Manual purchase with "+" for new ingredients and presentations.
- Each purchase line is its own lot (quantity, cost, expiry); the ingredient's
  stock is the sum of its lots.
- Waste by lot and reason, with the lot's cost on each movement; voiding.

## Part A (app), built

- Purchase line: optional **Arrived damaged** (quantity, reason defaulting to
  Quality, note). Bill, lot and waste save together or not at all. The quantity
  cannot exceed the line's. Needs register-purchase and register-waste.
- Waste list: cost column. Overview: waste cost for a period, by reason. Both
  only for users who may see costs (`view_cost`).
- Refuse waste dated before its lot was received.
- Voiding a bill with damaged items: void the waste first (existing rule).

## Part B (Telegram intake)

Slice 6 of the plan (`docs/plan/la-fragua-plan-v2.md`, section 7). It creates the
same receipt as part A, only after a person confirms.

## Decided

- Same product = same name and brand; a size is a presentation, an expiry date
  a lot. All add to one total.
- Part A first. The bot belongs to the inventory intake, with purchases waiting
  in a pending state: after reading the ticket it asks for the missing data
  (such as expiry dates), then stores everything.
