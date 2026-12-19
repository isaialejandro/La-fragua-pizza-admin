"""User model and manager tests."""

from __future__ import annotations

import pytest
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from apps.accounts.models import User

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


class TestCreateUser:
    def test_creates_an_active_non_staff_user(self) -> None:
        user = User.objects.create_user(email="pizzero@example.com", password="test-pass-1234")

        assert user.is_active is True
        assert user.is_staff is False
        assert user.is_superuser is False

    def test_a_new_user_has_no_permissions_at_all(self) -> None:
        """Not read-only. Zero."""
        user = User.objects.create_user(email="nuevo@example.com", password="test-pass-1234")

        assert user.get_all_permissions() == set()
        assert user.groups.count() == 0

    def test_password_is_hashed_never_stored_plainly(self) -> None:
        user = User.objects.create_user(email="a@example.com", password="test-pass-1234")

        assert user.password != "test-pass-1234"
        assert user.check_password("test-pass-1234") is True

    def test_email_is_normalised(self) -> None:
        user = User.objects.create_user(email="Staff@EXAMPLE.COM", password="test-pass-1234")

        # Django lowercases the domain; the local part is left alone by design.
        assert user.email == "Staff@example.com"

    def test_an_empty_email_is_refused(self) -> None:
        with pytest.raises(ValueError, match="email address is required"):
            User.objects.create_user(email="", password="test-pass-1234")

    def test_an_invalid_email_is_refused(self) -> None:
        with pytest.raises(ValidationError):
            User.objects.create_user(email="not-an-email", password="test-pass-1234")

    def test_a_duplicate_email_is_caught_by_validation(self) -> None:
        """create_user runs full_clean, so this never reaches the database."""
        User.objects.create_user(email="dup@example.com", password="test-pass-1234")

        with pytest.raises(ValidationError) as exc:
            User.objects.create_user(email="dup@example.com", password="other-pass-1234")

        assert "email" in exc.value.message_dict

    def test_a_duplicate_email_is_also_refused_by_the_database(self) -> None:
        """Belt and braces: the constraint holds even when validation is bypassed."""
        User.objects.create_user(email="dup@example.com", password="test-pass-1234")

        with pytest.raises(IntegrityError), transaction.atomic():
            User.objects.bulk_create([User(email="dup@example.com")])


class TestCreateSuperuser:
    def test_creates_a_staff_superuser(self) -> None:
        admin = User.objects.create_superuser(email="dueno@example.com", password="test-pass-1234")

        assert admin.is_staff is True
        assert admin.is_superuser is True

    def test_refuses_a_superuser_without_staff(self) -> None:
        with pytest.raises(ValueError, match="is_staff=True"):
            User.objects.create_superuser(
                email="x@example.com", password="test-pass-1234", is_staff=False
            )

    def test_refuses_a_non_superuser_superuser(self) -> None:
        with pytest.raises(ValueError, match="is_superuser=True"):
            User.objects.create_superuser(
                email="x@example.com", password="test-pass-1234", is_superuser=False
            )


class TestNaming:
    def test_str_prefers_the_full_name(self) -> None:
        user = User.objects.create_user(
            email="a@example.com", password="test-pass-1234", full_name="Isai Alejandro"
        )

        assert str(user) == "Isai Alejandro"
        assert user.get_full_name() == "Isai Alejandro"
        assert user.get_short_name() == "Isai"

    def test_falls_back_to_the_email(self) -> None:
        user = User.objects.create_user(email="a@example.com", password="test-pass-1234")

        assert str(user) == "a@example.com"
        assert user.get_full_name() == "a@example.com"
        assert user.get_short_name() == "a@example.com"


def test_username_field_is_email() -> None:
    assert User.USERNAME_FIELD == "email"
    assert User.REQUIRED_FIELDS == []


class TestLanguagePreference:
    """The interface language follows the person, not the browser."""

    def test_defaults_to_spanish(self, user: User) -> None:
        assert user.language == "es"

    def test_only_the_languages_we_ship_validate(self, user: User) -> None:
        user.language = "fr"

        with pytest.raises(ValidationError):
            user.full_clean()

    def test_english_validates(self, user: User) -> None:
        user.language = "en"
        user.full_clean()  # does not raise
