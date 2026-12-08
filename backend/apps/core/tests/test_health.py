"""Health endpoint tests.

The distinction being asserted: liveness must not depend on the database.
A liveness probe that pings Postgres turns a brief database blip into a
container restart loop, which is a self-inflicted outage.
"""

from __future__ import annotations

from unittest import mock

import pytest
from django.test import Client

pytestmark = pytest.mark.integration


def test_healthz_is_ok_without_touching_the_database(client: Client) -> None:
    with mock.patch("apps.core.views.connection") as conn:
        response = client.get("/healthz/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    conn.cursor.assert_not_called()


def test_healthz_is_not_cached(client: Client) -> None:
    response = client.get("/healthz/")

    assert "no-cache" in response.headers.get("Cache-Control", "")


def test_healthz_rejects_post(client: Client) -> None:
    assert client.post("/healthz/").status_code == 405


@pytest.mark.django_db
def test_readyz_checks_the_database(client: Client) -> None:
    response = client.get("/readyz/")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": {"database": "ok"}}


def test_readyz_reports_503_when_the_database_is_unreachable(client: Client) -> None:
    with mock.patch("apps.core.views.connection") as conn:
        conn.cursor.side_effect = OSError("connection refused")

        response = client.get("/readyz/")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "checks": {"database": "fail"}}
