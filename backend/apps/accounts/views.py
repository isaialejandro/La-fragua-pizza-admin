"""Account API.

``/api/v1/me/`` is the first call the SPA makes after a session exists. Until
it answers, the client cannot tell "you may not do this" from "there is
nothing here" -- and it rendered the second, which is the defect this endpoint
closes.
"""

from __future__ import annotations

from typing import Any

from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import generics

from apps.accounts.models import User
from apps.accounts.serializers import MeSerializer
from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermissionMixin

__all__ = ["MeView"]

# No codename: any authenticated user may ask who they are. Written as an
# explicit "" rather than omitted, because an omitted action is denied and
# this one is deliberately open (see apps.core.api.permissions).
_ANY_AUTHENTICATED = ""


@extend_schema_view(
    get=extend_schema(summary="The signed-in user, their roles and permissions"),
    patch=extend_schema(summary="Update your own profile"),
)
class MeView(EnvelopeMixin, RequiresPermissionMixin, generics.RetrieveUpdateAPIView[User]):
    """Read and edit yourself. There is no PUT: a partial update is the only
    sensible shape for a profile, and a full replace invites a client to send
    stale values for fields it does not manage."""

    serializer_class = MeSerializer
    http_method_names = ["get", "patch", "head", "options"]

    permission_map = {
        "get": _ANY_AUTHENTICATED,
        "patch": _ANY_AUTHENTICATED,
        "head": _ANY_AUTHENTICATED,
        "options": _ANY_AUTHENTICATED,
    }

    def get_object(self) -> Any:
        # Never a pk from the URL: the only user you may edit here is you.
        return self.request.user
