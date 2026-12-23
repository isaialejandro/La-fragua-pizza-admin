# Spec: Reports Restyle (PostLora Template Migration)

- **Status:** Approved and implemented (phases 1–3)
- **Slice / Roadmap Ref:** Slice 0 UI Debt (Step 2 of Mantine Removal)
- **Branch:** `refactor/reports-template`
- **Related ADRs:** ADR-0010 (React App as System of Record), ADR-0011 (Validation)

---

## 1. Problem & Goal
`/reports` is a preview screen that still renders with Mantine components. Restyle `/reports` to the PostLora template (`tokens.css` + `components.css`) using the shared SVG chart components (`BarChart`, `DonutChart`) and remove all Mantine imports and inline styles from the reports folder.

## 2. Scope Boundaries
- **In Scope:**
  - Restyle `/reports` layout, date/filter controls, summary KPI tiles, charts, and data tables to PostLora template components.
  - Use `BarChart` and `DonutChart` (with accessible data tables beside them) from `frontend/src/components/charts/`.
  - Keep the `<PreviewBadge />` visible and read all example data from `frontend/src/mock/shop.ts`.
  - Apply `validate.ts` (`date`, `dateOrder`) to any report date-range filters.
- **Out of Scope (Non-Goals):**
  - Do NOT build backend report endpoints or analytics tables (deferred to Slice 7).
  - Do NOT modify `frontend/src/pages/catalog/` or remove Mantine from `package.json` yet.
- **Must Not (Hard Invariants):**
  - Zero `@mantine/*` imports remaining inside `frontend/src/pages/reports/`.
  - Zero hardcoded hex colors or inline `style={{...}}` attributes.
  - No `Number()` on money strings (`frontend/src/lib/money.ts` only).
  - Never hide or remove `<PreviewBadge />` on preview data.

## 3. Contracts & Interfaces
- **Backend / OpenAPI Impact:** None (preview screen).
- **Frontend Components:** `PageHeader`, `PreviewBadge`, `BarChart`, `DonutChart`, `DateField`, `FormModal`, `StateMessage`. `SectionCard` and `StatTile` had no users and were deleted.
- **Behaviours (`docs/design/BEHAVIOURS.md`):** Calendar-only date picker with formatted display for date ranges; `table.tbl` with `data-label` for mobile cards.
- **i18n Keys (`frontend/src/i18n/messages.ts`):** All chart titles, table headers, filter labels, and empty states in both `es` and `en`.
- **Data Mode:** Preview (`frontend/src/mock/shop.ts` + `<PreviewBadge />`).

## 4. Acceptance Scenarios
| ID | Scenario (WHEN / THEN) | Verification |
|---|---|---|
| AC-01 | WHEN an operator opens `/reports`, THEN KPIs, SVG charts, and tables render with PostLora tokens, `<PreviewBadge />` is visible, and zero Mantine classes appear. | Vitest + Playwright |
| AC-02 | WHEN an invalid date range (`end < start`) is entered, THEN `validate.ts` (`dateOrder`) shows a localized inline error. | Vitest |
| AC-03 | WHEN inspected via Playwright MCP at `1440×900`, `1024×768`, and `390×844` in Light & Dark modes with `es` active, THEN charts/tables do not overflow, targets are ≥44px, and console/network errors are zero. | Playwright MCP |

## 5. Open Questions / Stop Triggers
- Confirm whether the Mantine cleanup sweep (removing the remaining ~30 Mantine files and ~83 inline `style={{...}}` attributes) should be a separate follow-up PR right after this one.
  - **Answer:** separate follow-up PR.

## 6. Decisions
- Only daily takings carry dates, so the period filters those and the day KPIs; best sellers and payments stay labelled as the full week, and the "vs. last week" figures hide for a custom period.
- AC-01 "zero Mantine classes" applies to the page content; the shell is still Mantine.
- The mockup's CSV export, print, comparison select and extra figures are not built.
