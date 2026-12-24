"""Forgetting a password, and getting back in.

The flow is allauth's, not ours, so what these tests pin is the *policy*
wrapped around it: fifteen minutes, one use, no account enumeration, and a
link that points at the SPA rather than at a server-rendered page that does
not exist here.

They go through the headless HTTP endpoints rather than calling allauth's
internals, because the internals are the part allowed to change.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import timedelta

import pytest
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core import mail
from django.test import Client

from apps.accounts.models import User

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

REQUEST = "/_allauth/browser/v1/auth/password/request"
RESET = "/_allauth/browser/v1/auth/password/reset"
LOGIN = "/_allauth/browser/v1/auth/login"

OLD_PASSWORD = "test-pass-1234"
NEW_PASSWORD = "brand-new-pass-9876"


@pytest.fixture
def member(make_user: Callable[..., User]) -> User:
    return make_user(username="ana", email="ana@lafragua.mx", full_name="Ana Ruiz")


def ask_for_a_link(client: Client, email: str) -> int:
    response = client.post(REQUEST, data={"email": email}, content_type="application/json")
    return response.status_code


def key_from_the_email() -> str:
    """The reset key, read out of the link the way a person would click it."""
    # str(): the body is lazily translated, and `re` wants a real string.
    body = str(mail.outbox[-1].body)
    match = re.search(r"/reset-password/([^\s\"'<>]+)", body)
    assert match is not None, f"no /reset-password/ link in:\n{body}"
    return match.group(1).rstrip(".")


class TestAskingForALink:
    def test_a_known_address_is_sent_one(self, client: Client, member: User) -> None:
        ask_for_a_link(client, member.email)

        assert len(mail.outbox) == 1
        assert member.email in mail.outbox[0].to

    def test_the_link_points_at_the_app_not_at_django(self, client: Client, member: User) -> None:
        """HEADLESS_ONLY means allauth's own reset page is not mounted at all."""
        ask_for_a_link(client, member.email)

        assert "/reset-password/" in mail.outbox[0].body

    def test_an_unknown_address_answers_exactly_the_same(
        self, client: Client, member: User
    ) -> None:
        """Otherwise the form reports which addresses hold an account."""
        known = ask_for_a_link(client, member.email)
        mail.outbox.clear()

        unknown = ask_for_a_link(client, "nobody@lafragua.mx")

        assert unknown == known
        assert mail.outbox == []


class TestUsingTheLink:
    def test_the_new_password_works(self, client: Client, member: User) -> None:
        ask_for_a_link(client, member.email)

        reset = client.post(
            RESET,
            data={"key": key_from_the_email(), "password": NEW_PASSWORD},
            content_type="application/json",
        )

        assert reset.status_code in {200, 401}, reset.content[:400]
        member.refresh_from_db()
        assert member.check_password(NEW_PASSWORD) is True

    def test_the_old_password_stops_working(self, client: Client, member: User) -> None:
        ask_for_a_link(client, member.email)
        client.post(
            RESET,
            data={"key": key_from_the_email(), "password": NEW_PASSWORD},
            content_type="application/json",
        )

        member.refresh_from_db()
        assert member.check_password(OLD_PASSWORD) is False

    def test_a_key_cannot_be_used_twice(self, client: Client, member: User) -> None:
        """The token derives from the password hash, so spending it voids it."""
        ask_for_a_link(client, member.email)
        key = key_from_the_email()
        client.post(
            RESET, data={"key": key, "password": NEW_PASSWORD}, content_type="application/json"
        )

        second = client.post(
            RESET,
            data={"key": key, "password": "yet-another-pass-5555"},
            content_type="application/json",
        )

        assert second.status_code >= 400
        member.refresh_from_db()
        assert member.check_password(NEW_PASSWORD) is True

    def test_a_made_up_key_is_refused(self, client: Client, member: User) -> None:
        response = client.post(
            RESET,
            data={"key": "not-a-real-key", "password": NEW_PASSWORD},
            content_type="application/json",
        )

        assert response.status_code >= 400
        member.refresh_from_db()
        assert member.check_password(OLD_PASSWORD) is True


class TestTheFifteenMinutes:
    def test_a_key_presented_after_the_window_is_refused(
        self, client: Client, member: User, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Sixteen minutes later, by moving the generator's clock, not sleeping."""
        ask_for_a_link(client, member.email)
        key = key_from_the_email()

        real_now = PasswordResetTokenGenerator._now
        monkeypatch.setattr(
            PasswordResetTokenGenerator,
            "_now",
            lambda self: real_now(self) + timedelta(minutes=16),
        )

        response = client.post(
            RESET,
            data={"key": key, "password": NEW_PASSWORD},
            content_type="application/json",
        )

        assert response.status_code >= 400, response.content[:400]
        member.refresh_from_db()
        assert member.check_password(OLD_PASSWORD) is True

    def test_a_key_presented_inside_the_window_still_works(
        self, client: Client, member: User, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """The other side of the boundary: fourteen minutes is still fine."""
        ask_for_a_link(client, member.email)
        key = key_from_the_email()

        real_now = PasswordResetTokenGenerator._now
        monkeypatch.setattr(
            PasswordResetTokenGenerator,
            "_now",
            lambda self: real_now(self) + timedelta(minutes=14),
        )

        client.post(
            RESET,
            data={"key": key, "password": NEW_PASSWORD},
            content_type="application/json",
        )

        member.refresh_from_db()
        assert member.check_password(NEW_PASSWORD) is True

    def test_the_window_is_fifteen_minutes(self) -> None:
        """The number itself, so a later edit cannot widen it unnoticed."""
        from django.conf import settings as django_settings

        assert django_settings.PASSWORD_RESET_TIMEOUT == 900


class TestAfterResetting:
    def test_the_user_can_sign_in_with_the_new_password(self, client: Client, member: User) -> None:
        ask_for_a_link(client, member.email)
        client.post(
            RESET,
            data={"key": key_from_the_email(), "password": NEW_PASSWORD},
            content_type="application/json",
        )
        client.logout()

        login = client.post(
            LOGIN,
            data={"username": member.username, "password": NEW_PASSWORD},
            content_type="application/json",
        )

        assert login.status_code == 200, login.content[:400]
