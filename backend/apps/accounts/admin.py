"""Accounts admin.

For a shop this size the Django admin *is* the back office, so it gets real
attention rather than being left at the default.
"""

from __future__ import annotations

from typing import Any

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import AdminPasswordChangeForm
from django.contrib.auth.models import Group
from django.http import HttpRequest
from django.utils.translation import gettext_lazy as _
from unfold.admin import ModelAdmin

from apps.accounts.models import User

# Re-register Group on Unfold's ModelAdmin so roles render in the same shell.
admin.site.unregister(Group)


@admin.register(Group)
class RoleAdmin(ModelAdmin):
    """A role is a Group. Owners edit the permission bundle here."""

    list_display = ["name", "permission_count"]
    search_fields = ["name"]
    filter_horizontal = ["permissions"]

    @admin.display(description=_("permissions"))
    def permission_count(self, obj: Group) -> int:
        # len() over the prefetched rows, not .count(): .count() always issues
        # its own SELECT COUNT(*) and ignores the prefetch in get_queryset, so
        # the list paid for the prefetch and then ran a query per row anyway.
        return len(obj.permissions.all())

    def get_queryset(self, request: HttpRequest) -> Any:
        return super().get_queryset(request).prefetch_related("permissions")


@admin.register(User)
class UserAdmin(BaseUserAdmin, ModelAdmin):
    change_password_form = AdminPasswordChangeForm

    list_display = ["username", "email", "full_name", "is_active", "is_staff", "role_names"]
    list_filter = ["is_active", "is_staff", "is_superuser", "groups"]
    search_fields = ["username", "email", "full_name"]
    ordering = ["username"]
    filter_horizontal = ["groups", "user_permissions"]

    fieldsets = (
        (None, {"fields": ("username", "email", "password")}),
        (_("Personal info"), {"fields": ("full_name", "language")}),
        (
            _("Permissions"),
            {
                "fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions"),
                "description": _(
                    "A new user starts with no permissions. Assign a role, or "
                    "grant individual permissions."
                ),
            },
        ),
        (_("Important dates"), {"fields": ("last_login", "date_joined")}),
    )

    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("username", "email", "full_name", "password1", "password2"),
                "description": _(
                    "The email address is required: it is the only way to send "
                    "this person a password-reset link."
                ),
            },
        ),
    )

    @admin.display(description=_("roles"))
    def role_names(self, obj: User) -> str:
        # Sorted, because Group declares no ordering: without this the column
        # renders in whatever order the database returns, which varies between
        # rows and makes the list hard to scan.
        return ", ".join(sorted(group.name for group in obj.groups.all())) or "-"

    def get_queryset(self, request: HttpRequest) -> Any:
        return super().get_queryset(request).prefetch_related("groups")
