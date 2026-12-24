# Spec: Catalogue Restyle & Client Validation Parity

- **Status:** Approved (2026-12-22)
- **Slice / Roadmap Ref:** Slice 0 UI Debt (PostLora Template Migration)
- **Branch:** `feature/catalogue-inventory`
- **Related ADRs:** ADR-0007 (Permissions), ADR-0008 (OpenAPI Client), ADR-0011 (Validation)
- **Finding:** both screens already used the template when planning began; the work was the gaps in §3 and §6.

---

## 1. Problem & Goal
`/catalog/ingredients` and `/catalog/categories` already talk to the real Django CRUD API, but they are still built with Mantine components and lack client-side validation parity. Restyle both screens to the PostLora template (`tokens.css` + `components.css`) and wire `validate.ts` rules into their forms for immediate operator feedback while keeping the server authoritative.

## 2. Scope Boundaries
- **In Scope:**
  - Restyle `/catalog/ingredients` and `/catalog/categories` list views, filters, search, and create/edit/delete forms to PostLora template components.
  - Replace Mantine modals with `FormModal` / `SmokeDialog` and `ConfirmDelete`.
  - Mirror server validation rules using `frontend/src/lib/validate.ts`.
  - Support mobile card layout (`table.tbl` with `data-label`) and `es`/`en` i18n keys.
- **Out of Scope (Non-Goals):**
  - Do NOT modify backend models, migrations, serializers, or permissions.
  - Do NOT restyle `/reports` or other modules in this spec.
  - Do NOT remove Mantine from `package.json` yet (other files still depend on it).
- **Must Not (Hard Invariants):**
  - Zero `@mantine/*` imports remaining inside `frontend/src/pages/catalog/`.
  - Zero hardcoded hex values or inline `style={{...}}` attributes.
  - No `Number()` on money/cost strings (`frontend/src/lib/money.ts` only).
  - Do not weaken or alter existing `<Can>` / server permission behavior.

## 3. Contracts & Interfaces
- **Backend / OpenAPI Impact:** None (existing endpoints and `schema.d.ts` remain unchanged).
- **Frontend Components:** `PageHeader`, `SectionCard`, `SearchInput`, `RowActions`, `FormModal`, `ConfirmDelete`, `StateMessage`, `StatusBadge`, `Icon`.
- **Validation Rules (`validate.ts`):** `maxLength` below means the input attribute.

| Field | Server rule | Client rule |
|---|---|---|
| Category/Brand `name` | required, ≤100 | `required`, `maxLength` |
| `slug` | required, ≤120, slug format, unique (server only) | `required`, `slug`, `maxLength` |
| `sort_order` | 0–32767, default 100 | `required`, `integer`, `range` |
| Ingredient `name` | required, ≤150, unique per brand (server only) | `required`, `maxLength` |
| `category`, `brand`, `base_unit`, `entry_unit`, checkboxes | choices; server checks locks and inactive records | selects and checkboxes |
| `density_g_per_ml` | optional, 0.00001–999.99999, not for pieces | `decimal(5)`, `range` |
| `current_unit_cost` | ≥0, 10 whole digits, 6 decimals | `required`, `decimal(6)`, `maxWhole(10)` |
| `par_qty_base`, `min_on_hand_base` | ≥0, 3 decimals, 11 whole digits after conversion | `required`, `decimal(3)`, `maxWhole(8 for kg/L, else 11)` |
| Package `label` | required, ≤120, unique per ingredient (server only) | `required`, `maxLength` |
| `qty` | 4 decimals, required on create | `required` on create, `decimal(4)`, `range(0.0001, 9999999999.9999)` |
| `last_price` | optional, ≥0, 10 whole digits, 4 decimals | `decimal(4)`, `maxWhole(10)` |
| `supplier_name` | optional, ≤120 | `maxLength` |

`money()` is not used: it allows 2 decimals and rejects zero, stricter than the server.
- **i18n Keys:** Add any new validation error labels or accessible row-action labels to both `es` and `en` in `frontend/src/i18n/messages.ts`.
- **Data Mode:** Real API (NO `<PreviewBadge />`).

## 4. Acceptance Scenarios
| ID | Scenario (WHEN / THEN) | Verification |
|---|---|---|
| AC-01 | WHEN an authorized user opens `/catalog/ingredients` or `/catalog/categories`, THEN real data renders using `table.tbl` (desktop) and card rows (mobile) with zero Mantine styles. | Vitest + Playwright |
| AC-02 | WHEN a user submits an empty or malformed form, THEN `validate.ts` displays localized inline errors without firing a network request; submitting valid data persists via the real API. | Vitest (MSW) + Playwright |
| AC-03 | WHEN a user clicks delete on a row, THEN `ConfirmDelete` (via `SmokeDialog`) opens, cannot be dismissed by accidental backdrop click on forms, and deletes cleanly on confirm. | Vitest + Playwright |
| AC-04 | WHEN inspected via Playwright MCP at `1440×900`, `1024×768`, and `390×844` in Light and Dark modes with `es` active, THEN all interactive targets are ≥44px, text does not overflow, and console/network errors are zero. | Playwright MCP |

## 5. Open Questions / Stop Triggers
- **Answered:** `PurchasePackage` management is neither inside the Ingredient form nor a drawer. A row button opens `PackagesModal` (a `SmokeDialog` list) with a stacked `FormModal`, saving through `/purchase-packages`. Kept as is.
- AC-01: Mantine's global CSS still loads in `main.tsx`; read "zero Mantine styles" as "no Mantine components on these screens".
- **Server gaps, not in this spec:** out-of-range package sizes are now refused with a 400 on `qty` (fixed separately). Still open: a cost per kg/L keeps only 3 decimals.

## 6. Implementation Plan (under `frontend/src/`)
1. `lib/validate.ts` (+ test): add `maxWhole`.
2. `pages/catalog/IngredientForm.tsx`, `PackagesModal.tsx` (+ `forms.test.tsx`): size limits.
3. `components/PageHeader.tsx`, `styles/components.css`: header without Mantine. Shared by nine screens (approved).
4. `pages/IngredientsPage.tsx`, `i18n/messages.ts`: the actions column is headed "Actions".
5. `make check-all` and live check.
