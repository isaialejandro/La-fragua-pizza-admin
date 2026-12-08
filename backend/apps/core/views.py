"""Health endpoints.

Two of them, because they answer different questions and the deploy depends on
the difference:

``/healthz/``
    Is the process alive? No dependency checks. A restart loop caused by a
    liveness probe that pings the database is a self-inflicted outage.
``/readyz/``
    Can it serve traffic? Checks the database. The deploy health gate uses
    this one.
"""

from __future__ import annotations

import logging

from django.db import connection
from django.http import HttpRequest, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

logger = logging.getLogger(__name__)

__all__ = ["healthz", "readyz"]


@require_GET
@never_cache
def healthz(_request: HttpRequest) -> JsonResponse:
    """Liveness. Deliberately checks nothing external."""
    return JsonResponse({"status": "ok"})


@require_GET
@never_cache
def readyz(_request: HttpRequest) -> JsonResponse:
    """Readiness. Verifies the database answers."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception:
        logger.exception("health.database_unreachable")
        return JsonResponse(
            {"status": "unavailable", "checks": {"database": "fail"}},
            status=503,
        )

    return JsonResponse({"status": "ok", "checks": {"database": "ok"}})
