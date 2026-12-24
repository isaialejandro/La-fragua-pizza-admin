# Spec: Inventory gap fixes

- **Status:** Approved by the owner 2026-12-24, with option A in §3
- **Slice / Roadmap Ref:** Slice 1 follow-up
- **Branch:** `feature/slice-1-inventory` (1C should be committed first)
- **Related ADRs:** 0007, 0008, 0011, 0012, 0014
- **Companion:** [base-list.md](base-list.md) covers large lists and saved filters

Facts below come from reading the code. The waste and receipt defects in §3 have not been reproduced in the running app.

---

## 1. Server messages in the user's language

### Today
- Django's native i18n is already on: `USE_I18N`, `LocaleMiddleware`, `LANGUAGES = es, en`, and server messages are mostly wrapped in `_()`.
- There is no `backend/locale/` folder, so no translation exists.
- `LocaleMiddleware` reads the browser's `Accept-Language`, not the language chosen in the app.
- The backend `Dockerfile` does not install the GNU `gettext` tools needed to build translations.
- Unit conversion errors (`core/units.py`) are not wrapped in `_()`.
- The frontend's "cannot reach the server" message is hardcoded in Spanish (`api/client.ts`).

### Proposal: Django's own gettext. No new Python or JS dependency, no alternative needed.
1. The frontend sends `Accept-Language: es|en` on every request (one client middleware). This also covers the login screen.
2. Add the `gettext` system package to the backend `Dockerfile` base stage.
3. Create `backend/locale/es/LC_MESSAGES/django.po` and translate it. English is the source text, so it needs no file.
4. Wrap the remaining user-facing strings; use `gettext_lazy` for anything evaluated at import time.
5. Translate interpolated values too (for example the unit `each` inside the over-stock message).
6. `make messages` extracts and compiles. Commit `.po`, build `.mo` in the image and in `make up` (the dev volume hides the image's copy).
7. CI fails on untranslated or fuzzy entries (`msgattrib`).
8. Move the offline message into `i18n/messages.ts`.

DRF and Django ship their own Spanish texts for "required", "invalid" and similar.

**Accepted limit:** text stored in the database (notes, names) stays as typed. That is content, not interface (ADR-0003).

| ID | Acceptance |
|---|---|
| L-01 | With the app in Spanish, a refused void, a duplicate folio and a unit error are all Spanish. |
| L-02 | With the app in English and the browser in Spanish, they are English. |
| L-03 | A new `_()` string without a translation fails CI. |

---

## 2. "+" button on related-record fields (standard)

The button is drawn only for users who hold the create permission. The server still enforces it.

| Form | Field | Creates | Permission | State |
|---|---|---|---|---|
| Ingredient | Category | Category | `catalog.manage_categories` | Done |
| Ingredient | Brand | Brand | `catalog.manage_brands` | Done |
| Purchase line | Ingredient | Ingredient | `catalog.manage_products` | To do |
| Purchase line | "Arrived as" | Package of that ingredient | `catalog.manage_products` | To do |
| Lots dialog | "Arrived as" | Package | `catalog.manage_products` | To do |
| Waste | Ingredient | Ingredient | `catalog.manage_products` | To do, see note |
| Waste | Lot | (not master data) | n/a | Excluded |

- **Waste note:** a just-created ingredient has no stock, so it cannot be wasted until a purchase exists. Built as asked; the form will say so.
- **Lot exclusion:** a lot is stock. It is created by receiving a purchase, not as a blank record.
- Unit and reason lists are fixed values, not records.
- The "Arrived as" field must appear with its "+" even when the ingredient has no packages yet.
- Build one shared field component from the existing Ingredient form code, so later forms get it for free.
- Purchase → new ingredient → new category stacks three dialogs. Verify focus, Escape and mobile.
- Record the standard in `AGENTS.md` (replacing "waits for the owner's confirmation") and ADR-0012.

| ID | Acceptance |
|---|---|
| P-01 | A user with the permission creates from the field; the draft is kept and the new record is selected. |
| P-02 | A user without it sees no button, and the endpoint answers 403. |

---

## 3. Waste list and reversals (needs your decision)

### What happens today
Stock is a ledger of movements. A waste entry is a document that writes one or more of them. "Reverse" lives in the stock history and acts on **one movement**, without telling the document.

| Case | Result |
|---|---|
| Reverse a waste movement | Stock is right. The waste list still shows the entry as real. |
| Waste that spanned two lots (first-expiry order) | Each movement is reversed separately, so the entry can be **half reversed**. |
| Reverse one movement of a purchase | Stock is corrected, but the purchase is not marked void and the remembered last price is not undone. |
| Reverse a count adjustment | The count still reads "approved" with the old difference. |

So this is more than a missing label: **documents and stock can disagree**. It will matter once reports total waste (reports are still preview data).

### Options
- **A (recommended): correct the document, not the movement.**
  - "Void" action on each waste entry, with a required reason, reversing all its movements in one transaction (same pattern as voiding a purchase).
  - The list shows a "Voided" badge with who, when and why. Voided rows stay visible and can be filtered out.
  - The server refuses per-movement reversal for waste, purchase and count movements and says where to correct them. Direct reversal remains only for movements with no document (hand-entered lots).
  - Counts are corrected with a new count.
  - Cost: `voided_at`, `voided_by`, `void_reason` on `WasteLog`, one migration (which also marks entries already fully reversed), one endpoint, permission `inventory.adjust_stock`.
- **B: label only.** Show "Reversed" or "Partly reversed" in the waste list. Cheaper; the half-reversed and purchase cases remain.
- **C: leave as is.** Not recommended.

| ID | Acceptance (option A) |
|---|---|
| W-01 | Voiding a two-lot waste entry restores both lots, atomically and only once. |
| W-02 | Reversing a document's movement answers 409 with a translated explanation. |
| W-03 | Voided waste is marked in the list and excluded from totals. |

---

## 4. Other gaps

| Gap | Fix |
|---|---|
| A count only includes the first 200 ingredients | The server builds the lines for all tracked ingredients. **Silent data gap, fix first.** |
| A count misses ingredients created after it started | A draft count gets "Add missing ingredients". |
| Waste cannot be backdated | Date field on the waste form. The server already accepts `occurred_at` and refuses the future. |
| Selects load only the first 50 (categories, brands) or 200 (ingredients) | Search-as-you-type picker, see [base-list.md](base-list.md). |
| Stock and count lists capped | [base-list.md](base-list.md). |

---

## 5. Order and verification

1. Count line cap (§4): smallest change, real data risk.
2. Waste and reversals (§3).
3. Language (§1), after §3 so new messages are translated once.
4. "+" buttons (§2), waste backdating, missing count ingredients.

Each step: tests first, `make api-client` when the contract changes, `make check-all`, then a walkthrough at desktop, tablet and mobile, light and dark, in `es` and `en`.

**Out of scope:** reports, dashboard and other preview screens.
