"""The 0003 backfill, which has exactly one chance to run correctly.

Driven through a stub registry rather than a real migration run: the
interesting part is which username each address produces and what happens
when two addresses want the same one, and neither needs a database.
"""

from __future__ import annotations

import importlib
from typing import Any

import pytest

# The module name starts with a digit, so it cannot be imported with `import`.
_migration = importlib.import_module("apps.accounts.migrations.0003_user_username")
candidate = _migration._candidate
fill = _migration.fill_usernames

pytestmark = pytest.mark.unit


class FakeUser:
    def __init__(self, pk: int, email: str) -> None:
        self.pk = pk
        self.email = email
        self.username: str | None = None
        self.saved_fields: list[str] = []

    def save(self, update_fields: list[str]) -> None:
        self.saved_fields = list(update_fields)


class FakeQuerySet:
    def __init__(self, rows: list[FakeUser]) -> None:
        self._rows = rows

    def order_by(self, *_: str) -> FakeQuerySet:
        return self

    def iterator(self) -> Any:
        return iter(self._rows)


class FakeRegistry:
    def __init__(self, rows: list[FakeUser]) -> None:
        self._rows = rows

    def get_model(self, app_label: str, model_name: str) -> Any:
        assert (app_label, model_name) == ("accounts", "User")
        return type("Model", (), {"objects": FakeQuerySet(self._rows)})


class TestCandidate:
    def test_takes_the_local_part(self) -> None:
        assert candidate("ana@lafragua.mx", 1) == "ana"

    def test_lowercases(self) -> None:
        assert candidate("Ana.Ruiz@lafragua.mx", 1) == "ana.ruiz"

    def test_drops_characters_the_field_refuses(self) -> None:
        assert candidate("ana+pedidos@lafragua.mx", 1) == "anapedidos"

    def test_trims_leading_and_trailing_punctuation(self) -> None:
        assert candidate("-.ana.-@lafragua.mx", 1) == "ana"

    def test_an_address_with_no_usable_characters_falls_back_to_the_pk(self) -> None:
        """An empty username would fail the validator the column is about to get."""
        assert candidate("+++@lafragua.mx", 42) == "user42"

    def test_is_cut_to_fit_the_column(self) -> None:
        assert len(candidate("a" * 300 + "@lafragua.mx", 1)) == 140


class TestFill:
    def test_fills_every_row(self) -> None:
        rows = [FakeUser(1, "ana@lafragua.mx"), FakeUser(2, "beto@lafragua.mx")]

        fill(FakeRegistry(rows), None)

        assert [row.username for row in rows] == ["ana", "beto"]
        assert rows[0].saved_fields == ["username"]

    def test_a_collision_takes_a_numeric_suffix(self) -> None:
        """Two addresses can share a local part across different domains."""
        rows = [
            FakeUser(1, "ana@lafragua.mx"),
            FakeUser(2, "ana@gmail.com"),
            FakeUser(3, "ana@hotmail.com"),
        ]

        fill(FakeRegistry(rows), None)

        assert [row.username for row in rows] == ["ana", "ana2", "ana3"]

    def test_a_collision_across_casings_also_counts(self) -> None:
        """The constraint the migration ends with is case-insensitive."""
        rows = [FakeUser(1, "Ana@lafragua.mx"), FakeUser(2, "ana@gmail.com")]

        fill(FakeRegistry(rows), None)

        assert [row.username for row in rows] == ["ana", "ana2"]
