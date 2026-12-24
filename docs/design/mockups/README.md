# Mockups

Static, self-contained screens for La Fragua Pizza Mx. Open `index.html` to
start. Every page works offline and in both themes.

## Rebuild

```bash
python3 build.py
```

`build.py` reads the icons from `frontend/src/components/icons/Icon.tsx`, so the
mockups and the app draw from one source. It inlines the stylesheet and the
shared script into every page, so each file opens on its own.

## Layout

- `src/design.css`: tokens and components, mirroring `frontend/src/styles/tokens.css`.
- `src/app.js`: theme, navigation drawer, dialogs, filters, switches.
- `src/pages/*.html`: one body fragment per screen; `caja.js` holds the register's behaviour.
- `pages.py`: which screen gets which title, nav item and breadcrumb.

## Screens

| File | Covers |
|---|---|
| `caja.html` | Register: order type, table, customer, notes, product options, discount, tip, payment |
| `comandas.html` | Orders list with search, status filter, detail dialog |
| `cocina.html` | Kitchen rail with late tickets and kitchen settings |
| `mesas.html` | Floor plan, table panel, reservations table and form |
| `promociones.html` | Discounts, combos and gifts with validity, and the promotion form |
| `inventario.html` | Stock table with alerts, movement and ingredient forms |
| `facturas.html` | Invoices and supplier bills, with the invoice form |
| `finanzas.html` | Till close, expenses, payment mix |
| `resumen.html` | Day figures, hourly sales, open tickets, alerts |
| `clientes.html` | Client list with search, client form |
| `reportes.html` | Period, daily sales, payment mix, product table |

## Responsive behaviour

- Under 1024px the navigation becomes a drawer.
- Under 768px tables become labelled cards.
- Under 900px the register's ticket moves below the products, with a sticky
  total bar at the bottom.
- Charts always have a table beside them (behind "Ver como tabla" on phones).

## Notes

- All figures are example data. Every screen carries the preview marker.
- Nothing is saved; forms validate and show messages but submit nowhere.
