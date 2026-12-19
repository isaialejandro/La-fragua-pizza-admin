# Dev mode — reviewing changes live

## Start it

```bash
make dev
```

Three containers: Postgres, Django, and the Vite dev server. Logs from all of
them stream into the terminal.

| | |
|---|---|
| **App** | http://localhost:5173 |
| **Admin** | http://localhost:8000/admin/ |
| **API docs** | http://localhost:8000/api/v1/docs/ |

Stop with `Ctrl+C`, then `make down`.

**First time:** `make setup && make superuser`. `setup` ends by starting all
three containers in the background, so the app is running before you ever type
`make dev` — if you only see Postgres, you are on an older Makefile.

`make up` does the same in the background; `make logs` and `make fe-logs` tail
the backend and frontend separately.

Start at **:5173**, not :8000. The app is at 5173 and Vite proxies `/api`,
`/admin` and `/static` through to Django, which is what keeps the browser on a
single origin and the session cookie working. :8000 serves the admin and the
API, but not the app.

---

## You do **not** rebuild on every change

Worth being precise about, because rebuilding every time turns a 1-second loop
into a 90-second one.

`docker-compose.yml` bind-mounts `./backend` and `./frontend` into their
containers; `runserver` and Vite watch those files from the inside. macOS does
not deliver filesystem events across the mount, so Vite is configured to poll
(`VITE_USE_POLLING` in compose) — without it hot reload goes quiet with no
error at all. So:

| You changed | What to do | How long |
|---|---|---|
| Any `.py` file | **Nothing.** Django reloads; refresh the browser. | ~1s |
| Any `.ts` / `.tsx` / `.css` | **Nothing.** Vite hot-reloads, state preserved. | ~1s |
| A model | `make migrate` | ~5s |
| `requirements*.txt` | `make down && docker compose build web && make dev` | ~60s |
| `backend/Dockerfile` | same as above | ~90s |
| `frontend/Dockerfile` | `docker compose build frontend && make dev` | ~20s |
| `docker-compose.yml` | `make down && make dev` | ~10s |
| `frontend/package.json` | `make fe-deps` **and** `make fe-install` | ~15s |

If a backend change seems not to apply, read the logs before rebuilding — a
syntax error stops the reloader and the old process keeps serving:

```bash
make logs       # Django
make fe-logs    # Vite: every hot update prints a line
```

### Why `package.json` needs two commands

There are two `node_modules` trees, on purpose:

- the **container's**, on a named volume, runs the dev server — Linux binaries,
  so the app comes up with one command and needs no Node on your machine;
- the **host's**, in `frontend/node_modules`, runs lint, typecheck, tests and
  `make api-client` — these run constantly and in CI, where a container
  round-trip per invocation is latency for nothing.

`make fe-deps` updates the first, `make fe-install` the second. Rebuilding the
image alone does **not** update the container's tree: a named volume is only
seeded the first time, which is the usual way this bites people.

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

Sign in at **http://localhost:5173/login** — the app has its own login screen
now; you no longer sign in through the Django admin (ADR-0010). The session
cookie works in both places either way, because Vite proxies `/api` and
`/_allauth` to Django and keeps everything on one origin.

Add ingredients under **Admin → Catalog → Ingredients**: the app's list is
still read-only until the catalog retrofit lands. Your local database already
has four demo ingredients and a `demo@example.com` user left over from the
Slice 0 verification run.

**[docs/frontend/](frontend/README.md)** is the guide to the app itself — what
each screen does, how the shell behaves, and a spec per module.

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

## Gotchas

- **Postgres 18 volume path.** The image wants a single mount at
  `/var/lib/postgresql`, not `.../data`. Already correct in compose — don't
  "fix" it back, the container refuses to start.
- **`Ctrl+C` is not enough if you ever ran the dev server on the host.** A
  stray host `vite` keeps port 5173 and the container then refuses to start
  with `address already in use`. Find it with `lsof -nP -iTCP:5173 -sTCP:LISTEN`
  and stop that process, or set `FRONTEND_PORT` in `.env` to something else.
- **`frontend/eslint.config.js` is excluded from lint**, because a
  `config-protection` hook blocks editing it and so the standard
  `disableTypeChecked` override for plain-JS configs can't be added. Everything
  under `src/` lints normally.
