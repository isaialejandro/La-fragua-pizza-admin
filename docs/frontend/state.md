# State

**Owns:** where each kind of state lives, and the formatting of values that
must not become numbers.
**Source:** `src/api/queries.ts`, `src/hooks/`, `src/lib/`

## Four kinds, four homes

| Kind | Lives in | Example |
|---|---|---|
| **Server data** | TanStack Query cache | ingredients, `/me` |
| **Shareable view state** | the **URL** | page number, later: filters, sort |
| **Ephemeral UI state** | `useState` in the component | a form field being typed, an open menu |
| **Durable preference** | the user row, or `localStorage` | language; colour scheme |

There is no Redux, no Zustand, and no global store. Server data is not
application state — it is a cache of someone else's state, and TanStack Query
already models that correctly. Adding a store beside it means two copies and
a synchronisation bug.

**Never mirror server data into `useState`.** It desynchronises the moment
anything refetches.

## Shareable state goes in the URL

A view an operator can send to someone else, or reload without losing, is a
view whose state is in the address bar.

The router owns that state. Each catalogue route declares a `validateSearch`,
and the page component receives the whole view as props and reports changes
back through one `onViewChange` callback:

```tsx
<IngredientsPage view={view} onViewChange={(next) => navigate({ search: … })} />
```

- Anything unparseable falls back to the default rather than throwing. A
  hand-edited URL should not crash the screen, and a bad `?category=abc` is
  dropped rather than forwarded to the API as a guaranteed 400.
- A default is the **absence** of the parameter: page one is `?`, not `?page=1`,
  and clearing a filter removes its key instead of writing `all`.
- The search box debounces 300 ms before it writes, so typing does not push a
  history entry per keystroke, and it follows the URL when the value changes
  from outside (Back, or *Clear filters*) by adjusting state during render
  rather than in an effect.

> This replaced a hand-rolled `usePageParam` hook written before the router
> existed.

## Decimal strings, never numbers

The server sends quantities and money as decimal **strings**, because they
are `Decimal` in Postgres and a JSON number would hand JavaScript a float.
Money and quantities are `Decimal` end to end; **a float in a cost or
quantity path is a bug.**

`src/lib/format.ts` therefore operates on strings and **never calls
`Number()`**. A 17-digit quantity or a price in cents must survive display
unchanged.

```ts
formatDecimalString("25000.000")  // "25,000"   grouping, trailing zeros trimmed
formatDecimalString("0.5000")     // "0.5"
formatDecimalString(null)         // "—"        a column never renders blank
formatMoney("12.3456")            // "$12.34"   truncated, not rounded
```

`formatMoney` **truncates**: the backend keeps four decimal places on a unit
cost, and rounding one up for display would make a column of figures stop
summing to its own printed total.

It is its own module rather than living beside the table component, so that
file exports only components — which is what keeps Fast Refresh working.

## Cache conventions

See [api.md](api.md) for the hooks themselves. The rules:

- Keys come from `queryKeys`, always. A literal key elsewhere is an
  invalidation that silently misses.
- After a mutation, choose: `setQueryData` when the response **is** the new
  state (`useUpdateMe`), `invalidateQueries` when it is not.
- `queryClient.clear()` on sign-out, before navigating — see [auth.md](auth.md).
- `staleTime` 30s by default; `Infinity` for `/me`.
- No refetch on window focus: noise on a tablet constantly picked up and put
  down.

## Container / presentational

`IngredientsPage` is the pattern: the route wrapper binds the URL, the
container owns the query and page state, and `IngredientRows` is pure — no
hooks, no fetching, no surprises. The pure half is what makes a table
testable without a router or a server.

## Known gaps

- No typed search params (above).
- No form state library. The login form is two `useState` calls, which is
  right for two fields and wrong for twenty. The form framework is the next
  piece of this slice, and server error mapping — `ApiError.details` onto
  field errors — is the part worth getting right.
- No saved views. `SavedView` is a planned model with planned endpoints.
