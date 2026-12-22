# POS design plan: original mockups, then implementation

**Status:** draft for approval. Nothing is built into the app until the mockups
are approved.

## Scope

Design an original point-of-sale interface for La Fragua Pizza Mx, as static
mockups first, then implement the approved screens in the app and the
reusable template.

## Responsive requirement

The interface must work on phones, tablets and desktop, for taking orders,
managing data and viewing charts. Every screen is verified at:

| Device | Width | Layout |
|---|---|---|
| Phone | 375px | single column; navigation is a drawer; ticket is a bottom sheet |
| Tablet | 768px | two columns where the content allows; touch targets 44px |
| Desktop | 1280px | full shell: sidebar, product grid beside the ticket |

Tables collapse to stacked cards below 768px; charts keep their accessible
data table at every width.

## Ground rules

- **Original design only.** No layout, component arrangement, imagery, copy or
  styling taken from any third-party template. Patterns used here (product grid,
  persistent ticket, payment dialog, kitchen queue, floor map) are standard POS
  conventions, designed from first principles.
- **Our own visual language.** Terracotta editorial palette and type pairing as
  defined in `frontend/src/styles/tokens.css`.
- **Accessibility and contrast are checked, not assumed.** Contrast pairs are
  verified by `tokens.contrast.test.ts`; touch targets are 44px minimum.

## Phases

| # | Phase | Output | Done when |
|---|---|---|---|
| 1 | Design brief | `docs/design/BRIEF.md`: audience, shift flow, tone, what makes it ours | approved by you |
| 2 | Mockups | `docs/design/mockups/*.html`: register, dashboard, kitchen, shell | each renders at 1280 and 375 widths, both themes |
| 3 | Review | Written critique against the brief; fixes | approved by you |
| 4 | Implement | Approved screens replace the current draft in `frontend/` | `make check-all` green, axe clean |
| 5 | Template extraction | Updated `ThemeForest/PostLora` copy, renamed to our own template name | docs match the shipped code |

## Mockup inventory (phase 2)

1. **Register.** Category tabs, product grid, persistent ticket with quantity
   controls, totals, payment dialog with cash tendered and change.
2. **Dashboard.** Day summary figures, hourly sales chart, open tickets, stock
   alerts.
3. **Kitchen.** Queue by stage, elapsed time, late tickets marked by text and
   icon, not colour alone.
4. **Shell.** Navigation, header, breadcrumbs, both themes.

Orders, tables, customers and reports follow once the first four are approved.

## Risks

- A mockup can look finished without a backend. Every screen carries a visible
  preview marker until its data is real.
- Charts and figures are example data only and must be labelled as such.
