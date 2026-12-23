"""Apply a mutating request once, however many times it is sent.

The client sends ``Idempotency-Key``. The key row is written first, inside the
same transaction as the business write, so a twin request waits on the unique
constraint and then receives the stored answer. A request that fails rolls the
key back with everything else, and may be corrected and sent again.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from functools import partial
from typing import Any

from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError, transaction
from django.utils.translation import gettext as _
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, serializers
from rest_framework.request import Request
from rest_framework.response import Response

from apps.core.api.exceptions import KeyReused
from apps.core.models import IdempotencyKey

__all__ = ["IDEMPOTENCY_KEY", "IdempotentCreateMixin", "idempotent"]

_HEADER = "Idempotency-Key"
_MAX_KEY = 255

IDEMPOTENCY_KEY = OpenApiParameter(
    _HEADER,
    str,
    OpenApiParameter.HEADER,
    required=True,
    description="Unique per operation. Repeating it returns the first answer.",
)


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def idempotent(request: Request, handler: Callable[[], Response]) -> Response:
    """Run ``handler`` once for this user and key; replay its answer afterwards."""
    key = request.headers.get(_HEADER, "").strip()
    if not 0 < len(key) <= _MAX_KEY:
        raise serializers.ValidationError({"idempotency_key": _("Send an Idempotency-Key header.")})

    scope = {"device_id": f"user:{request.user.pk}", "key": key}
    sent = {
        "endpoint": request.path[:255],
        "request_fingerprint": _digest(json.dumps(request.data, sort_keys=True, default=str)),
    }
    with transaction.atomic():
        try:
            with transaction.atomic():
                record = IdempotencyKey.objects.create(
                    **scope, **sent, response_status=0, user_id=request.user.pk
                )
        except IntegrityError:
            record = IdempotencyKey.objects.get(**scope)
            if any(getattr(record, name) != value for name, value in sent.items()):
                raise KeyReused(_("This key was already used for a different request.")) from None
            return Response(record.response_body, status=record.response_status)

        response = handler()
        record.response_status = response.status_code
        record.response_body = json.loads(json.dumps(response.data, cls=DjangoJSONEncoder))
        record.save(update_fields=["response_status", "response_body"])
    return response


class IdempotentCreateMixin(mixins.CreateModelMixin):
    """``create`` that needs an Idempotency-Key."""

    @extend_schema(parameters=[IDEMPOTENCY_KEY])
    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return idempotent(request, partial(super().create, request, *args, **kwargs))
