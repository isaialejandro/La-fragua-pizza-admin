# ADR-0004: The task queue lives in Postgres (Procrastinate, not Celery)

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0

## Context

Background work is needed for receipt extraction (Slice 6), nightly rollups and
Telegram notifications. The reflex choice is Celery with Redis.

This is a seasonal business running on a single EC2 instance (ADR-0006). Every
additional always-on service is a thing to pay for, monitor, back up and bring
back after months of being dark.

## Decision

**Procrastinate 3.12.0**, which puts the job queue in Postgres tables.

No Redis. No Valkey. No separate broker of any kind.

Consequently:

- Cache → `LocMemCache`
- Sessions → database
- Throttling → local-memory cache

which leaves nothing for Redis to do.

Django runs on **WSGI** with gunicorn. The Telegram bot (Slice 6) runs as a
separate async process in the same image, because Django's ORM is async-unsafe
and its own documentation states that "transactions do not yet work in async
mode". The purchase write will therefore be a synchronous function owning its
own `transaction.atomic()`, wrapped in
`sync_to_async(..., thread_sensitive=True)`. Setting
`DJANGO_ALLOW_ASYNC_UNSAFE=1` is a red flag, not a pattern.

Scheduled jobs use plain `cron` (a systemd timer on the instance), not a
Celery-beat equivalent.

## Rationale

The decisive property is **transactional enqueue**. Because the queue is a
Postgres table, a job enqueued inside the same transaction as the business
write either both commit or neither does. With Celery and Redis, the enqueue
happens outside the database transaction, which produces two classic bugs: a
job that fires for a row that was rolled back, and a committed row whose job
was never enqueued because the broker was briefly unreachable.

For receipt intake this matters directly — a `ReceiptDocument` row and its
extraction job must not be able to disagree about whether they exist.

## Consequences

**Good.** One stateful service to run, back up and restore. Jobs are visible
with `SELECT`. A seasonal restart brings back the queue with the database. Cost
is zero marginal.

**Bad.** Queue throughput is bounded by Postgres. At a handful of receipts a day
and a few scheduled jobs, the headroom is several orders of magnitude.

**Also.** Job tables share the database's connection limits and vacuum
behaviour. Procrastinate ships a `delete_finished_jobs` migration path, and
retention must actually be configured rather than assumed.

## Alternatives rejected

- **Celery + Redis.** The default answer. Adds a service, loses transactional
  enqueue. If a broker were ever genuinely needed, note that Redis 8 is AGPLv3
  — **Valkey** (BSD-3) would be the pick.
- **Django Channels** for realtime. Its README states maintainers "can only
  dedicate guaranteed time to fixing security holes", its last release was
  November 2025, it carries no Django 6.1 classifier, and `channels-redis`
  drags Redis back in. Polling with TanStack Query at `refetchInterval: 5000`
  is roughly one request per second in total; SSE via `StreamingHttpResponse`
  is the escalation path if measurement ever justifies it.
- **`django-tasks` / the new core task framework.** Promising, but Procrastinate
  is production-proven on Postgres today.

## Implemented by

- `config/settings/base.py` — `INSTALLED_APPS`, `CACHES`, `SESSION_ENGINE`
- `docker-compose.yml` — the `worker` service, behind an opt-in profile
