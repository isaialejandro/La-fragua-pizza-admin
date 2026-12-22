# Auth

**Owns:** signing in and out, who is signed in, and what the UI may offer them.
**Source:** `src/auth/`, `src/api/auth.ts`

## Session cookies, not tokens

Authentication is a Django session cookie issued by django-allauth's
**headless browser API**. There is no JWT, and nothing in `localStorage` to
steal; revocation is immediate. The cost is CSRF, which is why
`bootstrapCsrf` exists.

| Endpoint | Method | Purpose |
|---|---|---|
| `/_allauth/browser/v1/auth/login` | POST | Sign in |
| `/_allauth/browser/v1/auth/session` | DELETE | Sign out |
| `/api/v1/csrf/` | GET | Set the `csrftoken` cookie (204) |
| `/api/v1/me/` | GET, PATCH | Identity, roles, permissions, language |

allauth's endpoints are **not** in our OpenAPI contract — they belong to a
library, not to this project's schema. `src/api/auth.ts` is therefore the one
place in the app where request and response field names are written by hand.
They are pinned by tests rather than by types. **When allauth's major version
changes, those three functions are what to re-check.**

### Why the CSRF bootstrap exists

A SPA served as static files never renders a Django template, so nothing sets
`csrftoken`, and the login POST — the first unsafe request — would be refused
before anyone read it. `bootstrapCsrf()` runs once at startup from `main.tsx`,
and again before a login that finds no cookie, because a cookie can expire
while a tab sits on the login screen.

It never throws. Offline at startup should not blank the screen before the
person has typed anything; the login attempt that follows reports the failure
with a message they can act on.

## Three allauth behaviours that look like bugs

| Observed | Meaning | How it is handled |
|---|---|---|
| Login returns **409** | A session already exists — a second tab, or Back to `/login` | Treated as success |
| Logout returns **401** | The status describes the session that now exists, which is none | Treated as success |
| Password reset returns **401** | Same reason: the password changed and no session was created | Treated as success |
| Anonymous API call returns **403**, not 401 | Session auth sends no `WWW-Authenticate` challenge | Expected; `isAuthFailure` covers both |

Only a transport failure counts as a failed logout. A UI that says "signed
out" while the cookie still works is the worst of both.

## Uniform failure message

`login()` reports the same message for every rejection, whatever allauth
said. A different message for "no such account" tells an attacker which
usernames exist. Per-field errors from the body are still kept in
`ApiError.details` for a form to use; they are just not what the user is
shown on a credential failure.

Making guessing expensive is rate limiting's job — the server's, not this
function's.

## Session state

`AuthProvider` exposes:

```ts
interface AuthValue {
  status: "loading" | "authenticated" | "anonymous";
  me: Me | undefined;
  can: (permission: string) => boolean;
  setLanguage: (locale: Locale) => void;
}
```

`status` is derived from the `/me` query: pending → `loading`, data →
`authenticated`, otherwise `anonymous`. `useMe` never retries — the answer to
"am I signed in" is yes or no, and retrying a 403 three times only delays the
login screen — and its `staleTime` is `Infinity`, because permissions do not
change mid-session. When they do, the server refuses the request, which is
the only trustworthy signal anyway.

## Permissions

`can()` takes a **dotted codename** and nothing else:

```tsx
can("catalog.view_catalog")        // yes
can("Gerente de Inventario")       // never — roles are bundles, not atoms
```

A check against a role name breaks the day somebody renames the role. A check
against `inventory.adjust_stock` does not
([ADR-0007](../adr/0007-deny-by-default-permissions.md)).

There is **no `is_superuser` special case** in the client. The server already
expands a superuser's permissions into the `/me` list, so one code path covers
both, and the client cannot disagree with the server about what it holds.

### `<Can>`

```tsx
<Can permission="catalog.change_ingredient">
  <Button>Editar</Button>
</Can>

<Can permission="catalog.change_ingredient" fallback={<DisabledWithReason />}>
  <Button>Editar</Button>
</Can>
```

Default is to hide. Disable-with-a-reason is for the case where someone would
expect the control to exist: an absent button is quiet, but a button that
vanished between two visits is confusing, and the reason closes that gap.

> **None of this is a security control.** Hiding a button the user does not
> hold is courtesy. The server refuses the request regardless. The value is
> that a person is not shown an action that will fail.

## Language

`setLanguage` does two things: changes the locale locally (instant, no
reload) and PATCHes `/me` when there is a session. See [i18n.md](i18n.md) for
why the language lives on the user row while the theme lives in the browser.

The server's value is applied once per value, tracked in a `useRef` rather
than by comparing against the current locale — otherwise a manual switch gets
reverted on the next render.

## Sign-out sequence

Order matters, and it is in `AppShell`:

1. `logout()` — and *wait* for it. Fire-and-forget is wrong: if the request
   fails the session is still live.
2. `queryClient.clear()` — every cached answer was fetched with a session
   that no longer exists. A half-rendered page of the previous user's data on
   a shared tablet is both a privacy problem and a confusing one.
3. `navigate({ to: "/login", replace: true })` — Back must not walk into a
   page that needs the session just ended.

A failure at step 1 leaves the menu where it was.

## Backend notes worth knowing

Two settings exist because of bugs found by driving the running app, not by
unit tests:

- `ACCOUNT_USER_MODEL_USERNAME_FIELD = None` — allauth's default display name
  does `getattr(user, "username")`, and this `User` has no such field. Without
  it, **every successful login returned 500.**
- `HEADLESS_ONLY = True` — a deactivated user's login raised `NoReverseMatch`
  for `account_inactive`, a page that is not mounted. The SPA is the only
  client.

`apps/accounts/tests/test_login_flow.py` goes through the real endpoint rather
than `force_authenticate`, which is why those paths are now covered.

## Password reset

Three public routes, all outside the session gate — somebody who has
forgotten their password has by definition no session to be gated on.

| Route | Screen | Calls |
|---|---|---|
| `/login` | `LoginPage` | `login({ username, password })` |
| `/forgot-password` | `ForgotPasswordPage` | `requestPasswordReset(email)` |
| `/reset-password/$key` | `ResetPasswordPage` | `resetPassword(key, password)` |

The three share `AuthCard`, which carries the `main` landmark and the `h1`.

**The key is a path parameter**, because that is the shape
`HEADLESS_FRONTEND_URLS` puts in the email, and because a secret in a query
string ends up in more referrers and logs than one in a path.

**`requestPasswordReset` resolves on a 400.** An address that holds no account
must produce the same screen as one that does, or the form answers "does this
person work here?" for anyone who asks. Only a lockout (429) and a server
fault reject, because those two the person can act on.

**`resetPassword` splits the 400 in two**, on the `param` allauth returns,
because the halves need opposite actions:

| Code | Meaning | Screen |
|---|---|---|
| `ResetOutcome.invalidKey` | Expired, already spent, or never real | Dead-link screen with "ask for a new link" |
| `ResetOutcome.weakPassword` | The server refused the password | Stays on the form, error on the field |

Success does not sign anyone in: the endpoint leaves no session, and handing
someone a logged-in app straight from an email link is a worse default than
asking them to type the password they just chose.

Backend policy — fifteen minutes, single use, rate limits, no mail to unknown
addresses — lives in `config/settings/base.py` and is pinned by
`apps/accounts/tests/test_password_reset.py`.

## Known gaps
- **No second factor.** The plan calls for TOTP on privileged roles.
- **No idle timeout and no "session expired" interception.** The
  `auth.sessionExpired` message key exists but nothing shows it yet; an
  expired session currently surfaces as a refusal on the next request.
