# ADR-0005: Migrations run as a discrete pre-deploy step, never in an entrypoint

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0

## Context

The convenient place to run `migrate` is a container entrypoint: the app
migrates itself on start and there is nothing to orchestrate.

This is safe with exactly one replica and corrupts migration history the first
time it runs with two.

**Django has no advisory lock around migrations.** The executor was searched for
`lock`, `advisory`, `pg_advisory` and `select_for_update`; none of them occur,
and `django_migrations` has no guard against concurrent writers. Two containers
starting together can both decide a migration is unapplied and both apply it.

An initContainer does not help — it runs per pod.

## Decision

Migrations are a **discrete step in the deploy pipeline**:

```
build → push → migration-lint → migrate (one-shot) → update service → health-gate
```

The production image's `CMD` is gunicorn only. It does not migrate. That is
stated in a comment in the Dockerfile so nobody adds it back for convenience.

Supporting rules:

- **Expand/contract.** A schema change and the code that depends on it are
  separate deploys.
- **A Python `default=` does not create a database default — only `db_default`
  does** (Django 5.0+). A new column that old, still-running code inserts
  around must be `null=True` *or* carry `db_default`. This is easy to get
  wrong because `default=` looks like it should work.
- `AddIndexConcurrently` with `atomic = False`.
- `AddConstraintNotValid`, then `ValidateConstraint` **in a separate
  migration**.
- Never combine a schema change and `RunPython` in one migration — PostgreSQL
  refuses with "cannot ALTER TABLE because it has pending trigger events".
- Backfills must be idempotent: rows created between the `AddField` and the
  `RunPython` would otherwise be overwritten.
- **`lock_timeout` strictly smaller than `statement_timeout`**, or it never
  fires. Set per session, never in `postgresql.conf`. Plus
  `idle_in_transaction_session_timeout`. The application sets 5 s / 30 s / 60 s;
  the migration step overrides these with its own `PGOPTIONS`, because a long
  migration legitimately needs more time than a web request.
- CI runs `makemigrations --check`, `migrate --check` and
  **django-migration-linter 7.0.0** as a required check, scoped to our own apps
  with `--include-apps core accounts catalog` — third-party migrations are not
  ours to fix.

On ECS, a **pause lifecycle hook at `PRE_SCALE_UP`** would let the GitHub
Actions workflow run the migration with its own OIDC credentials and visible
logs, then call `ContinueServiceDeployment` — no Lambda required. Not needed at
path A, recorded for when it is.

## Consequences

**Good.** Migration history cannot be corrupted by concurrency. Migration logs
are in the deploy run, not scattered across container starts. A failed
migration stops the deploy before any new code serves traffic.

**Bad.** Local development loses `docker compose up` as a one-command path — it
is `make setup` once, then `make migrate` after pulling schema changes. The
Makefile exists partly to absorb this.

**Be honest about this one.** At one replica, "rolling upgrade" is meaningless:
it is a replacement with roughly 20–40 s of downtime. Two tasks would buy real
zero-downtime for about $14/month more. The dangerous state is believing you
have zero-downtime when you do not.

## Alternatives rejected

- **`migrate` in the entrypoint.** Works until it does not, and the failure is
  a corrupted `django_migrations` table.
- **An initContainer.** Per-pod, so it has the same race.
- **`django-pg-zero-downtime-migrations`.** A database-backend swap that runs
  migrations *without transactions*, trading a long lock for a possibly
  half-applied migration. Reconsider only under measured lock pressure.

## Implemented by

- `backend/Dockerfile` — the prod `CMD`, and the comment explaining the absence
- `config/settings/base.py` — the three timeouts
- `.github/workflows/ci.yml` — the migration checks and the linter
