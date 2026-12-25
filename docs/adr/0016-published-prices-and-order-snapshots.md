# ADR-0016: Published prices and order snapshots

- **Status:** Accepted (owner's answers of 2026-12-24)
- **Spec:** [product-costing.md](../specs/product-costing.md)

## Context
A product's cost moves with wages, rates, ingredient prices and IVA. The menu
must not move with it, and an order must keep the figures it was sold with.

## Decision
- **The menu price is the latest `PricePublication`.** The system computes a
  price; only a person who publishes it changes the menu. Publishing sends the
  price the person saw, and is refused (409) if it is no longer the computed one.
- **Prices include IVA.** The tax is split out of the ticket's total once, after
  the discount. The tip is worked out on the amount before IVA and carries none.
- **Parameters are append-only rows with a start date**, each with a default and
  an optional custom value. Custom wins; a blank custom row goes back to the
  default. A value nobody could verify has no default, and nothing is computed
  until the owner gives it.
- **An order freezes its prices, IVA and totals. Costs are frozen in a separate
  table** (`OrderLineCost`), read only through `orders/{id}/costs/`.
- **Every costing endpoint needs `sales.view_costing`**, also the ones that
  write, because their answers carry costs.
- **Orders and their lines are named by the client** with UUIDs. The order's id is
  also its idempotency key, so sending a ticket again cannot sell it twice.
- **A folio is the device's number and its own count** (`T2-00042`). Each browser
  mints an id and keeps it; the server gives it the next free number on its first
  sale (owner's choice, 2026-12-24). A refused order uses up neither.
- **A wrong order is voided, never edited.** `OrderVoid` is a row beside the order
  with who, when and why. The order's prices, tax and costs do not change, and it
  can be voided once, on any day. `sales.void_ticket` guards it.
- The server prices each order. The client's `expected_total` only has to match.

## Consequences
- A wage or IVA change leaves the menu as it was until someone republishes.
  Until then the margin absorbs it, and Costing shows both prices.
- An order can be sold while parameters are missing; it then has no cost, and
  says so. It is never filled in afterwards.
- Clearing a browser's data makes it a new device with the next number.
- Anything that adds up sales must leave out orders that have a void.
- Voiding does not return stock, because selling does not take any yet.
- Frozen cost and margin are per unit before the ticket's discount.
