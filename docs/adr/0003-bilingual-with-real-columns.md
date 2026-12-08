# ADR-0003: Bilingual content via real columns (django-modeltranslation)

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0

## Context

Ingredient and category names need Spanish and English. The business runs in
Spanish; English is secondary.

Two mature packages, both BSD-3, both free:

- **django-modeltranslation 0.20.6** adds one real column per field per
  language: `name_es`, `name_en`.
- **django-modeltrans 0.10.2** stores all translations in a single Postgres
  JSONB column and exposes virtual fields.

The plan flagged a compatibility risk: modeltranslation's PyPI classifiers
carry no per-Django-version entries, which left its Django 6.1.4 support
unverified and **gated the entire schema**.

That gate is now cleared. Its CI matrix runs Django `5.2 / 6.0 / 6.1` against
Postgres, MySQL and SQLite. The missing classifiers were a documentation gap,
not a compatibility one. (django-modeltrans does declare `Framework :: Django ::
6.1` explicitly, so both were viable.)

## Decision

**django-modeltranslation 0.20.6**, with two fixed languages: `es` and `en`.

`LANGUAGE_CODE` is `es-mx` — a regional variant not itself in `LANGUAGES` — so
`MODELTRANSLATION_DEFAULT_LANGUAGE` is stated explicitly as `es` rather than
left to inference.

Translated fields are declared in `apps/<app>/translation.py` with
`required_languages = ("es",)`: Spanish is mandatory, English optional, and
English falls back to Spanish when absent.

## Rationale

Real columns keep everything downstream ordinary SQL:

- `ORDER BY name_es` uses a plain B-tree index.
- A unique constraint on a translated field is a normal unique constraint.
- `filter(name_es__icontains=...)` needs no JSONB operators, and
  `pg_trgm` similarity works directly on the column — which matters, because
  the Slice 6 receipt matcher runs trigram and abbreviation scoring against
  exactly these names.

modeltranslation is also the older and far more widely deployed of the two,
which for a system that will run unattended between seasons is worth more than
schema elegance.

## Consequences

**Good.** Indexes, constraints and ordering are unremarkable. The admin gets
tabbed translation widgets for free. The Slice 6 matcher can index the Spanish
name directly.

**Bad.** Adding a third language is a migration that adds a column to every
translated model. With es/en fixed, this is an accepted cost — and it was the
explicit condition for preferring modeltranslation over modeltrans.

**Watch out.** modeltranslation rewrites model classes at app-load time, so
`name_es` and `name_en` are invisible to static analysis. django-stubs cannot
resolve the default manager on an affected model either; both are suppressed
narrowly in `pyproject.toml` with that reason stated.

Note also that modeltranslation 0.20.0 contained a breaking change which
recreates unique indexes. Irrelevant here — the project starts with no data.

## Alternatives rejected

- **django-modeltrans** — a single JSONB column, no migration per language.
  Genuinely nicer schema, and the right pick if a third language were likely.
  Costs JSONB query syntax everywhere and a smaller user base.
- **Two rows per entity with a language column** — duplicates every non-text
  field and makes every query a join.
- **Translating in the frontend only** — ingredient names are user data, not
  interface strings. They cannot live in a `.po` file.

## Implemented by

- `config/settings/base.py` — `LANGUAGES`, `MODELTRANSLATION_*`
- `apps/catalog/translation.py`
- `apps/catalog/tests/test_models.py::TestTranslations`
