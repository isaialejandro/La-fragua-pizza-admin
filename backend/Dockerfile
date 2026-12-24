# syntax=docker/dockerfile:1

# ---------- base ----------
FROM python:3.14-slim-trixie AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# libpq is not needed: psycopg[binary] ships its own. curl is for the healthcheck,
# gettext builds the translations.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl gettext \
    && rm -rf /var/lib/apt/lists/*

# ---------- dev ----------
FROM base AS dev

COPY requirements.txt requirements-dev.txt ./
RUN pip install -r requirements-dev.txt

COPY . .

RUN useradd --create-home --uid 1000 app \
    && mkdir -p /app/staticfiles \
    && chown -R app:app /app
USER app

CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

# ---------- prod ----------
FROM base AS prod

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY . .

# .po files are committed; the binary catalogues are built here.
RUN for po in locale/*/LC_MESSAGES/*.po; do msgfmt --check -o "${po%.po}.mo" "$po"; done

RUN useradd --create-home --uid 1000 app \
    && mkdir -p /app/staticfiles \
    && chown -R app:app /app
USER app

# NOTE: migrations are NOT run here. They are a discrete pre-deploy step --
# Django has no advisory lock around django_migrations, so an entrypoint
# migrate corrupts history the moment a second replica runs it. See ADR-0005.
CMD ["gunicorn", "config.wsgi:application", \
     "--bind", "0.0.0.0:8000", \
     "--workers", "3", \
     "--access-logfile", "-", \
     "--error-logfile", "-"]
