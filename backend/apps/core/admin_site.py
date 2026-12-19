"""The admin site, gated on ``is_superuser``.

Django's default gate is ``is_staff``, which is the wrong line for this
project. Admin changes bypass the permission matrix entirely (ADR-0007): a
manager with admin access could grant themselves anything, and nothing in the
API would have a say. So the admin is for repairing the system, not running
it, and only a superuser reaches it.

The obscure path (``DJANGO_ADMIN_PATH``) is a separate, weaker measure. It
thins out automated probing; it is not what keeps anyone out.
"""

from __future__ import annotations

from django.contrib.admin.apps import AdminConfig as DjangoAdminConfig
from django.http import HttpRequest
from django.utils.translation import gettext_lazy as _
from unfold.sites import UnfoldAdminSite

__all__ = ["LaFraguaAdminConfig", "SuperuserOnlyAdminSite"]


class SuperuserOnlyAdminSite(UnfoldAdminSite):
    site_header = _("La Fragua -- technical admin")
    site_title = _("La Fragua admin")
    index_title = _("Emergency exit. Day-to-day work belongs in the app.")

    def has_permission(self, request: HttpRequest) -> bool:
        user = request.user
        return bool(user.is_active and user.is_superuser)


class LaFraguaAdminConfig(DjangoAdminConfig):
    """Makes the guarded site the default, so every ``@admin.register`` lands on it."""

    default_site = "apps.core.admin_site.SuperuserOnlyAdminSite"
