"""Admin tests.

For a shop this size the Django admin *is* the back office -- it is where
ingredients get created and roles get edited. So its guards are real
behaviour, not framework decoration:

* the Setting singleton must not gain a second row or be deleted
* idempotency keys are evidence and must be read-only
* an ingredient's base unit must become uneditable once it exists

The ``get_queryset`` assertions exist because those overrides are there to stop
an N+1 on a list page; deleting one would not fail any other test.
"""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from django.contrib.admin.sites import AdminSite
from django.contrib.auth.models import Group, Permission
from django.test import RequestFactory

from apps.accounts.admin import RoleAdmin, UserAdmin
from apps.accounts.models import User
from apps.catalog.admin import IngredientAdmin, PurchasePackageAdmin
from apps.catalog.models import Ingredient, PurchasePackage
from apps.core.admin import DayExclusionAdmin, IdempotencyKeyAdmin, SettingAdmin
from apps.core.models import DayExclusion, IdempotencyKey, Setting

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


@pytest.fixture
def site() -> AdminSite:
    return AdminSite()


@pytest.fixture
def admin_request(make_user: Callable[..., User]) -> Any:
    request = RequestFactory().get("/admin/")
    request.user = make_user(email="admin@example.com", is_staff=True, is_superuser=True)
    return request


class TestSettingAdmin:
    def test_add_is_allowed_only_while_no_row_exists(
        self, site: AdminSite, admin_request: Any
    ) -> None:
        admin = SettingAdmin(Setting, site)

        assert admin.has_add_permission(admin_request) is True

        Setting.load()

        assert admin.has_add_permission(admin_request) is False

    def test_delete_is_always_refused(self, site: AdminSite, admin_request: Any) -> None:
        """The singleton holds live configuration; losing it breaks the app."""
        admin = SettingAdmin(Setting, site)
        setting = Setting.load()

        assert admin.has_delete_permission(admin_request) is False
        assert admin.has_delete_permission(admin_request, setting) is False

    def test_str_is_stable(self) -> None:
        assert str(Setting.load()) == "Settings"


class TestIdempotencyKeyAdmin:
    def test_is_read_only(self, site: AdminSite, admin_request: Any) -> None:
        """These rows are evidence of what a device already did."""
        admin = IdempotencyKeyAdmin(IdempotencyKey, site)

        assert admin.has_add_permission(admin_request) is False
        assert admin.has_change_permission(admin_request) is False

    def test_queryset_joins_the_user(self, site: AdminSite, admin_request: Any) -> None:
        IdempotencyKey.objects.create(
            device_id="tablet-1",
            key="k1",
            endpoint="/api/v1/orders/",
            request_fingerprint="a" * 64,
            response_status=201,
        )
        admin = IdempotencyKeyAdmin(IdempotencyKey, site)

        queryset = admin.get_queryset(admin_request)

        assert queryset.count() == 1
        assert "user" in queryset.query.select_related

    def test_str_identifies_the_device_and_key(self) -> None:
        record = IdempotencyKey.objects.create(
            device_id="tablet-2",
            key="order-7",
            endpoint="/api/v1/orders/",
            request_fingerprint="b" * 64,
            response_status=201,
        )

        assert str(record) == "tablet-2:order-7"


class TestIngredientAdmin:
    def test_base_unit_is_editable_before_the_ingredient_exists(
        self, site: AdminSite, admin_request: Any
    ) -> None:
        admin = IngredientAdmin(Ingredient, site)

        assert admin.get_readonly_fields(admin_request) == ()

    def test_base_unit_locks_once_the_ingredient_exists(
        self, site: AdminSite, admin_request: Any, flour: Ingredient
    ) -> None:
        """Removes the temptation; the model still enforces it (ADR-0002)."""
        admin = IngredientAdmin(Ingredient, site)

        assert admin.get_readonly_fields(admin_request, flour) == ("base_unit",)


class TestPurchasePackageAdmin:
    def test_queryset_joins_the_ingredient(
        self, site: AdminSite, admin_request: Any, flour: Ingredient
    ) -> None:
        PurchasePackage.objects.create(
            ingredient=flour, label="Costal", qty_in_base=Decimal("25000.000")
        )
        admin = PurchasePackageAdmin(PurchasePackage, site)

        queryset = admin.get_queryset(admin_request)

        assert queryset.count() == 1
        assert "ingredient" in queryset.query.select_related


class TestRoleAdmin:
    def test_permission_count_reports_the_bundle_size(self, site: AdminSite) -> None:
        group = Group.objects.create(name="Comprador")
        group.permissions.add(
            Permission.objects.get(content_type__app_label="catalog", codename="view_catalog"),
            Permission.objects.get(content_type__app_label="catalog", codename="manage_products"),
        )
        admin = RoleAdmin(Group, site)

        assert admin.permission_count(group) == 2

    def test_queryset_prefetches_permissions(self, site: AdminSite, admin_request: Any) -> None:
        Group.objects.create(name="Pizzero")
        admin = RoleAdmin(Group, site)

        queryset = admin.get_queryset(admin_request)

        assert queryset.count() >= 1
        assert queryset._prefetch_related_lookups == ("permissions",)


class TestUserAdmin:
    def test_role_names_lists_every_group(
        self, site: AdminSite, make_user: Callable[..., User]
    ) -> None:
        member = make_user(email="pizzero@example.com")
        member.groups.add(Group.objects.create(name="Pizzero"))
        member.groups.add(Group.objects.create(name="Cajero"))
        admin = UserAdmin(User, site)

        assert admin.role_names(member) == "Cajero, Pizzero"

    def test_role_names_falls_back_to_a_dash(self, site: AdminSite, user: User) -> None:
        """A new user has no role at all, and the column must say so."""
        admin = UserAdmin(User, site)

        assert admin.role_names(user) == "-"

    def test_queryset_prefetches_groups(self, site: AdminSite, admin_request: Any) -> None:
        admin = UserAdmin(User, site)

        queryset = admin.get_queryset(admin_request)

        assert queryset._prefetch_related_lookups == ("groups",)


class TestDayExclusionAdmin:
    def test_browses_by_date(self, site: AdminSite) -> None:
        """A seasonal shop looks exclusions up by date, not by id."""
        admin = DayExclusionAdmin(DayExclusion, site)

        assert admin.date_hierarchy == "business_date"
