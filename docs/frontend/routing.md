# Routing

**Owns:** the route tree, the session gate, and the two error pages.
**Source:** `src/app/router.tsx`, `src/pages/`, `src/App.tsx`

## The tree

```
rootRoute                        Outlet, plus a notFoundComponent
├── /login                       public — LoginPage
└── shellRoute (id: "shell")     RequireSession > AppShell
    ├── /                        redirect -> /catalog/ingredients
    ├── /catalog/ingredients     IngredientsRoute
    ├── /catalog/categories      CategoriesRoute
    ├── /403                     ForbiddenPage
    └── $                        NotFoundPage
```

TanStack Router 1.171.0, **code-based** not file-based. The tree is a value in
one file, so a route cannot appear by accident of filename, and a module's
routes can be read in one place.

## Rules

**One canonical, untranslated route set.** Paths stay English in both
languages; only labels translate. Translated slugs earn their complexity
through public SEO, which an authenticated admin app does not have. The cost
of getting this wrong is a bookmark that is locale-bound and a shared link
that opens the wrong page.

**404 renders inside the shell.** A bare 404 strands the user. Rendering it
inside `AppShell` keeps the navigation on screen, so there is a way out that
is not the back button. This is why `rootRoute.notFoundComponent` re-wraps
`RequireSession > AppShell` rather than rendering a standalone page.

**`/` redirects rather than rendering.** There is no dashboard, and an empty
landing page is worse than arriving somewhere useful. The redirect is thrown
in `beforeLoad`; TanStack signals redirects by throwing a `Redirect` object,
which is library control flow and not an error — hence the one targeted
`only-throw-error` eslint disable in the repo.

**One router per mount.** `App.tsx` creates it with `useState(createAppRouter)`,
not at module scope. A module-level instance is shared between tests and
carries one test's history into the next.

## Provider order

```
MantineProvider > QueryClientProvider        (main.tsx)
  I18nProvider > AuthProvider > RouterProvider   (App.tsx)
```

I18n is outermost of the three because the auth layer pushes the user's stored
language into it, and because the login screen — which has no session — still
has to translate.

## The session gate

`RequireSession` has three states, and the distinction between the second and
third is the whole point:

| `status` | Renders |
|---|---|
| `authenticated` | the children |
| `loading` | a spinner and "Verificando tu sesión…" |
| `anonymous` | the same frame, and navigates to `/login` with `replace: true` |

*Checking* is not *refused*. Rendering the login screen while `/me` is in
flight would flash it in front of a signed-in user on every reload.

`replace`, not push: a redirect the user did not ask for should not enter
their history, where Back would bounce them straight out again.

## Pages

| Page | Notes |
|---|---|
| `LoginPage` | Email + password. One failure message for every rejection. Invalidates the `me` query before navigating, so the shell does not render with the anonymous answer still cached |
| `IngredientsPage` | Container/presentational split: `IngredientsRoutePage` binds the URL page param, `IngredientsPage` owns the query, `IngredientRows` is pure |
| `ForbiddenPage` | `role="alert"`. Exists to prevent the defect where a refusal looks identical to an empty list |
| `NotFoundPage` | Inside the shell, with a way home |

## Adding a route

1. Add the page under `src/pages/` (or under its module, if it owns one).
2. `createRoute({ getParentRoute: () => shellRoute, path, component })`.
3. Add it to `shellRoute.addChildren([...])`.
4. If it should be reachable from the header, add a `NavItem` to `NAV` in
   `src/shell/AppShell.tsx` with the dotted permission it needs — see
   [shell.md](shell.md).
5. Add the label keys to **both** languages in `src/i18n/messages.ts`; a
   Spanish key without its English counterpart is a type error.

A route behind a permission does not need a guard component: the server
refuses the data, the page shows the refusal, and the nav link was never
rendered. Use `/403` when you need to send someone there explicitly.

## Known gaps

- The two catalogue routes share one `validateListSearch`, which accepts
  `page`, `search`, `category`, `status` and `ordering` and drops anything it
  cannot read rather than passing it to the API. A default is written as the
  absence of the parameter, so a cleared filter leaves the URL clean. Note that
  the router parses a numeric value into a number, so a validator must accept
  both `3` and `"3"`.
- No route-level code splitting. The app is small enough that it costs
  nothing yet; `chunkSizeWarningLimit` is set to 600 to notice when it stops
  being true.
