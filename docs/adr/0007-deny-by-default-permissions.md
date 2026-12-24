# ADR-0007: Permissions are the atom; roles are editable bundles

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0

## Context

The business is an owner plus a few workers. The domain research recommended
deferring anything beyond an owner/worker split until real need appeared.

Granular permissions were nevertheless requested explicitly. This ADR records
that this is a **deliberate departure** from the research recommendation, and
what it costs: one extra model plus an admin matrix screen. The seam for future
per-user customisation is the entire point.

## Decision

**A permission is the atom. A role is a Django `Group` whose permission
membership an owner may edit.** Roles are not an enum in code.

Rules:

- **DRF checks codenames, never role names.**
  `user.has_perm("inventory.adjust_stock")` survives somebody renaming
  "Gerente de Inventario"; `role == "manager"` does not.
- **A new user gets zero permissions.** Not read-only. Zero.
- **Deny by default at the view layer.** A viewset declares a
  `permission_map` of action → codename, and an action absent from that map is
  *refused*. Forgetting to declare a permission must never be the thing that
  opens an endpoint up.
- **Cost visibility is independent of CRUD.** `view_cost` and
  `view_recipe_cost` are separate permissions, so a buyer can log a Costco run
  without seeing margins.
- **Submit is not approve**, for anything that moves stock or money:
  `submit_receipt_scan` / `confirm_receipt_scan`, `perform_count` /
  `approve_count`.
- **Soft-revoke only.** `is_active = False`, never a deleted user — the audit
  trail for everything that user did depends on the row surviving.

The matrix is declared as **data** in `apps/accounts/permissions.py`, covering
all nine modules including those whose slices have not shipped. The
`seed_roles` command attaches whatever exists and **reports the rest** rather
than skipping silently, because a role quietly missing a permission is a
support call three months later.

System-wide actions that own no table (`manage_settings`,
`manage_integrations`, `trigger_infra_switch`) hang off a `managed = False`
model with `default_permissions = ()`, which creates the permission rows and
content type without creating a table.

Six clonable presets: Administrador, Gerente de Inventario, Gerente de Ventas,
**Comprador**, Pizzero, Cajero.

Object-level permissions (django-guardian) are deferred until there is more
than one branch.

## Consequences

**Good.** Changing what a role can do is an admin screen, not a deploy. The
`Comprador` role is expressible exactly — it can log a purchase, cannot adjust
stock, cannot approve its own receipt, cannot see margins — and that is tested.

**Bad.** More moving parts than an owner/worker boolean, and an owner can lock
themselves out of a screen by editing a role. Mitigated by `Administrador`
holding the full matrix and remaining a Group, so the grant stays auditable
rather than being a hardcoded bypass.

**Also.** `seed_roles` is additive by default so a hand-tuned role is not
clobbered on re-run; `--prune` is the explicit opt-in to reconcile back to the
preset.

## Alternatives rejected

- **Owner/worker boolean**, as the domain research advised. Cheaper, and
  cannot express `Comprador`.
- **A role enum in code.** Every permission change becomes a deploy.
- **`DjangoModelPermissions`.** Maps only onto add/change/delete/view, which
  cannot express `approve_count` or `trigger_infra_switch`.
- **django-guardian now.** Object-level permissions with one location have
  nothing to scope to.

## Implemented by

- `apps/accounts/permissions.py` — the matrix and the presets
- `apps/accounts/management/commands/seed_roles.py`
- `apps/core/api/permissions.py` — `RequiresPermission`, deny-by-default
- `apps/core/models.py` — `SystemPermission`
- `apps/accounts/tests/test_seed_roles.py`
