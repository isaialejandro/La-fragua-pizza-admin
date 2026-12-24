"""Local development settings."""

from .base import *
from .base import INSTALLED_APPS, LOGGING, REST_FRAMEWORK, env

DEBUG = env.bool("DJANGO_DEBUG", default=True)

ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]", "web"]

EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

# Dev-only tooling. django-migration-linter lives in requirements-dev.txt, so
# it must not appear in base INSTALLED_APPS -- the production image would fail
# to boot on an import it does not have.
INSTALLED_APPS = [*INSTALLED_APPS, "django_migration_linter"]

# The browsable API is a useful local affordance; production stays JSON-only.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
}

# Readable logs beat parseable ones at a terminal.
LOGGING = {
    **LOGGING,
    "handlers": {
        **LOGGING["handlers"],
        "console": {**LOGGING["handlers"]["console"], "formatter": "console"},
    },
}
