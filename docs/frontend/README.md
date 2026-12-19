# The client app

How to run the React app, how to use it, and where each part of it is
specified. This is the document that was missing: `README.md` is the project
at a glance and `docs/DEV.md` is the container workflow, but neither of them
tells you what the app *does* once it is on screen.

| | |
|---|---|
| **Where it lives** | `frontend/` |
| **Where it runs** | http://localhost:5173 — **not** :8000 |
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
| [shell.md](shell.md) | Header, navigation, language switch, theme toggle, account menu | `src/shell/` |
| [design-system.md](design-system.md) | Tokens, palette, contrast, type scale, touch targets, Mantine theme | `src/styles/`, `src/theme.ts`, `src/components/` |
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

### Why :5173 and never :8000

Vite proxies `/api`, `/_allauth`, `/admin` and `/static` through to Django, so
the browser stays on one origin and the session cookie works. Port 8000 serves
the API and the Django admin, but it does not serve the app. If you open
:8000 expecting the app, you get the admin.

### Running Vite on the host instead

Needs Node 22+. Useful when you want a faster watcher than polling gives you.

```bash
make fe-dev-host  # or: cd frontend && npm run dev
```

The backend must still be up (`make up`). Stop the containerised Vite first, or
port 5173 is already taken.

---

## Signing in

The login screen is the only route that works without a session. Everything
else redirects to it.

```
make superuser    # a superuser holds every permission
```

For a non-superuser, create the account in Django admin and assign a role
(a Django Group — see the role table in the project README). The six presets
come from `make seed`.

**A new user has no permissions at all.** That is deliberate
([ADR-0007](../adr/0007-deny-by-default-permissions.md)). Such a user signs in
successfully and sees a shell with an empty navigation bar, because every link
is filtered by the permission it needs. If that is what you are looking at,
the account needs a role, not a bug report.

To see the ingredients list you need `catalog.view_catalog`.

### What happens on a failed sign-in

Every rejection reports the same message — "Correo o contraseña incorrectos" —
whatever the real reason was. A different message for "no such account" tells
whoever is guessing which email addresses exist. A transport failure (the
backend is down) reports a different message, because that one the person
can act on.

---

## Using the app

### The shell

Everything behind the login lives inside one shell: a sticky header with the
brand, the navigation, and three controls on the right.

| Control | What it does | Where the choice is kept |
|---|---|---|
| **Language** (Español / English) | Switches the interface immediately, no reload | On your **user row**, so it follows you to another device |
| **Theme** (☀ / ☾) | Light or dark | In **this browser**, because it is a property of the screen you are looking at |
| **Your name** | Shows your roles; signs you out | — |

The two are stored differently on purpose. A kitchen tablet is shared between
people, so the language has to belong to the person; the brightness that suits
a bright kitchen belongs to the tablet.

Language options are each written in their own language. Somebody looking for
English should not have to read Spanish to find it.

The theme follows your operating system until you touch the toggle, and
remembers your override after that.

### Navigation

Links you cannot use are not rendered. The navigation is filtered by the
permissions on your account, so a link is never a link to a refusal.

That is courtesy, not security. Typing the URL directly lands on the same
refusal, because the server checks every request regardless of what the client
chose to show.

### Keyboard and screen reader

- **Skip link** — the first thing in the tab order. Press Tab on arrival and
  it appears; Enter jumps past the navigation to the content.
- **Landmarks** — `header`, `nav` and `main` are real elements, so a screen
  reader can jump between regions.
- **Focus ring** — visible everywhere, on everything focusable.
- **Touch targets** — 44px floor on anything tappable.
- **Reduced motion** — honoured. The one exception is the row-settle
  highlight after an edit, which is information rather than decoration.
- **Current page** — carries `aria-current="page"`, not just a colour.

Both the login screen and the shell are checked against axe in the test suite.

### The screens today

| Route | What it is |
|---|---|
| `/login` | Sign in. The only public route |
| `/` | Redirects to the ingredients list — there is no dashboard yet |
| `/catalog/ingredients` | Read-only list: name, category, base unit, target level, minimum, unit cost. Paginated; the page number lives in the URL, so the view is shareable and survives a reload |
| `/403` | You do not hold the permission |
| anything else | 404, rendered **inside** the shell so the navigation is still there to leave with |

Routes are one canonical, untranslated set. `/catalog/ingredients` stays in
English in both languages; only the labels translate. A localised path would
make every bookmark locale-bound and send a link shared between two people to
the wrong place.

### What the app does not do yet

Slice 0.75 built the platform, not the features. As of today:

- **Nothing can be created or edited in the app.** The ingredients list is
  read-only; adding an ingredient still means Django admin. The form framework
  and the catalog CRUD retrofit are the next pieces of this slice.
- **No search, filters, sort or saved views.** Pagination is the only list
  control. The list framework is the next piece after that.
- **No settings screen.** Language is changed from the header; the business-day
  cutoff and day exclusions are admin-only.
- **No password reset and no second factor.** Both are deliberate deferrals,
  not oversights.
- **Not offline-capable.** That is Slice 5.

---

## Troubleshooting

| What you see | Why | What to do |
|---|---|---|
| The login screen flashes on every reload | Should not happen — the gate distinguishes *checking* from *refused*. If it does, `/me` is erroring rather than returning 403 | `make logs`, look for the `/api/v1/me/` line |
| Signed in, but the navigation bar is empty | The account holds no permissions | Assign a role in Django admin |
| "No se pudo conectar con el servidor" | Django is not running, or the proxy target is wrong | `make up`; check `curl -s localhost:8000/readyz/` |
| Every request refused after a deploy | The session cookie survived but CSRF did not | Reload the page; `GET /api/v1/csrf/` runs at startup |
| Hot reload goes quiet, no error | macOS does not deliver filesystem events across the bind mount | Confirm `VITE_USE_POLLING=true` is set for the frontend service |
| `address already in use` on 5173 | A stray host `vite` from an earlier session | `lsof -nP -iTCP:5173 -sTCP:LISTEN`, kill it — or set `FRONTEND_PORT` in `.env` |
| TypeScript compiles but the field is `undefined` at runtime | The generated client is stale | `make api-client` |
| An error on screen and no idea what the server did | Every error shows a **Referencia** (correlation id) | `docker compose logs web \| grep '<that-id>'` |

### Reading an error on screen

An error state shows three things: a message written for an operator, the
correlation id, and a retry button where retrying could plausibly work. A
refusal gets no retry button, because retrying a refusal is just a slower
refusal.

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
