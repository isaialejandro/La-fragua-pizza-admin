"""Core model and constraint tests.

These assert the *database* refuses bad data, not just that Python does. A
constraint that exists only in a `clean()` method is one management command
away from being bypassed.
"""

from __future__ import annotations

import datetime as dt

import pytest
from django.db import IntegrityError, transaction

from apps.core.models import DayExclusion, IdempotencyKey, Setting, SystemPermission

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


class TestSetting:
    def test_load_creates_the_singleton_with_defaults(self) -> None:
        setting = Setting.load()

        assert setting.pk == 1
        assert setting.business_day_cutover_hour == 5
        assert setting.deplete_on == Setting.DepleteOn.ORDER_CLOSE
        assert setting.allow_negative_with_warning is True

    def test_load_is_idempotent(self) -> None:
        first = Setting.load()
        second = Setting.load()

        assert first.pk == second.pk
        assert Setting.objects.count() == 1

    def test_save_forces_the_singleton_id(self) -> None:
        setting = Setting(singleton_id=7)
        setting.save()

        assert setting.pk == 1
        assert Setting.objects.count() == 1

    def test_a_second_row_cannot_exist(self) -> None:
        Setting.load()

        with pytest.raises(IntegrityError), transaction.atomic():
            # Bypass save() to prove the database itself refuses this.
            Setting.objects.bulk_create([Setting(singleton_id=2)])

    def test_delete_is_refused(self) -> None:
        setting = Setting.load()

        with pytest.raises(RuntimeError, match="must not be deleted"):
            setting.delete()


class TestDayExclusion:
    def test_records_a_closed_day(self) -> None:
        exclusion = DayExclusion.objects.create(
            business_date=dt.date(2026, 12, 25), reason="Navidad"
        )

        assert str(exclusion) == "2026-12-25: Navidad"

    def test_a_date_can_only_be_excluded_once(self) -> None:
        DayExclusion.objects.create(business_date=dt.date(2026, 12, 25), reason="Navidad")

        with pytest.raises(IntegrityError), transaction.atomic():
            DayExclusion.objects.create(business_date=dt.date(2026, 12, 25), reason="Duplicado")


class TestIdempotencyKey:
    def test_the_same_key_twice_on_one_device_is_refused(self) -> None:
        IdempotencyKey.objects.create(
            device_id="tablet-1",
            key="order-abc",
            endpoint="/api/v1/orders/",
            request_fingerprint="a" * 64,
            response_status=201,
            response_body={"id": 1},
        )

        with pytest.raises(IntegrityError), transaction.atomic():
            IdempotencyKey.objects.create(
                device_id="tablet-1",
                key="order-abc",
                endpoint="/api/v1/orders/",
                request_fingerprint="a" * 64,
                response_status=201,
                response_body={"id": 1},
            )

    def test_the_same_key_on_a_different_device_is_allowed(self) -> None:
        """Keys are client-generated, so uniqueness is scoped to the device."""
        for device in ("tablet-1", "tablet-2"):
            IdempotencyKey.objects.create(
                device_id=device,
                key="order-abc",
                endpoint="/api/v1/orders/",
                request_fingerprint="b" * 64,
                response_status=201,
                response_body={},
            )

        assert IdempotencyKey.objects.count() == 2

    def test_stores_the_response_for_replay(self) -> None:
        record = IdempotencyKey.objects.create(
            device_id="tablet-1",
            key="order-xyz",
            endpoint="/api/v1/orders/",
            request_fingerprint="c" * 64,
            response_status=201,
            response_body={"id": 42, "folio": "T2-00042"},
        )

        reloaded = IdempotencyKey.objects.get(pk=record.pk)
        assert reloaded.response_body == {"id": 42, "folio": "T2-00042"}
        assert reloaded.response_status == 201


class TestSystemPermission:
    """A table-less permission holder (ADR-0007)."""

    def test_has_no_database_table(self) -> None:
        assert SystemPermission._meta.managed is False
        assert SystemPermission._meta.default_permissions == ()

    def test_declares_the_system_wide_actions(self) -> None:
        codenames = {codename for codename, _label in SystemPermission._meta.permissions}

        assert codenames == {"manage_settings", "manage_integrations", "trigger_infra_switch"}

    def test_str_is_readable(self) -> None:
        assert str(SystemPermission()) == "System permissions"
