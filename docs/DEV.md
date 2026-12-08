# Dev mode — reviewing changes live

## Start it

```bash
make dev
```

Starts Postgres + Django in Docker and the Vite dev server on your host.

| | |
|---|---|
| **App** | http://localhost:5173 |
| **Admin** | http://localhost:8000/admin/ |
| **API docs** | http://localhost:8000/api/v1/docs/ |

Stop with `Ctrl+C`, then `make down`. First time only: `make setup && make superuser`.

---

## You do **not** rebuild on every change

Worth being precise about, because rebuilding every time turns a 1-second loop
into a 90-second one.

`docker-compose.yml` bind-mounts `./backend` into the container and `runserver`
watches those files. Vite does the same on the host. So:

| You changed | What to do | How long |
|---|---|---|
| Any `.py` file | **Nothing.** Django reloads; refresh the browser. | ~1s |
| Any `.ts` / `.tsx` / `.css` | **Nothing.** Vite hot-reloads, state preserved. | instant |
| A model | `make migrate` | ~5s |
| `requirements*.txt` | `make down && docker compose build web && make dev` | ~60s |
| `backend/Dockerfile` | same as above | ~90s |
| `docker-compose.yml` | `make down && make dev` | ~10s |
| `frontend/package.json` | `make fe-install`, restart `make dev` | ~20s |

If a backend change seems not to apply, read the logs before rebuilding — a
syntax error stops the reloader and the old process keeps serving:

```bash
make logs
```

---

## The loop

```bash
# 1. make the change — the app updates by itself

# 2. if models changed
make migrate

# 3. if the API changed, regenerate the contract AND the typed client
make api-client

# 4. look at it in the browser

# 5. before committing
make check-all
```

**Step 3 is not optional when the API changes.** The TypeScript client is
generated from `backend/schema.yml`; skip it and the frontend is typed against
yesterday's API while still compiling. CI catches the drift, but you'd rather
find out now (ADR-0008).

---

## Checking things quickly

```bash
make test-fast          # backend unit tests, no database, ~1s
make test               # full backend suite + coverage (floor 98%)
make fe-test            # frontend tests + coverage
make check-all          # everything CI runs, both halves

make shell              # Django shell
make psql               # Postgres prompt
make logs               # tail web logs
```

Narrow it while iterating:

```bash
docker compose run --rm web pytest apps/catalog -q
docker compose run --rm web pytest -k "base_unit" -q
cd frontend && npx vitest --watch
```

---

## Seeing real data in the UI

The app needs a signed-in user holding `catalog.view_catalog`, or every request
is correctly refused with `403 permission_denied`.

```bash
make superuser    # a superuser holds every permission
```

Sign in at http://localhost:8000/admin/, then open http://localhost:5173 — the
session cookie is shared because Vite proxies `/api` to Django, keeping both on
one origin.

Add ingredients under **Admin → Catalog → Ingredients**. Your local database
already has four demo ingredients and a `demo@example.com` user left over from
the Slice 0 verification run.

---

## When something looks wrong

```bash
curl -s localhost:8000/readyz/        # is the DB reachable?
make logs                             # tracebacks, one JSON line each
```

Every response carries a correlation id — in the `X-Correlation-ID` header and
in `meta.correlation_id`. The UI shows it on an error. Grep for it:

```bash
docker compose logs web | grep '<correlation-id>'
```

That ties what you saw on screen to the exact server-side log line.

### Reset

```bash
make reset        # destroys the local database, re-migrates, re-seeds roles
```

---

## Two gotchas

- **Postgres 18 volume path.** The image wants a single mount at
  `/var/lib/postgresql`, not `.../data`. Already correct in compose — don't
  "fix" it back, the container refuses to start.
- **`frontend/eslint.config.js` is excluded from lint**, because a
  `config-protection` hook blocks editing it and so the standard
  `disableTypeChecked` override for plain-JS configs can't be added. Everything
  under `src/` lints normally.
