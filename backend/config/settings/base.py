"""Settings shared by every environment.

Environment-specific modules (``local``, ``prod``, ``test``) import everything
from here and override. Nothing in this file may depend on DEBUG.
"""

from pathlib import Path

import environ

# backend/config/settings/base.py -> backend/
BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env()

# Read .env when present. In containers the values arrive as real env vars, so
# a missing file is not an error.
_env_file = BASE_DIR.parent / ".env"
if _env_file.exists():
    env.read_env(str(_env_file))


# ---------------------------------------------------------------- core ----

SECRET_KEY = env("DJANGO_SECRET_KEY", default="dev-insecure-change-me")
DEBUG = env.bool("DJANGO_DEBUG", default=False)
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# Phase 0: client-minted UUID primary keys are declared per-model on anything
# created offline (see apps.core.models.UuidPrimaryKeyModel). Reference and
# configuration tables keep BigAutoField.
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"

SITE_ID = 1

# Where the Django admin is mounted. Deployed environments read a long random
# value from SSM; locally the default keeps the familiar URL. Obscurity only
# -- the gate is is_superuser (apps.core.admin_site). Normalised to exactly
# one trailing slash and no leading one, because the URL conf needs that shape
# and the value is typed by a person.
DJANGO_ADMIN_PATH = env("DJANGO_ADMIN_PATH", default="admin").strip("/") + "/"


# ------------------------------------------------------------ installed ----

INSTALLED_APPS = [
    # modeltranslation must precede django.contrib.admin so its admin
    # integration can wrap ModelAdmin classes.
    "modeltranslation",
    # unfold must precede django.contrib.admin so it can override templates.
    # BasicAppConfig, not plain "unfold": unfold's default AppConfig replaces
    # admin.site in ready() with its own instance, which would silently throw
    # away the superuser-only site below. The basic config leaves the site
    # alone and SuperuserOnlyAdminSite inherits UnfoldAdminSite instead.
    "unfold.apps.BasicAppConfig",
    "unfold.contrib.filters",
    "unfold.contrib.forms",
    # Not "django.contrib.admin": this AppConfig swaps in the superuser-only
    # site, so every @admin.register in the project lands on the guarded one
    # (apps.core.admin_site, ADR-0010).
    "apps.core.admin_site.LaFraguaAdminConfig",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.sites",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    # Third party
    "rest_framework",
    "drf_spectacular",
    "corsheaders",
    "django_filters",
    "allauth",
    "allauth.account",
    "allauth.headless",
    "procrastinate.contrib.django",
    # Local
    "apps.core",
    "apps.accounts",
    "apps.catalog",
    "apps.inventory",
    "apps.sales",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    # Assigns a correlation id to every request and binds it to the log record.
    "apps.core.middleware.CorrelationIdMiddleware",
    # allauth requires this after AuthenticationMiddleware.
    "allauth.account.middleware.AccountMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "django.template.context_processors.i18n",
            ],
        },
    },
]


# ------------------------------------------------------------ database ----

# lock_timeout MUST be strictly smaller than statement_timeout or it never
# fires. Set per session here, never in postgresql.conf. The pre-deploy
# migration step overrides these with its own PGOPTIONS, because a long
# migration legitimately needs more than a web request does (see ADR-0005).
_STATEMENT_TIMEOUT_MS = 30_000
_LOCK_TIMEOUT_MS = 5_000
_IDLE_IN_TXN_TIMEOUT_MS = 60_000

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("POSTGRES_DB", default="lafragua"),
        "USER": env("POSTGRES_USER", default="lafragua"),
        "PASSWORD": env("POSTGRES_PASSWORD", default="lafragua_dev"),
        "HOST": env("POSTGRES_HOST", default="localhost"),
        "PORT": env.int("POSTGRES_PORT", default=5432),
        "ATOMIC_REQUESTS": False,
        "CONN_MAX_AGE": 60,
        "CONN_HEALTH_CHECKS": True,
        "OPTIONS": {
            "options": (
                f"-c statement_timeout={_STATEMENT_TIMEOUT_MS}"
                f" -c lock_timeout={_LOCK_TIMEOUT_MS}"
                f" -c idle_in_transaction_session_timeout={_IDLE_IN_TXN_TIMEOUT_MS}"
            ),
        },
    }
}

# Sessions and cache in the database. Procrastinate keeps the task queue in
# Postgres too, so there is nothing left for Redis to do (ADR-0004).
SESSION_ENGINE = "django.contrib.sessions.backends.db"

# Not LocMemCache: gunicorn runs three workers, and local memory gives each of
# them its own copy. allauth's login lockout counts failures in this cache, so
# per-worker memory made the limit roughly three times looser than configured
# -- and which worker you hit is luck. The table is created by a migration.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "django_cache",
    }
}


# -------------------------------------------------------------- auth ----

AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 10},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# The username is what the login form asks for. Email is accepted too:
# it costs one set member, and somebody who has always typed their address
# is not locked out by a change of convention. Both resolve to one account,
# because both columns are unique.
ACCOUNT_LOGIN_METHODS = {"username", "email"}

# Email is starred as well as username: an account with no address cannot be
# sent a reset link, and an unrecoverable account is a support call with no
# answer. `UserManager.create_user` refuses one too, so the rule holds for
# `createsuperuser` and for code paths that never see this form.
ACCOUNT_SIGNUP_FIELDS = ["username*", "email*", "password1*", "password2*"]
ACCOUNT_EMAIL_VERIFICATION = "optional"
ACCOUNT_UNIQUE_EMAIL = True

ACCOUNT_USER_MODEL_USERNAME_FIELD = "username"
ACCOUNT_USER_MODEL_EMAIL_FIELD = "email"
# Same character set the model validator enforces, so the refusal reads the
# same whether it came from allauth's form or from a direct `create_user`.
ACCOUNT_USERNAME_VALIDATORS = "apps.accounts.models.USERNAME_VALIDATORS"
ACCOUNT_PRESERVE_USERNAME_CASING = False

# -- password reset --------------------------------------------------
#
# 15 minutes. Django's own setting, which allauth's token generator honours;
# there is no second knob to keep in step.
PASSWORD_RESET_TIMEOUT = 900

# The link in the email has to land in the SPA, not on an allauth page --
# HEADLESS_ONLY means those pages are not mounted at all.
# nosec comments: bandit's B105 matches any string assigned under a key
# containing "password" and reads these as credentials. They are a URL
# template and three rate-limit rules.
HEADLESS_FRONTEND_URLS = {
    "account_reset_password_from_key": "/reset-password/{key}",  # nosec B105
}

# Asked to reset a password for an address that holds no account, allauth's
# default is to mail that address "you have no account, sign up here". There
# is no signup here -- staff accounts are created by an owner -- so the mail
# would advertise a page that does not exist, to somebody who never asked,
# and it makes the form a way to post mail to strangers. Off: an unknown
# address gets the same HTTP answer as a known one and no mail at all, which
# is also what keeps the form from reporting who has an account.
ACCOUNT_EMAIL_UNKNOWN_ACCOUNTS = False

# Overridden with a real address in production, where it is mandatory.
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="La Fragua <no-reply@localhost>")

# A reset form with no limit is an email cannon pointed at whoever owns the
# address. Capped per address and per caller; the login limit is allauth's
# own default, restated here so the three live together.
ACCOUNT_RATE_LIMITS = {
    "reset_password": "3/m/ip,5/h/key",  # nosec B105
    "reset_password_from_key": "10/m/ip",  # nosec B105
    "login_failed": "5/5m/ip,5/5m/key",
}

# Session cookies, not JWT: HttpOnly beats a token in localStorage and
# revocation is immediate (simplejwt was dropped, see plan section 2).
#
# HEADLESS_ONLY: the SPA is the only client, so allauth's server-rendered
# pages are not mounted. With it False, allauth reverses URL names like
# `account_inactive` that do not exist here, and a deactivated user's login
# attempt raises NoReverseMatch instead of being refused.
HEADLESS_ONLY = True


# ------------------------------------------------------------- i18n ----

LANGUAGE_CODE = env("DJANGO_LANGUAGE_CODE", default="es-mx")
TIME_ZONE = env("DJANGO_TIME_ZONE", default="America/Mexico_City")
USE_I18N = True
USE_TZ = True

# Two content languages, fixed. A third would require a migration -- that is
# the accepted cost of django-modeltranslation's real-column approach (ADR-0003).
LANGUAGES = [
    ("es", "Espanol"),
    ("en", "English"),
]
LOCALE_PATHS = [BASE_DIR / "locale"]

# LANGUAGE_CODE is a regional variant (es-mx) that is not itself in LANGUAGES,
# so modeltranslation's default must be stated explicitly.
MODELTRANSLATION_DEFAULT_LANGUAGE = "es"
MODELTRANSLATION_LANGUAGES = ("es", "en")
MODELTRANSLATION_FALLBACK_LANGUAGES = ("es", "en")


# ------------------------------------------------------------ static ----

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "mediafiles"

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}


# --------------------------------------------------------------- api ----

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    # Deny by default. Every endpoint states its own permission explicitly.
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "apps.core.api.schema.EnvelopeAutoSchema",
    "DEFAULT_PAGINATION_CLASS": "apps.core.api.pagination.DefaultPagination",
    # Declared once here rather than per viewset: every list endpoint gets the
    # same three controls, and a viewset opts in by naming its
    # `filterset_fields`, `search_fields` or `ordering_fields`. A viewset that
    # names none is unfiltered, which is the safe default.
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "PAGE_SIZE": 50,
    "EXCEPTION_HANDLER": "apps.core.api.exceptions.exception_handler",
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
}

SPECTACULAR_SETTINGS = {
    # Two fields take the same entry units; name the shared enum once.
    "ENUM_NAME_OVERRIDES": {
        "UnitEnum": "apps.core.units.ENTRY_UNIT_CHOICES",
        "CostLineKindEnum": "apps.sales.models.CostLine.Kind",
        "MenuOptionKindEnum": "apps.sales.models.MenuOption.Kind",
        "ParameterSourceEnum": "apps.sales.models.ParameterValue.Source",
    },
    "TITLE": "La Fragua Pizza Admin API",
    "DESCRIPTION": "Inventory, recipes, production and sales for a single pizzeria.",
    "VERSION": "0.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "SCHEMA_PATH_PREFIX": "/api/v1",
    # The generated TypeScript client is built from this contract.
    "SORT_OPERATIONS": True,
}

CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=[env("FRONTEND_ORIGIN", default="http://localhost:5173")],
)
CORS_ALLOW_CREDENTIALS = True

CSRF_TRUSTED_ORIGINS = env.list(
    "CSRF_TRUSTED_ORIGINS",
    default=[env("FRONTEND_ORIGIN", default="http://localhost:5173")],
)


# ---------------------------------------------------------- business ----

# A restaurant day is not a calendar day. Operational rows carry an explicit
# business_date; this is the hour (local time) at which it rolls over.
# Overridable at runtime through the Setting singleton.
BUSINESS_DAY_CUTOVER_HOUR = env.int("BUSINESS_DAY_CUTOVER_HOUR", default=5)

# Idempotency-Key records older than this are prunable; the window must exceed
# the longest plausible offline stretch for a device.
IDEMPOTENCY_RETENTION_DAYS = env.int("IDEMPOTENCY_RETENTION_DAYS", default=30)


# ----------------------------------------------------------- logging ----

LOG_LEVEL = env("DJANGO_LOG_LEVEL", default="INFO")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "correlation_id": {
            "()": "apps.core.logging.CorrelationIdFilter",
        },
    },
    "formatters": {
        "json": {
            "()": "apps.core.logging.JsonFormatter",
        },
        "console": {
            "format": "%(asctime)s %(levelname)-8s %(name)s [%(correlation_id)s] %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "json",
            "filters": ["correlation_id"],
        },
    },
    "root": {
        "handlers": ["console"],
        "level": LOG_LEVEL,
    },
    "loggers": {
        "django": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
        "django.db.backends": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
        "apps": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
    },
}


# ---------------------------------------------------------- security ----
# Hardened in prod.py. Defaults here are the safe-everywhere subset.

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False  # the SPA must read it to echo the header
CSRF_COOKIE_SAMESITE = "Lax"
