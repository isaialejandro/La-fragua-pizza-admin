# Spec: Product costing engine, calculation base tables and order pricing

- **Status:** Built on this branch, 2026-12-24
- **Slice / Roadmap Ref:** pulls forward parts of Slice 2 (recipes, cost) and Slice 4a (orders)
- **Branch:** `feature/product-costing`
- **Related ADRs:** 0001, 0007, 0008, 0011, 0012, 0014, [0016](../adr/0016-published-prices-and-order-snapshots.md)

---

## 1. Problem & goal

Menu prices are fixed by hand and nobody can see what a product costs to make.
An admin registers a sale product with its costs, the system computes its cost
and price under Mexican rules or the owner's own values, and the cashier sells it
seeing only the price and the IVA. A registered order keeps the figures it was
sold with.

## 2. Scope

**In scope:** parameters (default and custom), sale products, cost profile,
price publication, order registration with snapshots, role visibility.

**Out of scope:** CFDI invoicing, payments and cash shifts, stock depletion on
sale, promotions, payroll, IEPS, combos, offline.

**Must not:** use `Number()` on money strings; send any cost field to a user
without the permission; recompute a registered order; change a selling price
without an explicit publish.

## 3. Mexico rules used as defaults

Checked on 2026-12-24 against secondary sources. **Verify against the DOF before
production.**

| Parameter | Default value | From | Source and confidence |
|---|---|---|---|
| IVA, prepared food (eat-in, takeaway, delivery) | 16% | in force | LIVA art. 2-A I, last paragraph. Secondary sources agree |
| IVA, border stimulus | 8% | until 2026-12-31 | **2027 status not confirmed** |
| Menu price shown to the public | IVA included | in force | LFPC art. 7 Bis (total amount to pay) |
| Tip | voluntary, no IVA | in force | Secondary sources |
| Minimum wage, general | $315.04 a day | 2026-01-01 | CONASAMI |
| Minimum wage, general | $348.12 a day | 2027-01-01 | CONASAMI, DOF 2026-12-21 |
| Professional minimum, *cocinero mayor* | $406.70 a day | 2027-01-01 | DOF 2026-12-21. 2026 figure still to load |
| Maximum working week | 46 h | 2027-01-01 | Reform: 48 → 40 h, 2027 to 2030 |
| Integration factor, legal minimum benefits | 1.0493 | 2027 | aguinaldo 15 d, vacation 12 d, premium 25% |
| Employer contributions (IMSS, INFONAVIT, state payroll tax) | **no default** | — | Depends on risk class and state. Accountant supplies it |

Every value has `effective_from`. The value in force on the sale date applies.
The seeded wage, week and integration factor are the 2027 figures, in force from
2026-01-01. A shop in the border zone sets custom values; there is no `zone`.

## 4. Required information and costing model

### 4.1 Fields

| Group | Field | Unit / precision | Level |
|---|---|---|---|
| Product | name, category, available | — | product |
| Batch | yield (sellable units) | integer ≥ 1 | profile |
| Base cost | line: an amount in pesos, or an ingredient and its quantity | MXN, 4 dp | profile line |
| Labor | minutes of cook/chef per batch | integer ≥ 0 | profile |
| Labor | daily wage, weekly hours, integration factor, employer burden % | parameters | global |
| Electricity | kWh per batch | 3 dp | profile |
| Electricity | price per kWh | MXN, 4 dp | parameter (owner) |
| Water | litres per batch | 3 dp | profile |
| Water | price per m³ | MXN, 4 dp | parameter (owner) |
| Other expense | type (extensible), amount, basis: per batch or per unit | MXN, 4 dp | profile line |
| Price | markup % on cost | 2 dp | parameter, per product override |
| Price | rounding step (round **up**) | MXN | parameter |
| Tax | IVA % | 2 dp | parameter |

### 4.2 Formulas (per sellable unit)

```
hourly      = daily_wage × 7 / weekly_hours × integration_factor × (1 + burden%)
labor       = minutes / 60 × hourly / yield
electricity = kWh × price_kWh / yield
water       = litres / 1000 × price_m3 / yield
other       = amount / yield (per batch)  |  amount (per unit)
cost        = base + labor + electricity + water + Σ other
target      = cost × (1 + markup%) × (1 + IVA%)
price       = target rounded UP to the step          (IVA included)
net         = price / (1 + IVA%)    rounded to cents
IVA         = price − net
margin      = net − cost            (includes what rounding added)
```

`× 7` because the daily minimum wage is paid for seven days, rest day included.

**Rounding:** components keep 4 decimals; money is rounded to cents once, on the
price and on the IVA split. On an order, IVA is split once from the ticket total,
never summed line by line.

### 4.3 Summary shown to an admin

Base cost · additional amounts (labor, electricity, water, each other type) ·
total cost · margin · price before IVA · IVA · selling price.

## 5. Data architecture

One app, `sales`:

| Table | Holds | Rules |
|---|---|---|
| `ParameterValue` | key, source `default\|custom`, value, effective_from, note, actor | append-only; custom in force, else default in force |
| `ExpenseType` | name, active | PROTECT (ADR-0012) |
| `SaleProduct` | name, category, available, active, yield, minutes, kWh, litres, markup override | deactivate, never delete |
| `CostLine` | product, kind `base\|expense`, basis `unit\|batch`; pesos, or ingredient and quantity | an ingredient line follows the ingredient's current cost |
| `PricePublication` | product, price, breakdown, actor | append-only; the latest is the menu price |
| `MenuOption` | category, kind `size\|extra`, name, price, cost | what it adds to price and to cost |
| `Device` | a browser that sells: its id, number and folio count | numbered on its first sale |
| `Order`, `OrderLine` | the ticket as sold, with ids minted by the client | no cost columns, no update or delete |
| `OrderVoid` | who voided an order, when and why | one per order, append-only |
| `OrderLineCost` | breakdown and parameters (jsonb) | separate table, so order queries never load cost |

A rate change writes a new `ParameterValue`. It changes the *computed* price an
admin sees, not the published price, and never an existing order.

## 6. Modules and workflows

1. **Parameters** (`/costing`; not under `/admin`, which the proxy gives to Django): the value in force and its source; default or
   custom value, start date, history. Blank custom means "use the default".
2. **Sale products**: create, edit cost profile, see the live breakdown, compare
   computed price with published price, **Publish**.
3. **Expense types**: extensible list, "+" from the profile form (ADR-0012).
4. **Order registration** (`/pos`): menu comes from published products; prices
   include IVA; the ticket shows subtotal, discount, IVA included, tip, total.
5. **Registered orders** (`/orders`): admins open the frozen cost breakdown and
   void a ticket that was a mistake. It stays listed as **Anulada**.

Orders and sale products use the shared list base (ADR-0015).

The server recomputes every order total; the client's figures are never trusted.

## 7. Permissions and visibility contract

| Permission | Allows | Administrador | Gerente de Ventas | Cajero |
|---|---|---|---|---|
| `sales.view_menu` | menu: price, IVA | ✓ | ✓ | ✓ |
| `sales.create_order` | register and see orders | ✓ | ✓ | ✓ |
| `sales.apply_discount` | discount a ticket | ✓ | ✓ | — |
| `sales.void_ticket` | void a registered ticket, with a reason | ✓ | ✓ | — |
| `sales.view_costing` | breakdowns, parameters, order costs | ✓ | ✓ | — |
| `sales.manage_costing` | products, options, expense types, parameters (IVA too) | ✓ | ✓ | — |
| `sales.manage_prices` | publish the menu price | ✓ | ✓ | — |

| Endpoint (`/api/v1/`) | Permission |
|---|---|
| `GET menu/` | view_menu |
| `GET, POST orders/`, `GET orders/{id}/` | create_order |
| `GET orders/{id}/costs/` | view_costing |
| `POST orders/{id}/void/` | void_ticket |
| `costing/products/`, `costing/options/`, `costing/expense-types/`, `costing/parameters/` | view_costing; to write, manage_costing as well |
| `POST costing/products/preview/` | view_costing; stores nothing |
| `POST costing/products/{id}/publish/` | view_costing and manage_prices |

Cost data lives on **separate endpoints and serializers**, not on conditional
fields, so a serializer mistake cannot leak it. Tests assert the exact key set of
`menu/` and `orders/` and a 403 for Cajero on every `costing/` and `costs/` URL.

## 8. Manual test series

First give the five values with no default: employer contributions, price per
kWh, price of water, markup and rounding step.

| # | Do | Expect |
|---|---|---|
| MT-01 | Open Costeo y precios with a value missing | "Falta" on it, and no computed price |
| MT-02 | New product: change yield, minutes, kWh, water | Breakdown updates as you type |
| MT-03 | Set a custom IVA; then save it blank | Computed price changes, then returns. Published price does not move |
| MT-04 | Publish the computed price, open Punto de venta | The product is on the menu at that price |
| MT-05 | Charge a ticket with a size and an extra | Subtotal, IVA included, total; a folio; no cost anywhere |
| MT-06 | Sign in as Cajero, open Comandas and the ticket | Price and IVA only; Costeo is not in the menu |
| MT-07 | Same ticket as Administrador | Frozen breakdown per line |
| MT-08 | Change a parameter, reopen the old ticket | Same figures |
| MT-09 | Publish a new price while a ticket is open, then charge it | Refused, repriced; the second charge goes through |
| MT-10 | Enter yield 0 or a negative amount | Inline error, not saved |
| MT-11 | Charge from a second browser | Its folio starts with the next number (`T2-00001`) |
| MT-12 | Open a ticket as Administrador, **Anular**, give a reason | Listed as Anulada with who and why; same figures. Cajero sees no **Anular** |
| MT-13 | Search a folio, filter by day and by **Anulada**, reload | Same list; the address holds it |
| MT-14 | Phone width, dark mode, English | No overflow, labels translated |

## 9. Decisions and open points

Decided by the owner on 2026-12-24: profit is a markup % on cost; the wage is the
2027 cook minimum; IVA defaults to 16% and an admin can adjust it; menu prices
include IVA and change only when published.

Still open:

1. The five values with no default. Employer contributions come from the accountant.
2. Is the shop in the border zone, and is the 8% stimulus renewed for 2027?
3. Fiscal regime: are ingredient costs entered net of IVA? Assumed net.
4. What each size and extra costs. They are seeded at 0, which overstates margin.
5. Whether Gerente de Ventas should change IVA and publish prices, or only
   Administrador.

Decided on 2026-12-24 while building: each device takes the next free number on its
first sale, with no setup. A ticket may be voided on any day (not confirmed by the
owner).

Deferred by the owner on 2026-12-24 to a later related slice: stock depletion on sale.

Not built: recipes with waste allowance (Slice 2), cash shifts, CFDI.
