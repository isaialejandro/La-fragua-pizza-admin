"""`/api/v1/me/`: who am I, and what may I do.

The UI cannot hide an action it has no business showing until it can ask. The
reported defect on 2026-12-10 -- an empty table instead of "you do not have
permission" -- is what a client without this endpoint is reduced to guessing.
"""

from __future__ import annotations

from collections.abc import Callable

import pytest
from django.contrib.auth.models import Group
from rest_framework.test import APIClient

from apps.accounts.models import User

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

ME = "/api/v1/me/"


class TestIdentity:
    def test_anonymous_is_refused(self, api: APIClient) -> None:
        """403, not 401: session auth sends no WWW-Authenticate challenge, so
        DRF has nothing to put in a 401. The envelope still names the cause."""
        response = api.get(ME)

        assert response.status_code == 403
        assert response.json()["error"]["code"] == "not_authenticated"

    def test_returns_the_signed_in_user(
        self, api: APIClient, make_user: Callable[..., User]
    ) -> None:
        api.force_authenticate(make_user(email="ana@example.com", full_name="Ana Ruiz"))

        body = api.get(ME).json()

        assert body["success"] is True
        assert body["data"]["email"] == "ana@example.com"
        assert body["data"]["full_name"] == "Ana Ruiz"
        assert body["data"]["is_superuser"] is False

    def test_a_user_with_no_role_gets_empty_lists_not_an_error(
        self, api: APIClient, user: User
    ) -> None:
        """Deny by default has to be legible to the client, not a 403."""
        api.force_authenticate(user)

        data = api.get(ME).json()["data"]

        assert data["roles"] == []
        assert data["permissions"] == []


class TestPermissions:
    def test_lists_dotted_codenames_from_a_role(
        self, api: APIClient, user: User, role: Callable[[str, list[str]], Group]
    ) -> None:
        user.groups.add(role("Comprador", ["catalog.view_catalog", "catalog.manage_products"]))
        api.force_authenticate(User.objects.get(pk=user.pk))

        data = api.get(ME).json()["data"]

        assert data["roles"] == ["Comprador"]
        assert "catalog.view_catalog" in data["permissions"]
        assert "catalog.manage_products" in data["permissions"]

    def test_includes_directly_granted_permissions(
        self, api: APIClient, user: User, grant: Callable[[User, str], User]
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        assert "catalog.view_catalog" in api.get(ME).json()["data"]["permissions"]

    def test_a_superuser_reports_every_permission(
        self, api: APIClient, make_user: Callable[..., User]
    ) -> None:
        """Superuser bypasses checks server-side; the client must see that too."""
        api.force_authenticate(make_user(email="root@example.com", is_superuser=True))

        data = api.get(ME).json()["data"]

        assert data["is_superuser"] is True
        assert "catalog.manage_products" in data["permissions"]

    def test_permissions_are_sorted(
        self, api: APIClient, user: User, role: Callable[[str, list[str]], Group]
    ) -> None:
        """A stable order keeps the response diffable and cacheable."""
        user.groups.add(role("Mixto", ["catalog.manage_products", "catalog.view_catalog"]))
        api.force_authenticate(User.objects.get(pk=user.pk))

        permissions = api.get(ME).json()["data"]["permissions"]

        assert permissions == sorted(permissions)


class TestAdminLink:
    """Who is told where the Django admin lives, and who is not.

    The admin enforces `is_staff` itself; this field only decides whether the
    app draws a link. It is null for everyone else because the path is
    configurable, and telling every signed-in user where it is tells them where
    to point a password guesser (ADR-0010).
    """

    def test_a_superuser_is_told_where_the_admin_is(self, api: APIClient, user: User) -> None:
        user.is_staff = True
        user.is_superuser = True
        user.save(update_fields=["is_staff", "is_superuser"])
        api.force_authenticate(user)

        assert api.get(ME).json()["data"]["admin_url"] == "/admin/"

    def test_an_ordinary_user_is_not(self, api: APIClient, user: User) -> None:
        api.force_authenticate(user)

        assert api.get(ME).json()["data"]["admin_url"] is None

    def test_a_role_alone_does_not_open_the_admin(
        self, api: APIClient, user: User, role: Callable[[str, list[str]], Group]
    ) -> None:
        """Administrador is a bundle of app permissions, not admin-site access."""
        user.groups.add(role("Administrador", ["accounts.manage_users"]))
        api.force_authenticate(User.objects.get(pk=user.pk))

        assert api.get(ME).json()["data"]["admin_url"] is None

    def test_a_deactivated_staff_user_is_not(self, api: APIClient, user: User) -> None:
        user.is_staff = True
        user.is_active = False
        user.save(update_fields=["is_staff", "is_active"])
        api.force_authenticate(user)

        assert api.get(ME).json()["data"]["admin_url"] is None

    def test_it_cannot_be_granted_by_patching_yourself(self, api: APIClient, user: User) -> None:
        api.force_authenticate(user)

        api.patch(ME, {"admin_url": "/admin/", "is_superuser": True}, format="json")

        user.refresh_from_db()
        assert user.is_superuser is False
        assert api.get(ME).json()["data"]["admin_url"] is None


class TestLanguage:
    def test_defaults_to_spanish(self, api: APIClient, user: User) -> None:
        api.force_authenticate(user)

        assert api.get(ME).json()["data"]["language"] == "es"

    def test_can_be_changed_and_persists(self, api: APIClient, user: User) -> None:
        """The choice follows the person to another device, so it lives on the row."""
        api.force_authenticate(user)

        response = api.patch(ME, {"language": "en"}, format="json")

        assert response.status_code == 200
        assert response.json()["data"]["language"] == "en"
        user.refresh_from_db()
        assert user.language == "en"

    def test_rejects_a_language_we_do_not_ship(self, api: APIClient, user: User) -> None:
        api.force_authenticate(user)

        response = api.patch(ME, {"language": "fr"}, format="json")

        assert response.status_code == 400
        assert response.json()["error"]["code"] == "validation_failed"
        assert "language" in response.json()["error"]["details"]

    def test_full_name_can_be_corrected(self, api: APIClient, user: User) -> None:
        api.force_authenticate(user)

        body = api.patch(ME, {"full_name": "Ana R. Ruiz"}, format="json").json()

        assert body["data"]["full_name"] == "Ana R. Ruiz"

    def test_privileges_are_not_writable(self, api: APIClient, user: User) -> None:
        """The obvious attack: PATCH yourself into a superuser."""
        api.force_authenticate(user)

        api.patch(ME, {"is_superuser": True, "email": "hijack@example.com"}, format="json")

        user.refresh_from_db()
        assert user.is_superuser is False
        assert user.email != "hijack@example.com"

    def test_anonymous_cannot_patch(self, api: APIClient) -> None:
        assert api.patch(ME, {"language": "en"}, format="json").status_code == 403


class TestMethods:
    def test_delete_is_refused(self, api: APIClient, user: User) -> None:
        """403 rather than 405, because the permission check runs before the
        method is resolved and ``delete`` is not in the permission map. Deny
        by default reaching the verbs too is the behaviour we want; it just
        answers "not allowed to" instead of "cannot"."""
        api.force_authenticate(user)

        assert api.delete(ME).status_code == 403


class TestCsrfBootstrap:
    """The SPA cannot log in without a CSRF cookie, and nothing else sets one.

    Django only sends ``csrftoken`` from a view that asked for it. The login
    POST is the SPA's first unsafe request, so without this endpoint there is
    no token to echo back and the first thing a user does is a 403.
    """

    def test_sets_the_csrf_cookie(self, api: APIClient) -> None:
        response = api.get("/api/v1/csrf/")

        assert response.status_code == 204
        assert "csrftoken" in response.cookies

    def test_is_reachable_while_signed_out(self, api: APIClient) -> None:
        """It has to be: it is what makes signing in possible."""
        assert api.get("/api/v1/csrf/").status_code == 204

    def test_does_not_leak_a_body(self, api: APIClient) -> None:
        assert api.get("/api/v1/csrf/").content == b""
