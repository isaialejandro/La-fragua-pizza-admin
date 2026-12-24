"""The admin is an emergency exit, not the back office (ADR-0010).

Two independent guards, and the test asserts both because either one alone is
a false sense of safety:

* the **path** comes from the environment, so it is not ``/admin/`` in a
  deployed environment -- obscurity, which only thins the noise;
* the **gate** is ``is_superuser``, which is the control that actually holds.

A staff account that can reach the admin would quietly undo the permission
matrix (ADR-0007), because admin changes bypass every API permission check.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from django.conf import settings
from django.contrib import admin
from django.contrib.auth.models import AnonymousUser
from django.test import RequestFactory
from django.urls import reverse

from apps.accounts.models import User
from apps.core.admin_site import SuperuserOnlyAdminSite

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


@pytest.fixture
def site() -> SuperuserOnlyAdminSite:
    return SuperuserOnlyAdminSite()


def _request(user: Any) -> Any:
    request = RequestFactory().get("/")
    request.user = user
    return request


class TestGate:
    def test_a_superuser_is_let_in(
        self, site: SuperuserOnlyAdminSite, make_user: Callable[..., User]
    ) -> None:
        root = make_user(email="root@example.com", is_staff=True, is_superuser=True)

        assert site.has_permission(_request(root)) is True

    def test_staff_without_superuser_is_refused(
        self, site: SuperuserOnlyAdminSite, make_user: Callable[..., User]
    ) -> None:
        """is_staff is Django's default gate and it is too weak for this."""
        staff = make_user(email="staff@example.com", is_staff=True)

        assert site.has_permission(_request(staff)) is False

    def test_a_deactivated_superuser_is_refused(
        self, site: SuperuserOnlyAdminSite, make_user: Callable[..., User]
    ) -> None:
        """Revoking access means clearing is_active; it has to reach here too."""
        revoked = make_user(
            email="ex@example.com", is_staff=True, is_superuser=True, is_active=False
        )

        assert site.has_permission(_request(revoked)) is False

    def test_anonymous_is_refused(self, site: SuperuserOnlyAdminSite) -> None:
        assert site.has_permission(_request(AnonymousUser())) is False


class TestWiring:
    def test_the_default_site_is_the_guarded_one(self) -> None:
        """Every @admin.register in the project lands on admin.site."""
        assert isinstance(admin.site, SuperuserOnlyAdminSite)

    def test_the_path_comes_from_settings(self) -> None:
        assert reverse("admin:index") == f"/{settings.DJANGO_ADMIN_PATH}"

    def test_the_configured_path_is_normalised(self) -> None:
        """Set with or without a trailing slash; the URL conf needs exactly one."""
        assert settings.DJANGO_ADMIN_PATH.endswith("/")
        assert not settings.DJANGO_ADMIN_PATH.startswith("/")


class TestResponses:
    def test_a_non_superuser_does_not_reach_the_index(
        self, client: Any, make_user: Callable[..., User]
    ) -> None:
        staff = make_user(email="staff2@example.com", is_staff=True)
        client.force_login(staff)

        response = client.get(reverse("admin:index"))

        # Redirected to the admin login rather than rendering the dashboard.
        assert response.status_code == 302
        assert "login" in response["Location"]

    def test_a_superuser_reaches_the_index(
        self, client: Any, make_user: Callable[..., User]
    ) -> None:
        client.force_login(make_user(email="root2@example.com", is_staff=True, is_superuser=True))

        assert client.get(reverse("admin:index")).status_code == 200
