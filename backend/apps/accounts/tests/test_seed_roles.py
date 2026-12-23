"""seed_roles tests.

The important assertion is the *reporting* one: a permission whose slice has
not shipped must appear in the output. Silently skipping it is how a role ends
up quietly missing a permission nobody notices for months.
"""

from __future__ import annotations

from io import StringIO

import pytest
from django.contrib.auth.models import Group, Permission
from django.core.management import call_command

from apps.accounts import permissions as permissions_module
from apps.accounts.permissions import MATRIX, ROLE_PRESETS, all_codenames

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


def _run(*args: str) -> str:
    out = StringIO()
    call_command("seed_roles", *args, stdout=out)
    return out.getvalue()


class TestMatrix:
    def test_every_preset_permission_is_in_the_matrix(self) -> None:
        """A preset must not reference a permission the matrix never declares."""
        declared = set(all_codenames())

        for role_name, codenames in ROLE_PRESETS.items():
            unknown = set(codenames) - declared
            assert not unknown, f"{role_name} references undeclared: {sorted(unknown)}"

    def test_codenames_are_unique_within_a_module(self) -> None:
        for module, codenames in MATRIX.items():
            assert len(codenames) == len(set(codenames)), f"duplicates in {module}"

    def test_administrator_holds_everything(self) -> None:
        assert set(ROLE_PRESETS["Administrador"]) == set(all_codenames())

    def test_comprador_cannot_adjust_stock_or_approve_its_own_receipt(self) -> None:
        """The separation of submit from approve is the point of this role."""
        comprador = set(ROLE_PRESETS["Comprador"])

        assert "inventory.submit_receipt_scan" in comprador
        assert "inventory.confirm_receipt_scan" not in comprador
        assert "inventory.adjust_stock" not in comprador

    def test_cajero_cannot_see_financial_reporting(self) -> None:
        assert "reporting.view_financial" not in set(ROLE_PRESETS["Cajero"])


class TestSeedRoles:
    def test_creates_every_preset_role(self) -> None:
        _run()

        for role_name in ROLE_PRESETS:
            assert Group.objects.filter(name=role_name).exists()

    def test_attaches_permissions_that_exist(self) -> None:
        _run()

        comprador = Group.objects.get(name="Comprador")
        attached = {
            f"{p.content_type.app_label}.{p.codename}"
            for p in comprador.permissions.select_related("content_type")
        }

        # catalog shipped in Slice 0, so this must be attached.
        assert "catalog.view_catalog" in attached

    def test_reports_permissions_whose_slice_has_not_shipped(self) -> None:
        output = _run()

        # Receipt scanning arrives in Slice 6.
        assert "do not exist yet" in output
        assert "inventory.submit_receipt_scan" in output

    def test_is_idempotent(self) -> None:
        _run()
        first = {
            group.name: set(group.permissions.values_list("pk", flat=True))
            for group in Group.objects.all()
        }

        _run()
        second = {
            group.name: set(group.permissions.values_list("pk", flat=True))
            for group in Group.objects.all()
        }

        assert first == second
        assert Group.objects.filter(name="Comprador").count() == 1

    def test_prune_removes_a_permission_not_in_the_preset(self) -> None:
        _run()
        comprador = Group.objects.get(name="Comprador")
        stray = Permission.objects.get(
            content_type__app_label="catalog", codename="manage_products"
        )
        comprador.permissions.add(stray)
        assert stray in comprador.permissions.all()

        _run("--prune")

        assert stray not in Group.objects.get(name="Comprador").permissions.all()

    def test_without_prune_an_extra_permission_survives(self) -> None:
        """Default is additive, so a hand-tuned role is not clobbered."""
        _run()
        comprador = Group.objects.get(name="Comprador")
        stray = Permission.objects.get(
            content_type__app_label="catalog", codename="manage_products"
        )
        comprador.permissions.add(stray)

        _run()

        assert stray in Group.objects.get(name="Comprador").permissions.all()

    def test_reports_success_when_every_permission_resolves(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Once every slice has shipped, the command should say so cleanly."""
        monkeypatch.setattr(
            permissions_module,
            "ROLE_PRESETS",
            {"Solo catalogo": ("catalog.view_catalog", "catalog.manage_products")},
        )
        monkeypatch.setattr(
            "apps.accounts.management.commands.seed_roles.ROLE_PRESETS",
            {"Solo catalogo": ("catalog.view_catalog", "catalog.manage_products")},
        )

        output = _run()

        assert "Every matrix permission resolved" in output
        assert "do not exist yet" not in output
