
# Spec: Slice 1 — Inventory Ledger, Lots (FEFO), Receipts, Counts & Waste

- **Status:** Built, awaiting owner sign-off. Delivery (Slice 0.5) is still pending, so it is not yet deployed. Shortfall movements come with orders (Slice 4).
- **Slice / Roadmap Ref:** Slice 1 (Inventory)
- **Branch:** `feature/slice-1-inventory`
- **Related ADRs:** ADR-0001, ADR-0002, ADR-0003, ADR-0005, ADR-0007, ADR-0008, ADR-0011

---

## 1. Problem & Goal
La Fragua Pizza Mx needs an auditable stock system that tracks ingredient quantities, supplier receipts/bills, FEFO (First-Expired, First-Out) lots, physical inventory counts, waste, and par-level alerts. Stock balances must never be stored as mutable fields—they are computed from an append-only ledger.

## 2. Scope Boundaries
- **In Scope (Vertical Sub-Slices):**
  - **1A — Ledger & Lots (BE + Contract):** Append-only `StockMovement` ledger, `StockLot` (expiry/FEFO), computed balance queries (`Sum()`), par-level status, and unit conversion enforcement.
  - **1B — Receipts, Counts & Waste (BE + Contract):** Supplier receipts (including supplier bills/invoices), physical count adjustments, and waste entries—each writing immutable ledger movements with `IdempotencyKey` support.
  - **1C — Inventory UI (FE):** Screens for Stock Overview (par-level alerts), Receive Stock / Supplier Bills, Physical Count, and Waste Log—replacing mockup-only screens with real API wiring.
- **Out of Scope (Non-Goals):**
  - Client-facing CFDI invoicing (explicitly deferred pending fiscal-scope decision).
  - Recipe cost rollups (Slice 2) and prep batches (Slice 3).
  - Receipt OCR / Telegram bot intake (Slice 6).
- **Must Not (Hard Invariants):**
  - NEVER store a mutable `current_stock` / `balance` column on `Ingredient` or `StockLot` (ADR-0001).
  - NEVER mutate base units on existing ingredients (ADR-0002).
  - NEVER use `Number()` on money/cost decimals; store/transfer decimal strings and compute in integer cents on FE.
  - Every ViewSet action MUST enforce explicit Django Group permissions (ADR-0007).

## 3. Contracts & Interfaces
- **Backend / OpenAPI Impact:**
  - New Django app `backend/apps/inventory/` with migrations (ADR-0005).
  - Bilingual `es`/`en` columns where user-facing labels exist (ADR-0003).
  - Explicit permission codenames added to `backend/apps/accounts/permissions.py` and seeded via `make seed`.
  - Run `make api-client` to regenerate OpenAPI schema and `frontend/src/api/schema.d.ts` (ADR-0008).
- **Frontend Routes & Components:**
  - Register routes in `frontend/src/app/routeMeta.ts`.
  - Use PostLora template components (`PageHeader`, `SectionCard`, `StatTile`, `StatusBadge`, `FormModal`, `SmokeDialog`, `table.tbl`).
- **Validation Rules (`validate.ts`):** Mirror all server serializer rules (`required`, `decimal`, `money`, `date`, `dateOrder`, `range`).
- **i18n Keys:** All labels, movement types, statuses, and errors in both `es` and `en`.
- **Data Mode:** Real API (remove `<PreviewBadge />` on wired screens).

## 4. Acceptance Scenarios
| ID | Scenario (WHEN / THEN) | Verification |
|---|---|---|
| AC-01 | WHEN a supplier receipt is posted for 2 purchase packages, THEN an immutable `StockMovement` is recorded in base units, `StockLot` expiry is stored, and computed `Sum()` balance increases accurately. | Django Test (≥98%) |
| AC-02 | WHEN a physical count or waste entry is submitted, THEN a compensating ledger movement is appended (never updating/deleting prior rows) and duplicate requests with the same `IdempotencyKey` do not double-post. | Django Test |
| AC-03 | WHEN a role without inventory write permission calls POST/PATCH/DELETE, THEN the server returns `403 Forbidden`. | Django Test |
| AC-04 | WHEN an operator uses Receive Stock, Count, or Waste screens on desktop (`1440×900`), tablet (`1024×768`), or mobile (`390×844`) in Light & Dark modes (`es`), THEN forms validate inline, persist to DB, show ≥44px targets, and pass with zero console/network errors. | Vitest + Playwright MCP |

## 5. Open Questions / Stop Triggers
- Slice 1 was built while Slice 0.5 (AWS delivery) waits for its inputs (account, domain, DNS, secrets).
- Confirm whether negative stock balances are allowed (with warning badge) or hard-blocked on waste/count adjustments.