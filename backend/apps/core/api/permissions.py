"""Permission checking against Django codenames.

DRF's ``DjangoModelPermissions`` maps only onto the four default codenames, but
this project's matrix is a set of *action* permissions -- ``adjust_stock``,
``approve_count``, ``publish_version`` -- so a view declares which codename each
of its actions requires:

    class IngredientViewSet(RequiresPermissionMixin, ModelViewSet):
        permission_map = {
            "list":    "catalog.view_catalog",
            "create":  "catalog.manage_products",
            "destroy": "catalog.manage_products",
        }

Deny by default: an action absent from the map is refused rather than allowed.
Forgetting to declare a permission must never be the thing that opens an
endpoint up.
"""

from __future__ import annotations

from typing import Any

from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView

__all__ = ["RequiresPermission", "RequiresPermissionMixin"]


class RequiresPermission(BasePermission):
    """Check the codename a view's ``permission_map`` requires for this action."""

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        if not (user and user.is_authenticated):
            return False

        required = self._required(view)
        if required is None:
            # Undeclared action: refuse. See the module docstring.
            return False
        if required == "":
            # Explicitly public to any authenticated user.
            return True

        return user.has_perm(required)

    @staticmethod
    def _required(view: APIView) -> str | None:
        permission_map: dict[str, str] = getattr(view, "permission_map", {})
        action: str | None = getattr(view, "action", None)

        if action is None:
            # Plain APIView: fall back to the HTTP method, lowercased.
            request = getattr(view, "request", None)
            action = request.method.lower() if request and request.method else None

        if action is None:
            return None
        return permission_map.get(action)


class RequiresPermissionMixin:
    """Attach :class:`RequiresPermission` and declare an empty map."""

    # DRF declares this as a union including its operand holders, which we do
    # not want to restate; Any keeps a viewset able to inherit both bases.
    permission_classes: Any = [RequiresPermission]
    permission_map: dict[str, str] = {}

    def get_permission_map(self) -> dict[str, str]:
        return dict(self.permission_map)
