"""Account API.

``/api/v1/me/`` is the first call the SPA makes after a session exists. Until
it answers, the client cannot tell "you may not do this" from "there is
nothing here" -- and it rendered the second, which is the defect this endpoint
closes.
"""

from __future__ import annotations

from typing import Any

from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.utils import OpenApiResponse, extend_schema, extend_schema_view
from rest_framework import generics, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.serializers import MeSerializer
from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermissionMixin

__all__ = ["CsrfView", "MeView"]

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


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    """Hand the SPA a CSRF cookie before it tries to sign in.

    Django sends ``csrftoken`` only from a view that asked for it, and a SPA
    served as static files never renders a Django template -- so nothing sets
    one. The login POST would then be the first unsafe request with no token
    to echo, which Django refuses. Calling this once at startup closes that
    hole, and it has to be reachable while signed out, because being signed
    out is the entire situation it exists for.

    No body: the token travels in the cookie, and the SPA reads it from there
    (see ``readCookie`` in the client). Returning it in JSON as well would put
    it somewhere a script injection could read without the cookie's
    protections.
    """

    permission_classes = [AllowAny]
    authentication_classes: list[type] = []

    @extend_schema(
        summary="Obtain a CSRF cookie",
        description="Call once before the first unsafe request. Sets `csrftoken`; returns no body.",
        responses={204: OpenApiResponse(description="Cookie set.")},
    )
    def get(self, request: Request) -> Response:
        return Response(status=status.HTTP_204_NO_CONTENT)
