"""Logging tests.

The redaction assertions are security tests, not cosmetic ones: a log drain is
a copy of everything it ingests, and a token that reaches it has leaked.
"""

from __future__ import annotations

import datetime as dt
import json
import logging
import uuid
from decimal import Decimal

import pytest

from apps.core import correlation
from apps.core.logging import CorrelationIdFilter, JsonFormatter

pytestmark = pytest.mark.unit


def _record(msg: str = "test.event", **extra: object) -> logging.LogRecord:
    record = logging.LogRecord(
        name="apps.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg=msg,
        args=(),
        exc_info=None,
    )
    for key, value in extra.items():
        setattr(record, key, value)
    return record


class TestJsonFormatter:
    def test_emits_one_json_object(self) -> None:
        payload = json.loads(JsonFormatter().format(_record()))

        assert payload["event"] == "test.event"
        assert payload["level"] == "INFO"
        assert payload["logger"] == "apps.test"
        assert "ts" in payload
        assert "correlation_id" in payload

    def test_timestamp_is_iso_8601_utc(self) -> None:
        payload = json.loads(JsonFormatter().format(_record()))

        parsed = dt.datetime.fromisoformat(payload["ts"])
        assert parsed.tzinfo is not None

    def test_structured_extras_are_merged_in(self) -> None:
        payload = json.loads(
            JsonFormatter().format(_record(ingredient_id=42, delta_base="-250.000"))
        )

        assert payload["ingredient_id"] == 42
        assert payload["delta_base"] == "-250.000"

    @pytest.mark.parametrize(
        "field",
        ["password", "token", "secret", "api_key", "authorization", "cookie", "session_key"],
    )
    def test_sensitive_fields_are_redacted(self, field: str) -> None:
        payload = json.loads(JsonFormatter().format(_record(**{field: "s3cr3t-value"})))

        assert payload[field] == "[redacted]"
        assert "s3cr3t-value" not in json.dumps(payload)

    def test_redaction_is_case_insensitive(self) -> None:
        payload = json.loads(JsonFormatter().format(_record(Authorization="Bearer abc")))

        assert payload["Authorization"] == "[redacted]"

    def test_a_decimal_keeps_full_precision(self) -> None:
        """str(), never float() -- a float here would silently lose cents."""
        payload = json.loads(JsonFormatter().format(_record(cost=Decimal("0.0280"))))

        assert payload["cost"] == "0.0280"

    def test_a_uuid_and_a_date_are_serialised(self) -> None:
        identifier = uuid.uuid4()
        payload = json.loads(
            JsonFormatter().format(
                _record(correlation=identifier, business_date=dt.date(2026, 12, 7))
            )
        )

        assert payload["correlation"] == str(identifier)
        assert payload["business_date"] == "2026-12-07"

    def test_a_stack_trace_is_included_when_requested(self) -> None:
        import traceback

        record = _record("slow.path")
        record.stack_info = "".join(traceback.format_stack()[:2])

        payload = json.loads(JsonFormatter().format(record))

        assert "stack" in payload
        assert payload["stack"]

    def test_a_private_attribute_is_not_logged(self) -> None:
        """Internal bookkeeping on a record is not payload."""
        payload = json.loads(JsonFormatter().format(_record(_internal="hidden")))

        assert "_internal" not in payload

    def test_an_exception_is_included(self) -> None:
        try:
            raise ValueError("boom")
        except ValueError:
            import sys

            record = _record("failed")
            record.exc_info = sys.exc_info()

        payload = json.loads(JsonFormatter().format(record))

        assert "ValueError: boom" in payload["exception"]


class TestCorrelationIdFilter:
    def test_attaches_the_current_id(self) -> None:
        token = correlation.bind_correlation_id("abc-123")
        try:
            record = _record()
            assert CorrelationIdFilter().filter(record) is True
            assert record.correlation_id == "abc-123"  # type: ignore[attr-defined]
        finally:
            correlation.reset(token)

    def test_does_not_overwrite_an_existing_id(self) -> None:
        record = _record(correlation_id="already-set")

        CorrelationIdFilter().filter(record)

        assert record.correlation_id == "already-set"  # type: ignore[attr-defined]

    def test_defaults_outside_a_request(self) -> None:
        record = _record()
        CorrelationIdFilter().filter(record)

        assert record.correlation_id == "-"  # type: ignore[attr-defined]


class TestCorrelationContext:
    def test_new_id_is_a_uuid(self) -> None:
        uuid.UUID(correlation.new_correlation_id())

    def test_bind_and_reset_restores_the_previous_value(self) -> None:
        outer = correlation.bind_correlation_id("outer")
        try:
            inner = correlation.bind_correlation_id("inner")
            assert correlation.get_correlation_id() == "inner"
            correlation.reset(inner)
            assert correlation.get_correlation_id() == "outer"
        finally:
            correlation.reset(outer)
