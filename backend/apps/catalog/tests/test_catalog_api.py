"""Catalog API tests: the envelope, the permission matrix, and unit entry."""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal

import pytest
from django.contrib.auth.models import Group
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Ingredient, PurchasePackage

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

INGREDIENTS = "/api/v1/ingredients/"
PACKAGES = "/api/v1/purchase-packages/"


class TestEnvelope:
    def test_list_is_enveloped_with_pagination_meta(
        self, api: APIClient, user: User, grant: Callable[[User, str], User], flour: Ingredient
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        response = api.get(INGREDIENTS)

        assert response.status_code == 200
        body = response.json()
        assert body["success"] is True
        assert body["error"] is None
        assert isinstance(body["data"], list)
        assert body["meta"]["total"] == 1
        assert body["meta"]["page"] == 1
        assert "correlation_id" in body["meta"]

    def test_retrieve_is_enveloped(
        self, api: APIClient, user: User, grant: Callable[[User, str], User], flour: Ingredient
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        body = api.get(f"{INGREDIENTS}{flour.pk}/").json()

        assert body["success"] is True
        assert body["data"]["name"] == "Harina 000"
        assert body["data"]["base_unit"] == "g"
        assert body["data"]["dimension"] == "mass"

    def test_an_error_is_enveloped_with_a_stable_code(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        response = api.get(f"{INGREDIENTS}999999/")

        assert response.status_code == 404
        body = response.json()
        assert body["success"] is False
        assert body["data"] is None
        assert body["error"]["code"] == "not_found"

    def test_a_correlation_id_is_echoed(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        response = api.get(INGREDIENTS, headers={"X-Correlation-ID": "trace-abc-123"})

        assert response["X-Correlation-ID"] == "trace-abc-123"
        assert response.json()["meta"]["correlation_id"] == "trace-abc-123"


class TestPermissions:
    def test_anonymous_is_refused(self, api: APIClient, flour: Ingredient) -> None:
        assert api.get(INGREDIENTS).status_code in {401, 403}

    def test_a_new_user_has_nothing(self, api: APIClient, user: User) -> None:
        """A new user gets zero permissions. Not read-only -- zero."""
        api.force_authenticate(user)

        assert api.get(INGREDIENTS).status_code == 403

    def test_read_permission_does_not_grant_write(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        response = api.post(INGREDIENTS, {"name": "Queso", "base_unit": "g"}, format="json")

        assert response.status_code == 403
        assert response.json()["error"]["code"] == "permission_denied"

    def test_manage_products_grants_write(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            INGREDIENTS,
            {"name": "Queso mozzarella", "name_es": "Queso mozzarella", "base_unit": "g"},
            format="json",
        )

        assert response.status_code == 201, response.json()
        assert Ingredient.objects.filter(name="Queso mozzarella").exists()

    def test_an_undeclared_action_is_denied_not_allowed(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        """Deny by default: forgetting to declare a permission must not open a door."""
        api.force_authenticate(grant(user, "catalog.manage_products"))

        # HEAD is not in any permission_map, so it must be refused.
        assert api.head(INGREDIENTS).status_code == 403

    def test_a_role_bundles_permissions(
        self,
        api: APIClient,
        make_user: Callable[..., User],
        role: Callable[[str, list[str]], Group],
        flour: Ingredient,
    ) -> None:
        """The Comprador preset reads the catalog but cannot edit products."""
        comprador = role("Comprador", ["catalog.view_catalog"])

        buyer = make_user(email="comprador@example.com")
        buyer.groups.add(comprador)
        api.force_authenticate(User.objects.get(pk=buyer.pk))

        assert api.get(INGREDIENTS).status_code == 200
        write = api.post(INGREDIENTS, {"name": "X", "base_unit": "g"}, format="json")
        assert write.status_code == 403


class TestUnitEntry:
    def test_a_package_accepts_a_human_unit_and_stores_base(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        """'25 kg' is typed; 25000 g is stored. Conversion happens once."""
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            PACKAGES,
            {
                "ingredient": flour.pk,
                "label": "Costal 25 kg",
                "qty": "25",
                "unit": "kg",
                "last_price": "700.00",
                "supplier_name": "Costco",
            },
            format="json",
        )

        assert response.status_code == 201, response.json()
        package = PurchasePackage.objects.get(label="Costal 25 kg")
        assert package.qty_in_base == Decimal("25000.000")

    def test_a_volume_entry_on_a_mass_ingredient_needs_density(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            PACKAGES,
            {"ingredient": flour.pk, "label": "Raro", "qty": "1", "unit": "l"},
            format="json",
        )

        assert response.status_code == 400
        assert "unit" in response.json()["error"]["details"]

    def test_a_volume_entry_converts_when_density_is_known(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        olive_oil: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            PACKAGES,
            {"ingredient": olive_oil.pk, "label": "Botella 1 L", "qty": "1", "unit": "l"},
            format="json",
        )

        assert response.status_code == 201, response.json()
        stored = PurchasePackage.objects.get(label="Botella 1 L").qty_in_base
        assert stored == Decimal("1000.000")

    def test_supplying_both_forms_is_refused(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            PACKAGES,
            {
                "ingredient": flour.pk,
                "label": "Ambiguo",
                "qty": "25",
                "unit": "kg",
                "qty_in_base": "25000",
            },
            format="json",
        )

        assert response.status_code == 400

    def test_supplying_neither_form_is_refused(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(PACKAGES, {"ingredient": flour.pk, "label": "Vacio"}, format="json")

        assert response.status_code == 400

    def test_editing_only_the_price_keeps_the_stored_size(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour_sack: PurchasePackage,
    ) -> None:
        """The edit the app actually makes: a new price, nothing else."""
        buyer = grant(user, "inventory.view_cost")
        api.force_authenticate(grant(buyer, "catalog.manage_products"))

        response = api.patch(
            f"{PACKAGES}{flour_sack.pk}/",
            {"last_price": "750.0000"},
            format="json",
        )

        assert response.status_code == 200, response.json()
        flour_sack.refresh_from_db()
        assert flour_sack.last_price == Decimal("750.0000")
        assert flour_sack.qty_in_base == Decimal("25000.000")


class TestIngredientInvariants:
    def test_a_countable_ingredient_cannot_have_a_density(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            INGREDIENTS,
            {"name": "Pepperoni", "base_unit": "each", "density_g_per_ml": "0.9"},
            format="json",
        )

        assert response.status_code == 400
        assert "density_g_per_ml" in response.json()["error"]["details"]

    def test_catch_weight_requires_a_countable_base_unit(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            INGREDIENTS,
            {"name": "Jamon", "base_unit": "g", "catch_weight": True},
            format="json",
        )

        assert response.status_code == 400
        assert "catch_weight" in response.json()["error"]["details"]

    def test_unit_cost_is_derived_from_the_package_price(self, flour_sack: PurchasePackage) -> None:
        # 700 MXN for 25,000 g.
        assert flour_sack.unit_cost_base == Decimal("700.0000") / Decimal("25000.000")

    def test_unit_cost_is_none_without_a_price(self, flour: Ingredient) -> None:
        package = PurchasePackage.objects.create(
            ingredient=flour, label="Sin precio", qty_in_base=Decimal("1000.000")
        )

        assert package.unit_cost_base is None


class TestNegativeAmounts:
    @pytest.mark.parametrize("field", ["current_unit_cost", "par_qty_base", "min_on_hand_base"])
    def test_an_ingredient_refuses_a_negative_amount_on_its_field(
        self,
        field: str,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.patch(f"{INGREDIENTS}{flour.pk}/", {field: "-1"}, format="json")

        assert response.status_code == 400
        assert field in response.json()["error"]["details"]

    def test_a_package_refuses_a_negative_price(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.post(
            PACKAGES,
            {"ingredient": flour.pk, "label": "Sack", "qty": "1", "unit": "kg", "last_price": "-1"},
            format="json",
        )

        assert response.status_code == 400
        assert "last_price" in response.json()["error"]["details"]


class TestDelete:
    def test_a_204_carries_no_body(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        """Bytes after a 204 corrupt the kept-alive connection behind a proxy."""
        api.force_authenticate(grant(user, "catalog.manage_products"))

        response = api.delete(f"{INGREDIENTS}{flour.pk}/")

        assert response.status_code == 204
        # Django's test client strips a 204's bytes, so look at what would be sent.
        assert response.data is None
