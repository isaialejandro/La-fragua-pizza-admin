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

`usePageParam` subscribes to the URL with `useSyncExternalStore` rather than
mirroring it into component state — mirroring breaks the moment the back
button is used:

```ts
const [page, setPage] = usePageParam();   // defaults to 1
```

- Anything unparseable or out of range falls back to the default rather than
  throwing. A hand-edited URL should not crash the screen.
- `page=1` is removed from the query string, not written as `?page=1`.
- Writes use `pushState` so Back steps through pages, then dispatch
  `popstate` by hand, because `pushState` alone notifies no listeners.

> This hook is a **seam**, written when there was no router. When the list
> framework lands it is replaced by the router's typed search params, and
> `IngredientsRoutePage` is the only place that has to change.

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
