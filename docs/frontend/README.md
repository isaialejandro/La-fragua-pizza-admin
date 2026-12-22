# The client app

How to run the React app and where each part of it is specified.
**[../USER-GUIDE.md](../USER-GUIDE.md) is what the app *does* once it is on
screen** — screens, roles, preferences, accessibility; this file is the
developer's index to the code behind it.

| | |
|---|---|
| **Where it lives** | `frontend/` |
| **Where it runs** | http://localhost:5173 — **not** :8000 ([why](../USER-GUIDE.md#1-where-things-live)) |
| **What it is** | The system of record. Data is entered here, not in Django admin ([ADR-0010](../adr/0010-react-app-is-the-system-of-record.md)) |
| **Who it is for** | The owner and a few workers, on a PC and a kitchen tablet. Spanish first |

## Module specifications

Each subdomain under `frontend/src/` has its own spec: what it owns, what it
exports, the rules that hold it together, and how to extend it without
breaking the others.

| Spec | Covers | Source |
|---|---|---|
| [routing.md](routing.md) | The route tree, the session gate, page shells | `src/app/`, `src/pages/` |
| [auth.md](auth.md) | Sign in, sign out, session state, permission checks | `src/auth/`, `src/api/auth.ts` |
| [api.md](api.md) | The generated client, the envelope, errors, query hooks | `src/api/` |
| [i18n.md](i18n.md) | Interface language, the message catalogue, where it is stored | `src/i18n/` |
| [shell.md](shell.md) | Sidebar, header, breadcrumbs, search, language switch, theme toggle, account menu | `src/shell/`, `src/app/routeMeta.ts` |
| [design-system.md](design-system.md) | Tokens, palette, contrast, type scale, touch targets, Mantine theme, icons, charts, page furniture | `src/styles/`, `src/theme.tsx`, `src/components/` |
| [state.md](state.md) | Server cache, URL-as-state, decimal formatting | `src/api/queries.ts`, `src/hooks/`, `src/lib/` |
| [testing.md](testing.md) | How frontend tests are written, MSW handlers, the gates | `src/test/`, `*.test.tsx` |

---

## Running it

### First time

```bash
make setup        # .env, build, migrate, seed roles, start everything
make superuser    # create your account
```

`setup` leaves Postgres, Django and Vite running in the background, so the app
is already up when those two commands finish. Open http://localhost:5173 and
sign in with the account you just made.

### Every time after that

```bash
make up           # background
make dev          # foreground, with logs from all three containers
```

Stop a foreground run with `Ctrl+C`, then `make down`.

### Running Vite on the host instead

Needs Node 22+. Useful when you want a faster watcher than polling gives you.

```bash
make fe-dev-host  # or: cd frontend && npm run dev
```

The backend must still be up (`make up`). Stop the containerised Vite first, or
port 5173 is already taken.

---

## Using it

Sign in at http://localhost:5173/login with the account `make superuser`
created; a superuser holds every permission. For anyone else, create the
account in Django admin and assign a role — a new user holds **no** permissions
and sees an empty navigation bar ([ADR-0007](../adr/0007-deny-by-default-permissions.md)).

Everything about the app from the user's side — the screens, what each column
means, how language and theme are stored, keyboard and screen-reader support,
roles, and what is not built yet — lives in
**[../USER-GUIDE.md](../USER-GUIDE.md)**. It is the only copy; do not restate it
here.

---

## Troubleshooting

User-visible symptoms — refusals, an empty nav, a message you can quote — are in
[../USER-GUIDE.md](../USER-GUIDE.md#9-when-something-looks-wrong). What follows
is what only a developer can act on.

| What you see | Why | What to do |
|---|---|---|
| The login screen flashes on every reload | Should not happen — the gate distinguishes *checking* from *refused*. If it does, `/me` is erroring rather than returning 403 | `make logs`, look for the `/api/v1/me/` line |
| "No se pudo conectar con el servidor" | Django is not running, or the proxy target is wrong | `make up`; check `curl -s localhost:8000/readyz/` |
| Hot reload goes quiet, no error | macOS does not deliver filesystem events across the bind mount | Confirm `VITE_USE_POLLING=true` is set for the frontend service |
| `address already in use` on 5173 | A stray host `vite` from an earlier session | `lsof -nP -iTCP:5173 -sTCP:LISTEN`, kill it — or set `FRONTEND_PORT` in `.env` |
| TypeScript compiles but the field is `undefined` at runtime | The generated client is stale | `make api-client` |
| A **Referencia** on screen and no idea what the server did | That is the correlation id | `docker compose logs web \| grep '<that-id>'` |

---

## Working on it

```bash
make fe-check     # format, lint (--max-warnings 0), tsc, tests with coverage
make fe-test      # tests only
make api-client   # regenerate the contract AND the typed client
cd frontend && npx vitest --watch
```

`make api-client` is not optional when the API changes. The TypeScript client
is generated from `backend/schema.yml`; skip it and the frontend is typed
against yesterday's API while still compiling
([ADR-0008](../adr/0008-contract-is-the-single-source-of-truth.md)).

Code changes need no rebuild — see [DEV.md](../DEV.md) for what does.
