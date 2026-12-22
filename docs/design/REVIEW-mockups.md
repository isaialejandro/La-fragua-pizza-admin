# Mockup review, against the brief

Status: **awaiting your approval.** Three static mockups exist in `mockups/`, now with the forms and details listed in [COMPLETENESS.md](COMPLETENESS.md).

| File | What it shows | Checked |
|---|---|---|
| `register.html` | Order type (mesa / para llevar / a domicilio), table and customer fields, delivery address, kitchen note, product options dialog (size, extras, quantity, line note), discount with 30% cap, tip presets, totals, payment (cash, card, transfer) with change and shortfall, print option | Rendered; options dialog and totals validated in the browser pane. Defaults corrected: size Chica matches the "desde" price |
| `dashboard.html` | Four day figures with deltas, hourly sales bars, open tickets with status | Rendered; light theme |
| `kitchen.html` | Three-stage queue, late ticket outlined and worded, elapsed time, progress bars | Rendered |

## Against the brief

- **Ten taps for a typical order:** yes for the register. Two taps per item, then one to charge, cash tender optional.
- **No mental arithmetic on screen:** totals, tax and change are computed and shown; the tax line is labelled with its rate.
- **Late tickets without colour alone:** the kitchen card carries a text tag ("Retrasada") and a sentence stating the threshold, not only the red outline.
- **44px targets:** quantity buttons, tabs, the theme toggle and dialog buttons are at least 44px.
- **Tone and palette:** our terracotta tokens; no third-party styling.

## Known gaps before approval

1. The register has no dark-theme screenshot yet.
2. Product tiles are text only. A product image or icon set needs a decision.
3. The dashboard bar chart needs its accessible data table in the app.
4. Deferred on purpose: split bill, cash-drawer status, stock alerts, date range (see COMPLETENESS.md).
5. Orders, tables, customers and reports are not mocked yet (per the plan, after approval).

## Questions for you

- Does the register layout (grid left, ticket right) match how your staff work?
- Is the serif display face right, or should the headings use a sans face?
- Shall I go on to the kitchen check and the dark-theme pass, then implement?
