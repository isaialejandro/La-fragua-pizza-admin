# 14. Stock changes only through strictly append-only movements

Status: accepted, 2026-12-22. Amends ADR-0001 and ADR-0013.

## Context

Slice 1 adds the ledger. ADR-0001 allowed an adjustment to be edited for 24
hours. ADR-0013 let a lot be deleted, or marked used up with a flag, which
changes stock without recording who did it or why.

## Decision

- A `StockMovement` is never updated or deleted, from the first second. The
  model and its queryset refuse both. A mistake is corrected by reversing it,
  once, with a reason.
- A lot cannot be deleted and has no `active` flag. What is left of it is the
  sum of its movements.
- Every posting goes through `inventory/services.py`, which locks the
  ingredient row first.
- A reversal may not take stock below zero.

## Consequences

- The history always explains the balance.
- A mistyped lot is reversed, not removed, so it stays listed as used up.
- Until the inventory screens arrive (1C), reversing is available in the API
  only.

## Alternatives rejected

- **A 24-hour edit window.** A second code path that rewrites history, to save
  one reversal row.
- **Keeping `active` beside the ledger.** Two sources of truth for one balance.
