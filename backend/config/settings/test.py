"""Test settings.

Kept as close to production as is practical: same database engine, same
migrations. Only speed-only concessions are made.
"""

from .base import *
from .base import LOGGING, STORAGES

DEBUG = False

# Deliberately not a secret: this module is only ever loaded by pytest, and a
# fixed key keeps signed-cookie assertions reproducible.
SECRET_KEY = "test-only-key-not-a-secret"  # noqa: S105  # nosec B105

ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]

# Fast, deterministic hashing. Never reachable outside tests.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

# The manifest storage production uses resolves every {% static %} against
# staticfiles.json, which only exists after collectstatic -- so rendering any
# admin template in a test raises "Missing staticfiles manifest entry". Plain
# storage here. What production's manifest actually needs to be right is that
# collectstatic ran, and the image build is where that is asserted.
STORAGES = {
    **STORAGES,
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}

# Keep test output readable: warnings and above only.
LOGGING = {
    **LOGGING,
    "root": {**LOGGING["root"], "level": "WARNING"},
    "loggers": {name: {**cfg, "level": "WARNING"} for name, cfg in LOGGING["loggers"].items()},
}
