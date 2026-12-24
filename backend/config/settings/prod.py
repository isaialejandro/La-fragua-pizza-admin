"""Production settings. Single EC2 instance behind TLS (ADR-0006)."""

from django.core.exceptions import ImproperlyConfigured

from .base import *
from .base import env

DEBUG = False

# Fail loudly rather than serve traffic with the development key.
SECRET_KEY = env("DJANGO_SECRET_KEY", default="")
if not SECRET_KEY or SECRET_KEY.startswith("dev-insecure"):
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set to a real secret in production.")

ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS")
if not ALLOWED_HOSTS:
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must be set in production.")


# ---------------------------------------------------------- security ----

SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31_536_000  # one year
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
# Deliberately False. The host is a subdomain of a public suffix
# (`duckdns.org` is on the Public Suffix List), so a preload submission is both
# inappropriate -- the entry would be held by whoever controls the suffix, not
# us -- and effectively permanent: removal from the preload list takes months
# to reach browsers, which would strand us if the hostname ever changes. HSTS
# itself still applies on every response; only the browser-shipped list is
# declined. Revisit if we move to a domain we own (ADR-0009).
SECURE_HSTS_PRELOAD = False
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True

# Email verification is mandatory once real accounts exist.
ACCOUNT_EMAIL_VERIFICATION = "mandatory"


# ------------------------------------------------------------- email ----
#
# A password-reset link that is never delivered is an account nobody can get
# back into, so this joins the secret key as a reason to refuse to boot
# rather than to fail quietly at the moment somebody needs it.

EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
EMAIL_HOST = env("EMAIL_HOST", default="")
EMAIL_PORT = env.int("EMAIL_PORT", default=587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
EMAIL_TIMEOUT = 10  # seconds: a hung SMTP host must not hold a worker open
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="")

if not EMAIL_HOST or not DEFAULT_FROM_EMAIL:
    raise ImproperlyConfigured(
        "EMAIL_HOST and DEFAULT_FROM_EMAIL must be set in production: "
        "without them a forgotten password cannot be reset."
    )
