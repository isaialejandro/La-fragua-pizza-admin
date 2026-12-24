# 0012. One name per record, and records in use are protected

Status: accepted, 2026-12-22. Narrows ADR-0003 for names typed by people.

## Context

Forms asked for a Spanish and an English name. Operators had to fill both, and a
list could show the English one while sorting by the Spanish one. Deleting an
ingredient silently deleted its purchase packages, and nothing stopped its base
unit from being changed after packages had been counted in it.

## Decision

1. **A form has one name field.** The API's `name` is the Spanish column,
   whatever language the request is in. The `name_en` columns stay in the
   database so existing data is not destroyed; nothing reads or writes them.
2. **Every relation is `PROTECT`.** A row that another row uses cannot be
   deleted; it can be deactivated. `test_integrity.py` fails on any other
   `on_delete` that is not listed there with its reason.
3. **A unit that quantities are counted in is locked.** An ingredient's base
   unit cannot change once it has purchase packages or stock movements.
4. **A deactivated record takes no new references.** Rows that already point at
   it stay editable.
5. **Amounts are non-negative in the database**, not only in serializers.

6. **Related records can be created from the form** (added 2026-12-24). Every
   select that points at master data has a "+" button, drawn only with that
   resource's manage permission, which the server enforces.

## Consequences

- A new module that points at an ingredient (recipes, batches, menu products,
  stock movements) gets rules 2 to 4 from its first migration, and adds its own
  relation to `has_quantities_in_base_unit` if it counts in the base unit.
- Removing something is a deactivation in day-to-day use. Deletion is for
  mistakes nothing has used yet.
- The interface's own wording stays bilingual (es/en); only record names are single.

## Alternatives rejected

- **Dropping the `name_en` columns.** Destroys data for no gain today.
- **Soft delete everywhere.** `PROTECT` plus `active` already covers it.
