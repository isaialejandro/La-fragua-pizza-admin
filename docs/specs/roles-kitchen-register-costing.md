# Plan: roles and kitchen, register rules, costing control

- **Status:** Draft for the owner to tune, 2026-12-25. Nothing here is built.
- **Branch:** one `feature/` branch per phase, merged into `develop`. No PR yet.
- **Method:** each phase gets its mini-spec and your approval before code.

## 1. What already exists (reuse, do not rebuild)

| Need | Today | Missing |
|---|---|---|
| Roles | Six Django groups, permissions enforced by the server | Screens to manage users and roles |
| Price per gram | A posted purchase sets the ingredient's unit cost | Warning on unreasonable amounts |
| Recipe cost | A sale product has ingredient lines (quantity × unit cost), labour, electricity, water | Gas; a recipe per size |
| Sizes and extras | Managed in Costeo y precios with a typed price and cost | Cost worked out from ingredients |
| Order history | Price and cost are frozen on each order (ADR-0016) | — |
| Discount | Free field, only with `sales.apply_discount`, 30% maximum | Unlock by code |
| Tip | Fixed percentage buttons | The extra option |
| Kitchen, Tables | Demo screens, no server, open to every user | Everything |

## 2. Phases

| # | Phase | Why this order | My estimate |
|---|---|---|---|
| 1 | Kitchen-only access and the real Kitchen module | Closes what staff can see today | 90 min |
| 2 | Users and roles module | Needed to manage access without Django admin | 90 min |
| 3 | Register: discount code, extra tip, amount warnings | Small and independent | 60 min |
| 4 | Sizes, extras, gas and recipes per size | Changes the money calculation | 2 h |
| 5 | Safe costing changes and costing KPIs | Sits on top of phase 4 | 90 min |

Estimates are my working time and exclude your review.

### Phase 1: Kitchen

- Each order gets a kitchen state, `queued → firing → ready → delivered`, with
  who and when for every change. The order itself stays unchanged.
- New permissions `sales.view_kitchen` and `sales.advance_kitchen`.
- `GET kitchen/tickets/`: folio, service type, table, lines, size, extras, notes,
  age. **Its serializer has no money field**; a test asserts the exact keys.
- **Pizzero is reduced to those two permissions.** It loses catalogue, stock,
  waste, counts, recipes and production.
- Resumen, Mesas, Clientes and Reportes get a permission, so a kitchen account
  sees one menu entry and lands on Cocina.
- The screen refreshes every few seconds (no new infrastructure, ADR-0004).

Done when: a `test_pizzero` sees only Cocina, is refused everywhere else, and a
ticket charged at the register appears there and can be completed.

### Phase 2: Users and roles

- New section **Administración**, gated by `accounts.manage_users` and
  `accounts.manage_roles`.
- Users: create, assign and remove roles, deactivate (never delete), reset
  password.
- Roles: create, clone, rename, tick permissions grouped by module, in plain words.
- Guards: nobody grants a permission they do not hold, edits their own roles, or
  removes the last administrator. Every change is logged.
- `seed_roles` must change: today it restores a preset permission you removed, so
  it would undo edits made on this screen. It will only fill in new roles and
  brand-new permissions.

### Phase 3: Register

**Discount.** Default 0 and locked. **Aplicar descuento** asks for an
authorization code; the field opens only after the **server** accepts it, and the
server checks it again when charging. The code is stored hashed, five wrong tries
lock it for a few minutes, and the order records who authorised.

**Tip.** The fixed buttons stay; one more opens a field for another value.

**Unreasonable amounts.** Purchases, ingredient costs, package prices, sizes,
extras and costing values. Before saving, a confirmation shows the figure and the
comparison: "Harina: $100,000.00 per kg. The last price was $28.00." It triggers
when the amount is more than 5 times higher or lower than the last price, or above
a ceiling an admin sets when there is no last price. The server enforces it and
refuses the save unless the request confirms it.

### Phase 4: Sizes, extras, gas, recipes

- A size or extra lists ingredients and quantities; its cost follows purchases.
- A product has one recipe per size (for example Neapolitan 30 cm).
- Gas: price per unit in the parameters, consumption per batch on the recipe.
- Example to test: buy 5 kg of mozzarella, use 120 g in a 30 cm pizza, and check
  the cost by hand against the screen, with labour, gas, electricity and water.
- The menu price still moves only when someone publishes it.

### Phase 5: Safe changes and KPIs

- Edits to parameters, recipes, sizes and extras are saved as a **draft** and
  applied together by **Publicar cambios**.
- Publishing is refused while service is open, any order is unfinished in the
  kitchen, or a table is open. The screen lists what is blocking.
- Orders already sold are unaffected either way: their figures are frozen.
- KPIs, only these: margin per product (one bar chart), products under the target
  margin, computed price differing from published, ingredient cost rises in the
  last 30 days.

## 3. Questions to settle

| # | Question | My recommendation |
|---|---|---|
| 1 | If Pizzero only sees Cocina, who records waste and stock counts? | Gerente de Inventario |
| 2 | Discount code: one shared code, or a personal PIN per manager? | Personal PIN, so each discount has a name |
| 3 | May a Cajero discount with a manager's code? | Yes, that is what the code is for |
| 4 | Your tip sentence stopped at "will have a extra". An extra free option? Percent or pesos? | A free option in pesos |
| 5 | What is "service open"? No shifts or clock-in exist yet. | A manual Abrir / Cerrar servicio button; labour hours come later |
| 6 | Are open table tabs (add items, pay at the end) in this scope? | No, a later phase of their own. Today an order is charged when taken |
| 7 | Who may change costing: Administrador only, or also Gerente de Ventas? | Both view; only Administrador publishes changes |
| 8 | "100,000.00 instead 100.000": is the intended price $100 per kg? | Assumed yes; the warning covers both readings |
| 9 | May a ticket be voided on any day? (built that way, never confirmed) | Yes |

## 4. Data to correct (yours to decide)

- Salsa de tomate is stored at $85,000 per kg; probably $85.
- Sizes and the original extras cost $0, which overstates margins.
- Employer contributions, kWh, water, markup and rounding are made-up test values.
