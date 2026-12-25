"""The permission matrix, as data.

Design rules, all of them deliberate:

* **Permissions are the atom. Roles are bundles.** A role is a Django Group
  whose membership of permissions an owner may edit. The presets below are a
  starting point, not a fixed taxonomy.
* **DRF checks codenames, never role names.** ``user.has_perm("inventory.adjust_stock")``
  survives somebody renaming "Gerente de Inventario"; ``role == "manager"``
  does not.
* **Cost visibility is independent of CRUD.** ``view_cost`` and
  ``view_recipe_cost`` are separate permissions, so a buyer can log a Costco
  run without seeing margins.
* **Submit is not approve.** Anything that moves stock or money separates the
  two: ``submit_receipt_scan`` / ``confirm_receipt_scan``,
  ``perform_count`` / ``approve_count``.

The whole matrix is declared here even though several modules arrive in later
slices. :mod:`apps.accounts.management.commands.seed_roles` attaches whatever
exists and *reports* the rest, so a missing permission is visible rather than
silently skipped.
"""

from __future__ import annotations

from typing import Final

__all__ = ["MATRIX", "ROLE_PRESETS", "all_codenames"]

# module label -> action codenames (without the app prefix)
MATRIX: Final[dict[str, tuple[str, ...]]] = {
    "accounts": (
        "manage_users",
        "manage_roles",
        "view_audit_log",
    ),
    "catalog": (
        "view_catalog",
        "manage_categories",
        "manage_brands",
        "manage_products",
        "manage_units",
        "manage_translations",
    ),
    "inventory": (
        "view_stock",
        "view_cost",
        "register_purchase",
        "submit_receipt_scan",
        "confirm_receipt_scan",
        "adjust_stock",
        "register_waste",
        "perform_count",
        "approve_count",
        "manage_par_levels",
    ),
    "recipes": (
        "view_recipe",
        "view_recipe_cost",
        "manage_draft",
        "publish_version",
        "archive_version",
    ),
    "production": (
        "view_batch",
        "create_batch",
        "close_batch",
        "override_yield",
        "discard_batch",
    ),
    "sales": (
        "view_menu",
        "view_costing",
        "manage_costing",
        "manage_prices",
        "create_order",
        "confirm_sale",
        "apply_discount",
        "apply_manual_discount",
        "void_ticket",
        "reprint_ticket",
        "open_slice_pie",
        "perform_day_close",
    ),
    "customers": (
        "view_customer",
        "manage_customer",
        "view_customer_history",
        "manage_promotions",
        "activate_promotion",
    ),
    "reporting": (
        "view_operational",
        "view_financial",
        "export_data",
    ),
    "core": (
        "manage_settings",
        "manage_integrations",
        "trigger_infra_switch",
    ),
}


def all_codenames() -> tuple[str, ...]:
    """Every permission in the matrix as ``"app_label.codename"``."""
    return tuple(
        f"{module}.{codename}" for module, codenames in MATRIX.items() for codename in codenames
    )


def _perms(*entries: str) -> tuple[str, ...]:
    return entries


# Clonable starting points. An owner may edit any of these, or build their own.
ROLE_PRESETS: Final[dict[str, tuple[str, ...]]] = {
    # Everything. Still a Group, not a hardcoded bypass, so it stays auditable.
    "Administrador": all_codenames(),
    "Gerente de Inventario": _perms(
        "catalog.view_catalog",
        "catalog.manage_categories",
        "catalog.manage_brands",
        "catalog.manage_products",
        "catalog.manage_units",
        "inventory.view_stock",
        "inventory.view_cost",
        "inventory.register_purchase",
        "inventory.submit_receipt_scan",
        "inventory.confirm_receipt_scan",
        "inventory.adjust_stock",
        "inventory.register_waste",
        "inventory.perform_count",
        "inventory.approve_count",
        "inventory.manage_par_levels",
        "recipes.view_recipe",
        "recipes.view_recipe_cost",
        "reporting.view_operational",
    ),
    "Gerente de Ventas": _perms(
        "catalog.view_catalog",
        "sales.view_menu",
        "sales.view_costing",
        "sales.manage_costing",
        "sales.manage_prices",
        "sales.create_order",
        "sales.confirm_sale",
        "sales.apply_discount",
        "sales.apply_manual_discount",
        "sales.void_ticket",
        "sales.reprint_ticket",
        "sales.perform_day_close",
        "customers.view_customer",
        "customers.manage_customer",
        "customers.view_customer_history",
        "customers.manage_promotions",
        "reporting.view_operational",
        "reporting.view_financial",
    ),
    # Can log a Costco run. Cannot adjust stock, cannot approve its own
    # receipt, cannot see margins.
    "Comprador": _perms(
        "catalog.view_catalog",
        "inventory.view_stock",
        "inventory.view_cost",
        "inventory.register_purchase",
        "inventory.submit_receipt_scan",
    ),
    "Pizzero": _perms(
        "catalog.view_catalog",
        "inventory.view_stock",
        "inventory.register_waste",
        "inventory.perform_count",
        "recipes.view_recipe",
        "production.view_batch",
        "production.create_batch",
        "production.close_batch",
        "production.discard_batch",
    ),
    "Cajero": _perms(
        "sales.view_menu",
        "sales.create_order",
        "sales.confirm_sale",
        "sales.reprint_ticket",
        "sales.open_slice_pie",
        "customers.view_customer",
    ),
}
