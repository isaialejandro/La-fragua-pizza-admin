"""Business-date tests.

The 01:30 case is the whole reason this abstraction exists.
"""

from __future__ import annotations

import datetime as dt
import zoneinfo

import pytest
from django.test import override_settings
from django.utils import timezone

from apps.core.business_date import business_date_for, current_business_date

pytestmark = pytest.mark.unit

MX = zoneinfo.ZoneInfo("America/Mexico_City")


def _at(year: int, month: int, day: int, hour: int, minute: int = 0) -> dt.datetime:
    return dt.datetime(year, month, day, hour, minute, tzinfo=MX)


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        # Mid-service: the obvious case.
        (_at(2026, 12, 7, 20, 0), dt.date(2026, 12, 7)),
        # After midnight but before the 05:00 cutover: still last night's trade.
        (_at(2026, 12, 8, 1, 30), dt.date(2026, 12, 7)),
        (_at(2026, 12, 8, 4, 59), dt.date(2026, 12, 7)),
        # Exactly at the cutover: the new day has begun.
        (_at(2026, 12, 8, 5, 0), dt.date(2026, 12, 8)),
        (_at(2026, 12, 8, 5, 1), dt.date(2026, 12, 8)),
        # Opening time.
        (_at(2026, 12, 8, 11, 0), dt.date(2026, 12, 8)),
    ],
)
def test_cutover_at_five(moment: dt.datetime, expected: dt.date) -> None:
    assert business_date_for(moment, cutover_hour=5) == expected


def test_midnight_cutover_matches_the_calendar_day() -> None:
    assert business_date_for(_at(2026, 12, 8, 0, 1), cutover_hour=0) == dt.date(2026, 12, 8)
    assert business_date_for(_at(2026, 12, 7, 23, 59), cutover_hour=0) == dt.date(2026, 12, 7)


def test_a_naive_datetime_is_interpreted_not_rejected() -> None:
    naive = dt.datetime(2026, 12, 8, 1, 30)
    assert business_date_for(naive, cutover_hour=5) == dt.date(2026, 12, 7)


@override_settings(BUSINESS_DAY_CUTOVER_HOUR=5)
def test_falls_back_to_the_configured_cutover() -> None:
    assert business_date_for(_at(2026, 12, 8, 2, 0)) == dt.date(2026, 12, 7)


@override_settings(BUSINESS_DAY_CUTOVER_HOUR=5)
def test_current_business_date_uses_now() -> None:
    expected = business_date_for(timezone.now(), cutover_hour=5)
    assert current_business_date() == expected


@pytest.mark.parametrize("hour", [-1, 24, 99])
def test_rejects_an_impossible_cutover_hour(hour: int) -> None:
    with pytest.raises(ValueError, match=r"0\.\.23"):
        business_date_for(_at(2026, 12, 7, 12, 0), cutover_hour=hour)


def test_crosses_a_month_boundary_backwards() -> None:
    assert business_date_for(_at(2027, 1, 1, 2, 0), cutover_hour=5) == dt.date(2026, 12, 31)
