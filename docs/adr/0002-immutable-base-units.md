# ADR-0002: Three base units, immutable, converted only at the edge

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0

## Context

A pizzeria buys flour in 25 kg sacks, oil in litres and pepperoni by the piece,
then uses grams, millilitres and pieces. Something has to reconcile those.

Unit-of-measure bugs are the highest-rated risk in the plan, and for a specific
reason: they are **silent**. A wrong conversion factor does not raise. It makes
every balance, every cost and every variance subtly wrong, forever, and the
error is only visible when somebody counts the shelf by hand.

How the surveyed systems handle volume-to-weight is instructive: Square, Toast,
Clover and Lightspeed all **refuse it entirely**. Apicbase demonstrates that
one density ratio per ingredient is sufficient in production.

The dangerous prior art is base-unit mutability. **grocy** blocks the change
unless a conversion exists, then rewrites every stored amount. **Odoo master
permits it as a pure relabel** — "1 old = 1 new… by replacing the unit name" —
which silently corrupts every historical quantity in the database.

## Decision

**Three base units, one per dimension:** `g` (mass), `ml` (volume), `each`
(count). These are the only units ever persisted.

**Conversion happens exactly once, at the boundary**, in
`apps.core.units.to_base`. Nothing downstream of it ever sees a non-base unit,
so no balance, cost or variance calculation needs to know about units at all.

**An ingredient's base unit is immutable once any movement references it.**
Enforced in `Ingredient.clean()`; the admin additionally makes the field
read-only after creation. The remedy for a wrong base unit is a new ingredient,
not a relabel.

**Cross-dimension conversion needs a density.** One nullable
`density_g_per_ml` per ingredient, following Apicbase. Absent a density, a
mass/volume crossing raises `UnitConversionError` rather than guessing.

**Count never converts to or from mass or volume**, even when a density is
present. A piece has no intrinsic weight. Catch-weight items — sold by the
piece, priced by weight — are modelled with a flag and per-lot weights, not by
pretending a conversion exists.

**All arithmetic is `Decimal`.** A float anywhere in the conversion path is a
bug. Imperial factors are the exact international definitions
(`453.59237` g/lb, `28.349523125` g/oz), not rounded approximations, so a round
trip loses nothing beyond the stored quantum.

**Quantisation happens once**, at the conversion boundary, to three decimal
places with `ROUND_HALF_UP`.

## Consequences

**Good.** One function to get right, and it is covered by property-based tests
asserting identity, exact ×1000 scaling, bounded round-trip drift, and
monotonicity. A conversion that cannot be performed fails loudly at the edge
instead of writing a wrong number.

**Bad.** Changing a base unit requires creating a new ingredient and migrating
references by hand. This is the intended cost; the alternative is Odoo's silent
corruption.

**Also.** Three decimal places on base units means the smallest representable
quantity is a milligram or a microlitre. Nothing in a kitchen needs finer.

## Alternatives rejected

- **A full unit-conversion table with configurable removal strategies** —
  Odoo-scale complexity. FEFO itself is three lines of `ORDER BY`.
- **Refusing volume/weight conversion like Square and Toast** — defensible, but
  a recipe calling for 50 ml of oil bought by the kilogram then cannot be
  costed, which is a real daily need.
- **Per-package densities** — more precise in theory. Apicbase shows one ratio
  per ingredient suffices, and the extra fidelity would need maintaining.
- **`quantulum3` for parsing typed quantities** — `en_US` only. It cannot parse
  `PZA` or `C/U`.

## Implemented by

- `apps/core/units.py`
- `apps/core/tests/test_units.py`
- `apps/catalog/models.py` — `Ingredient.clean`, `Ingredient.base_unit`
