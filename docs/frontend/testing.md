# Testing

**Owns:** how frontend tests are written and what the gates are.
**Source:** `src/test/`, `src/**/*.test.{ts,tsx}`

```
setup.ts                jest-dom, MSW lifecycle, vitest-axe matchers
server.ts               the MSW server and the default handlers
renderWithProviders.tsx the render helper
vitest-axe.d.ts         types for the axe matcher
```

Vitest + jsdom + Testing Library + MSW 3 + `vitest-axe`.

## Gates

```bash
make fe-check     # format:check, lint --max-warnings 0, tsc, test:cov
make fe-test      # tests with coverage
cd frontend && npx vitest --watch
```

Coverage floor **80%** on lines, functions, branches and statements, enforced
in `vite.config.ts`. `schema.d.ts`, `main.tsx` and the test helpers are
excluded — generated code and the entry point are not where bugs hide.

CI additionally runs a production build and checks that the generated client
still matches the contract.

## How to write one

Test what the operator does, not what the component holds. Query by role and
accessible name:

```tsx
await user.click(screen.getByRole("button", { name: /iniciar sesión/i }));
expect(await screen.findByRole("alert")).toHaveTextContent(/incorrectos/i);
```

Use `renderWithProviders`, which supplies I18n, Auth, Query, Mantine and the
router:

```tsx
renderWithProviders(<Thing />);
renderWithProviders(<Thing />, { locale: "en" });
```

### Two things that will trip you up

- **Mantine appends `" *"` to a required field's label.** An exact
  `getByLabelText("Correo electrónico")` finds nothing. Use a regex.
- **jsdom has no canvas.** The `getContext()` warnings in the output are
  expected and harmless.

## MSW

`server.ts` holds the API constants (`API.me`, `API.csrf`, `API.login`,
`API.session`), a `makeMe()` factory, a `notAuthenticated()` helper, and
default handlers for a signed-in user. Override per test:

```ts
server.use(http.get(API.me, () => HttpResponse.json(notAuthenticated(), { status: 403 })));
```

Handlers return the **real envelope**, including `meta.correlation_id`. A
handler that returns a bare object passes a test the real client would
reject, because `unwrap` is strict about the envelope.

This is also why `client.ts` resolves `fetch` at call time instead of
capturing it at import — MSW patches `globalThis.fetch` after module load,
and a captured reference would miss it.

## Accessibility

Whole screens are checked with `vitest-axe`:

```tsx
expect(await axe(container)).toHaveNoViolations();
```

The login screen and the shell are both covered. A new full screen should be.
Axe catches contrast, labels and landmarks; it does not catch a sensible tab
order or a toggle labelled with its state — check those by hand.

## What is covered today

Session gate and redirect · shell landmarks and skip link · nav permission
filtering and `aria-current` · 404 inside the shell · language from the user
row, instant switch, and the PATCH back · theme toggle · sign-out ·
`<Can>` · envelope unwrapping and every `ErrorCode` · transport failure as
status 0 · CSRF header on unsafe methods · decimal and money formatting ·
URL page param including hand-edited garbage · axe on login and shell ·
catalogue CRUD forms and their field errors · list controls in the URL ·
the register's ticket arithmetic, quantity controls and payment dialog ·
the preview screens, each with its badge and an axe pass · the route table's
two permission rules.

## What is not

- **No end-to-end tests.** Everything runs against MSW, so nothing in the
  frontend suite proves the real backend agrees. Three auth bugs reached the
  running app with a green suite behind them — see [auth.md](auth.md).
  Driving the stack with `curl` after an auth or contract change is still
  worth the two minutes. E2E is Slice 0.5 work.
- **No visual regression tests.** The dark theme is verified by reading
  tokens, not by looking.
- **No performance budget beyond** `chunkSizeWarningLimit`.

## Example data

`src/mock/shop.ts` is the only fixture file behind the preview screens, so
`grep -r "@/mock" src` is the complete list of what has to change when the
backend arrives. Money in it is decimal strings, shaped like the future API,
not numbers — a fixture that lies about its types hides the bug it was meant
to catch.

The preview screens are covered in `src/pages/previewScreens.test.tsx`: a
smoke test, an `axe` pass and a **preview badge assertion** for each. The badge
test is the one that matters — a screen that quietly loses its badge starts
looking like working software.

## The test timeout is 15s, not 5s

`testTimeout` is raised in `vite.config.ts`. These are integration tests — a
render mounts Mantine, the router and the query client, and several walk the
whole tree with `axe` — and under V8 coverage instrumentation that reaches 5-7
seconds a test. At the default, `vitest run` was green while `make fe-check`
failed nine tests on timing alone. The timeout is a ceiling for a hung test,
not a performance target.
