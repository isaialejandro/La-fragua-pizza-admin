"""Production settings guard rails.

These assert that the production settings module *refuses to import* under a
misconfiguration, rather than booting and serving traffic with a development
secret key. Failing at import is the point: it turns a silent security hole
into a deploy that visibly does not start.
"""

from __future__ import annotations

import importlib
import sys
from collections.abc import Iterator
from types import ModuleType

import pytest
from django.core.exceptions import ImproperlyConfigured

pytestmark = pytest.mark.unit

_MODULE = "config.settings.prod"

_VALID_ENV = {
    "DJANGO_SECRET_KEY": "a-real-looking-secret-key-for-this-test-only",
    "DJANGO_ALLOWED_HOSTS": "admin.example.com",
    "EMAIL_HOST": "smtp.example.com",
    "DEFAULT_FROM_EMAIL": "La Fragua <no-reply@example.com>",
}


@pytest.fixture(autouse=True)
def _unload_prod_settings() -> Iterator[None]:
    """Each test imports the module fresh; it has import-time side effects."""
    sys.modules.pop(_MODULE, None)
    yield
    sys.modules.pop(_MODULE, None)


def _import_prod(monkeypatch: pytest.MonkeyPatch, **env: str) -> ModuleType:
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    return importlib.import_module(_MODULE)


def test_imports_cleanly_with_a_real_configuration(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    module = _import_prod(monkeypatch, **_VALID_ENV)

    assert module.DEBUG is False
    assert module.ALLOWED_HOSTS == ["admin.example.com"]


def test_refuses_a_development_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ImproperlyConfigured, match="DJANGO_SECRET_KEY"):
        _import_prod(
            monkeypatch,
            DJANGO_SECRET_KEY="dev-insecure-change-me",
            DJANGO_ALLOWED_HOSTS="admin.example.com",
        )


def test_refuses_an_empty_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ImproperlyConfigured, match="DJANGO_SECRET_KEY"):
        _import_prod(
            monkeypatch,
            DJANGO_SECRET_KEY="",
            DJANGO_ALLOWED_HOSTS="admin.example.com",
        )


def test_refuses_empty_allowed_hosts(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ImproperlyConfigured, match="DJANGO_ALLOWED_HOSTS"):
        _import_prod(
            monkeypatch,
            DJANGO_ALLOWED_HOSTS="",
            **{"DJANGO_SECRET_KEY": _VALID_ENV["DJANGO_SECRET_KEY"]},
        )


class TestEmail:
    """A reset link that cannot be delivered is an unrecoverable account."""

    def test_refuses_a_missing_smtp_host(self, monkeypatch: pytest.MonkeyPatch) -> None:
        with pytest.raises(ImproperlyConfigured, match="EMAIL_HOST"):
            _import_prod(monkeypatch, **{**_VALID_ENV, "EMAIL_HOST": ""})

    def test_refuses_a_missing_from_address(self, monkeypatch: pytest.MonkeyPatch) -> None:
        with pytest.raises(ImproperlyConfigured, match="DEFAULT_FROM_EMAIL"):
            _import_prod(monkeypatch, **{**_VALID_ENV, "DEFAULT_FROM_EMAIL": ""})

    def test_sends_over_smtp_with_a_timeout(self, monkeypatch: pytest.MonkeyPatch) -> None:
        module = _import_prod(monkeypatch, **_VALID_ENV)

        assert module.EMAIL_BACKEND == "django.core.mail.backends.smtp.EmailBackend"
        # Without a timeout a hung SMTP host holds a worker open indefinitely.
        assert module.EMAIL_TIMEOUT == 10


class TestSecurityHeaders:
    def test_tls_is_enforced(self, monkeypatch: pytest.MonkeyPatch) -> None:
        module = _import_prod(monkeypatch, **_VALID_ENV)

        assert module.SECURE_SSL_REDIRECT is True
        assert module.SECURE_HSTS_SECONDS == 31_536_000
        assert module.SECURE_HSTS_INCLUDE_SUBDOMAINS is True

    def test_hsts_preload_is_declined(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Asserted as False on purpose, so nobody "fixes" it to True.

        The production host is a subdomain of a public suffix, which makes a
        preload submission inappropriate and practically irreversible. See the
        comment in prod.py and ADR-0009.
        """
        module = _import_prod(monkeypatch, **_VALID_ENV)

        assert module.SECURE_HSTS_PRELOAD is False

    def test_cookies_are_secure(self, monkeypatch: pytest.MonkeyPatch) -> None:
        module = _import_prod(monkeypatch, **_VALID_ENV)

        assert module.SESSION_COOKIE_SECURE is True
        assert module.CSRF_COOKIE_SECURE is True
        assert module.SESSION_COOKIE_HTTPONLY is True

    def test_email_verification_becomes_mandatory(self, monkeypatch: pytest.MonkeyPatch) -> None:
        module = _import_prod(monkeypatch, **_VALID_ENV)

        assert module.ACCOUNT_EMAIL_VERIFICATION == "mandatory"
