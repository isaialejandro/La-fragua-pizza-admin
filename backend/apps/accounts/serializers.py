"""Account serializers.

One serializer, two jobs: describe the signed-in user to the UI, and accept
the two fields that user is allowed to change about themselves.
"""

from __future__ import annotations

from django.urls import reverse
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import User

__all__ = ["MeSerializer"]


class MeSerializer(serializers.ModelSerializer[User]):
    """Identity plus capability.

    ``permissions`` is the flattened set of dotted codenames the user holds,
    by role or directly, and for a superuser it is every permission that
    exists -- because that is what the server will actually allow. The client
    hides what is not in this list; the server still checks every request.
    Hiding a button is courtesy, not a control (ADR-0007).
    """

    roles = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    admin_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "full_name",
            "language",
            "is_superuser",
            "roles",
            "permissions",
            "admin_url",
        ]
        # Everything a user must not grant themselves. `username` is the
        # login identifier and `email` the recovery channel; changing either
        # is an account operation for someone with `accounts.manage_users`,
        # not a profile edit. Letting a user move their own recovery address
        # would turn one stolen session into a permanent takeover.
        read_only_fields = ["id", "username", "email", "is_superuser", "admin_url"]

    def get_roles(self, obj: User) -> list[str]:
        # Sorted: Group declares no ordering, and an unstable list makes the
        # response needlessly different between identical requests.
        return sorted(group.name for group in obj.groups.all())

    def get_permissions(self, obj: User) -> list[str]:
        return sorted(obj.get_all_permissions())

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_admin_url(self, obj: User) -> str | None:
        """Where the Django admin lives, for the few who may open it.

        Null for everyone else, and deliberately not a constant in the client:
        the path is configurable (``DJANGO_ADMIN_PATH``) and telling every
        signed-in user where it is tells them where to point a password
        guesser. The admin enforces ``is_staff`` itself -- this only decides
        whether the app draws a link to it (ADR-0010).
        """
        if not (obj.is_staff and obj.is_active):
            return None
        return reverse("admin:index")
