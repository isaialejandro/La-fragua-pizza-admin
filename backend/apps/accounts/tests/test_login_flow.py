"""Signing in, through allauth's headless endpoints.

These exist because the SPA's login is the one request path that no unit test
touches: `/me` tests authenticate with `force_authenticate`, which skips
everything allauth does. The first real login against a running stack failed
with ``'User' object has no attribute 'username'`` -- at the time this
project's User had no such field. It has one now, and it is the identifier
the login form asks for; the email address is still accepted, which is what
the pair of tests at the top of ``TestLogin`` pins.
"""

from __future__ import annotations

from collections.abc import Callable

import pytest
from django.test import Client

from apps.accounts.models import User

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

LOGIN = "/_allauth/browser/v1/auth/login"
SESSION = "/_allauth/browser/v1/auth/session"
ME = "/api/v1/me/"

PASSWORD = "test-pass-1234"  # what the shared make_user fixture sets


@pytest.fixture
def member(make_user: Callable[..., User]) -> User:
    return make_user(username="ana", email="ana@lafragua.mx", full_name="Ana Ruiz")


class TestLogin:
    def test_the_username_signs_you_in(self, client: Client, member: User) -> None:
        """The default method: what the form asks for."""
        response = client.post(
            LOGIN,
            data={"username": member.username, "password": PASSWORD},
            content_type="application/json",
        )

        assert response.status_code == 200, response.content[:400]
        assert client.get(ME).json()["data"]["username"] == "ana"

    def test_the_email_address_still_signs_you_in(self, client: Client, member: User) -> None:
        """Kept deliberately: habit should not lock anyone out of their own shop."""
        response = client.post(
            LOGIN,
            data={"email": member.email, "password": PASSWORD},
            content_type="application/json",
        )

        assert response.status_code == 200, response.content[:400]

    def test_the_username_is_not_case_sensitive(self, client: Client, member: User) -> None:
        """ "Ana" at the counter is "ana" in the database."""
        response = client.post(
            LOGIN,
            data={"username": "ANA", "password": PASSWORD},
            content_type="application/json",
        )

        assert response.status_code == 200, response.content[:400]

    def test_an_unknown_username_is_refused(self, client: Client, member: User) -> None:
        response = client.post(
            LOGIN,
            data={"username": "nadie", "password": PASSWORD},
            content_type="application/json",
        )

        assert response.status_code == 400
        assert client.get(ME).status_code == 403

    def test_the_session_then_answers_me(self, client: Client, member: User) -> None:
        """The whole point of the login: the next request knows who you are."""
        client.post(
            LOGIN,
            data={"email": member.email, "password": PASSWORD},
            content_type="application/json",
        )

        body = client.get(ME).json()

        assert body["data"]["email"] == member.email

    def test_a_wrong_password_is_refused(self, client: Client, member: User) -> None:
        response = client.post(
            LOGIN,
            data={"email": member.email, "password": "not-the-password"},
            content_type="application/json",
        )

        assert response.status_code == 400
        assert client.get(ME).status_code == 403

    def test_an_unknown_address_is_refused_the_same_way(self, client: Client, member: User) -> None:
        """Same status as a wrong password: a different one enumerates users."""
        response = client.post(
            LOGIN,
            data={"email": "nobody@example.com", "password": PASSWORD},
            content_type="application/json",
        )

        assert response.status_code == 400

    def test_a_deactivated_user_cannot_sign_in(
        self, client: Client, make_user: Callable[..., User]
    ) -> None:
        """is_active is how access is revoked; it has to hold at the door.

        401 here rather than the 400 a wrong password gets. That difference
        does distinguish "deactivated" from "wrong password" -- but only to
        someone who already has the correct password, so it reveals nothing
        they could not confirm another way. Asserted as it is rather than
        wished otherwise, so a future change to this behaviour is noticed.
        """
        revoked = make_user(username="ex", email="ex@lafragua.mx", is_active=False)

        response = client.post(
            LOGIN,
            data={"email": revoked.email, "password": PASSWORD},
            content_type="application/json",
        )

        assert response.status_code == 401
        assert client.get(ME).status_code == 403


class TestLogout:
    def test_ends_the_session(self, client: Client, member: User) -> None:
        client.post(
            LOGIN,
            data={"email": member.email, "password": PASSWORD},
            content_type="application/json",
        )
        assert client.get(ME).status_code == 200

        client.delete(SESSION)

        assert client.get(ME).status_code == 403
