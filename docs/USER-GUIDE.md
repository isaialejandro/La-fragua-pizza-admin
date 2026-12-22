# User guide

The one place that describes **using** La Fragua: where to sign in, what each
screen shows, what a role lets you do, and what to do when something looks
wrong. If you are changing code, the companions are
[DEV.md](DEV.md) (container workflow) and
[frontend/README.md](frontend/README.md) (a spec per module).

**What exists today:** signing in, the ingredient and category catalogue
(create, edit, delete, search, filter and sort),
language and theme, and the account menu. Stock, recipes, batches and sales are
later slices — they are not broken, they have not been built yet.

---

## 1. Where things live

Three addresses, and only the first is for daily work.

| Address | What it is | Who |
|---|---|---|
| `http://localhost:5173/` | **The app.** Everything you do goes here. | Everyone with an account |
| `http://localhost:8000/admin/` | Django admin — users, roles, and the data the app cannot yet edit. An emergency exit, not the back office ([ADR-0010](adr/0010-react-app-is-the-system-of-record.md)). | Superusers only |
| `http://localhost:8000/api/v1/docs/` | The API, browsable. Local machines only. | Developers |

These are the local addresses; in the shop they become real hostnames and the
split stays the same. **Always start at :5173, never :8000.** The app lives at
5173 and proxies `/api`, `/_allauth`, `/admin` and `/static` through to Django,
which is what keeps the browser on one origin and the session cookie working.
Open :8000 expecting the app and you get the admin.

> **Not deployed yet.** Every address is still on a developer's machine, brought
> up with `make up`. Ask for an account rather than trying to make one.

---

## 2. Signing in

1. Open the app at `/`.
2. Enter your **username** and password. Your email address works in that box
   too — both are unique, so either one finds your account.
3. You land on **Ingredients** — there is no dashboard, so `/` sends you to the
   first screen you can see.

Your username is not case-sensitive: `Ana` and `ana` are the same person.

The login screen is the only route that works without a session; everything
else redirects to it.

**Every rejection gives the same message** — *"Wrong email or password"* —
whatever the real reason was. A distinct "no such account" would tell whoever is
guessing which addresses exist. A server that cannot be reached reports
something different, because that one you can act on. After several failed
tries you are made to wait a few minutes.

While the app is checking a session you already have, you see *"Checking your
session…"* rather than the login form. That is why a reload does not flash the
login screen at a signed-in user.

**A new account holds no permissions at all**, deliberately
([ADR-0007](adr/0007-deny-by-default-permissions.md)). Such a user signs in
successfully and sees an empty navigation bar, because every link is filtered by
the permission it needs. If that is your screen, the account needs a role — not
a bug report. To see the ingredients list you need `catalog.view_catalog`.

Accounts and roles are created by a superuser in Django admin, which asks for
a username **and** an email address. The address is mandatory because it is the
only channel a forgotten password can travel over.

### Forgetting your password

1. Click **¿Olvidaste tu contraseña?** under the sign-in button.
2. Type the email address on your account and send it. The screen then says the
   same thing whether or not that address has an account — it will not tell a
   stranger who works here — so check the inbox you actually use.
3. The mail holds a link. **It is good for 15 minutes, once.** Open it, type the
   new password twice, and save.
4. Sign in with the new password. The link does not sign you in by itself.

If the link has expired or has already been used, that screen says so and
offers to send a fresh one. Asking repeatedly is rate-limited, so wait a minute
rather than clicking again.

---

## 3. The screen, top to bottom

Everything behind the login lives in one shell: a sticky header with the brand,
the navigation, and three controls on the right.

| Control | What it does | Where the choice is kept |
|---|---|---|
| **Navigation** | One link per module you may see. | — |
| **Language** (Español / English) | Switches the interface at once, no reload. | On your **user record**, so it follows you to another device |
| **Theme** (☀ / ☾) | Light or dark. | In **this browser**, because it belongs to the screen you are looking at |
| **Your name** | Your roles underneath, the **Django admin** link if your account may open it, and **Sign out**. | — |

The two preferences are stored differently on purpose: a kitchen tablet is
shared between people, so the language belongs to the person, while the
brightness that suits a bright kitchen belongs to the tablet. The theme follows
your operating system until you touch the toggle, and remembers your override
after that. Each language option is written in its own language — somebody
looking for English should not have to read Spanish to find it.

**A link you cannot use is never drawn.** If a module is absent from your bar,
that is your role, not a fault. It is courtesy rather than security: typing the
URL by hand lands on the same refusal, because the server checks every request
whatever the client chose to show.

**The role line is a label, not a button.** Your role names are shown dimmed
because they state what you are, and there is nothing to click. The *Django
admin* item below them is a real link, and it appears only for an account the
server says may open the admin — for everybody else it is not drawn at all,
rather than drawn and disabled.

**Sign out** clears everything the app had cached before sending you to the
login screen — on a shared tablet the next person never sees a frame of your
data.

### Keyboard and screen reader

- **Skip link** — the first thing in the tab order. Press Tab on arrival and it
  appears; Enter jumps past the navigation to the content.
- **Landmarks** — `header`, `nav` and `main` are real elements, so a screen
  reader can jump between regions.
- **Focus ring** — visible on everything focusable. **Touch targets** — 44px
  floor on anything tappable.
- **Reduced motion** — honoured, except the row-settle highlight after an edit,
  which is information rather than decoration.
- **Current page** — carries `aria-current="page"`, not just a colour.

---

## 4. The screens

| Route | What it is |
|---|---|
| `/login` | Sign in. Public |
| `/forgot-password` | Ask for a reset link. Public |
| `/reset-password/<key>` | Set a new password, from the emailed link. Public, and good for 15 minutes |
| `/` | Redirects to the ingredients list — there is no dashboard yet |
| `/catalog/ingredients` | Ingredients: list, search, filter, sort, and the forms. See below |
| `/catalog/categories` | The groups ingredients belong to. Same controls, fewer columns |
| `/403` | You do not hold the permission |
| anything else | 404, rendered **inside** the shell, so the navigation is still there to leave with |

Those three are the only routes that work without a session; everything else
redirects to `/login`.

Routes are one canonical, untranslated set: `/catalog/ingredients` stays English
in both languages and only the labels translate. A localised path would make
every bookmark locale-bound and send a shared link to the wrong place.

**403 is not an empty list.** A refusal says so plainly, because otherwise
"refused" and "nothing here" look identical and send you hunting for data that
was never hidden.

### Catalogue → Ingredients

Everything the kitchen buys and uses, one row each:

| Column | Means |
|---|---|
| **Name** | The Spanish name, with the English one underneath when it differs |
| **Category** | Its group, or *Sin categoría* when it has none |
| **Base unit** | `g`, `ml` or `each` — the unit everything is *stored* in |
| **Par** | The level you want to keep on hand |
| **Min** | The level that should trigger a purchase |
| **Unit cost** | The current cost of one base unit |
| **Status** | Active, or retired from new use without losing its history |
| **Packages** | Opens that ingredient's purchase presentations |

**The list controls live in the address.** The page number, the search box, the
category and status filters and the sort column are all part of the URL — a link
copied from the browser bar reopens exactly the view you were looking at, for
whoever you send it to, and survives a reload. Clearing a filter takes it back
out of the address rather than leaving it there set to "all".

**Who sees the buttons.** *New*, *Edit* and *Delete* appear only for a role that
holds the matching permission (`catalog.manage_products` for ingredients,
`catalog.manage_categories` for categories). A role without it sees the data and
no buttons at all, rather than buttons that refuse. The server refuses the write
either way; hiding them only saves you the dead end.

**Deleting.** You are asked first, and the row is named in the question. If
something else already depends on the row — a recipe using an ingredient, an
ingredient in a category — the server refuses and the reason is shown. Setting
the row inactive is usually what you want instead: it stops new use and keeps
the history.

### Purchase presentations

Each ingredient's *Packages* button opens the shapes you actually buy it in:
"Costal 25 kg", "Caja 12 pzas". Each carries a size, the last price paid and the
supplier, and the app shows the cost per base unit it works out from them.

You type the size in a human unit — 25, kg — and the server converts it once.
When you edit a package and leave the size blank, the size is simply left
unchanged; the app will not guess what unit the stored number was in.

**Base units, and why you rarely type them.** Everything is stored as grams,
millilitres or countable units, and an ingredient's base unit cannot change once
it has movements ([ADR-0002](adr/0002-immutable-base-units.md)). When you record
a purchase you give a human unit — "25 kg" — and the server converts once. You
never multiply by hand.

---

## 5. What the app does not do yet

The platform was built before the features. As of today:

- **Only the catalogue can be managed.** Ingredients, categories and purchase
  presentations have their forms; inventory, recipes, production and sales have
  no screens yet, and no backend either.
- **No saved views.** Search, filters and sort live in the address, so a link is
  the way to keep one.
- **No settings screen.** Language is changed from the header; the business-day
  cutoff and day exclusions are admin-only.
- **No second factor.** A deliberate deferral; TOTP on privileged roles is
  planned.
- **You cannot change your own username or email.** Both are account operations
  for a superuser, because moving your own recovery address would turn one
  stolen session into a permanent lockout.
- **Not offline-capable.** That is Slice 5.

---

## 6. How the pieces relate

```
   You ─▶ The app (:5173) ─▶ the API (/api/v1/) ─▶ PostgreSQL
                │                    ▲
                │                    │
           your role               superuser only
           decides what            Django admin (:8000/admin/)
           you can see
```

- **The app is the system of record.** What you enter there is the truth.
- **The admin is an escape hatch**, for a superuser managing users and roles or
  fixing something the app cannot yet express.
- **The API is the only route to the data.** The app has no private shortcut,
  which is why a permission the server refuses is refused everywhere.
- **Your role is a bundle of permissions**, not a rank. An owner edits a role's
  permissions in the admin without needing a developer.

---

## 7. Roles

Six clonable starting points, created by `make seed`. They are Django Groups, so
a superuser may edit any of them or build another.

| Role | Can |
|---|---|
| **Administrador** | Everything |
| **Gerente de Inventario** | Stock, counts, purchases, costs |
| **Gerente de Ventas** | Menu, prices, orders, customers, financials |
| **Comprador** | Log a purchase and submit a receipt — *cannot* adjust stock, approve its own receipt, or see margins |
| **Pizzero** | Recipes, batches, waste, counts |
| **Cajero** | Take orders, reprint tickets |

Two habits run through every module as it ships
([ADR-0007](adr/0007-deny-by-default-permissions.md)):

- **Submitting is not approving.** Whoever submits a count or a receipt is not
  whoever confirms it.
- **Seeing a cost is a separate permission from editing the thing.** A buyer can
  log a Costco run without seeing what the pizzeria makes on a slice.

Today only `catalog.view_catalog` has a visible effect — it is what draws the
Ingredients link. Roles covering unshipped modules are already seeded and
waiting; re-run `make seed` after each slice.

---

## 8. The flow, end to end, as it stands

1. A superuser creates your account and gives it a role.
2. You open the app and sign in with your username — or reset the password
   first, if you have forgotten it.
3. `/` sends you to **Ingredients**, the first screen your role allows.
4. You read the catalogue, paging through it; the page is in the address.
5. You switch language or theme if you like — the language follows you, the
   theme stays with the tablet.
6. You sign out, and the app forgets everything it had loaded.

That is the whole of it right now. The next slice adds stock: an append-only
ledger of movements, lots, counts and waste, from which on-hand quantity is
calculated rather than stored
([ADR-0001](adr/0001-append-only-stock-ledger.md)).

---

## 9. When something looks wrong

| You see | It means | Do |
|---|---|---|
| *"Wrong username or password"* | Exactly that, for either one. | Try again; after a few tries, wait. |
| The reset link says it no longer works | Links last 15 minutes and one use. | Ask for a new one from the same screen. |
| No reset mail arrives | Either that address holds no account, or it is not the one on your account. | Ask a superuser which address your account carries. |
| *"Too many attempts"* | The server is rate-limiting you. | Wait a few minutes. |
| *"Could not verify your session"* | The app reached nobody. | Ask for the server to be checked, then reload. |
| Signed in, but the navigation bar is empty | The account holds no permissions. | A superuser assigns a role. |
| A **403** page, or an expected link missing | Your role does not cover it. | Ask a superuser for the permission. |
| Every request refused all at once | The session survived but its CSRF token did not. | Reload the page. |
| An error with a long id under it | That is the **Referencia** — the correlation id. | Quote it when you report the problem; it names your exact request in the logs. |

An error state shows three things: a message written for an operator, that
correlation id, and a retry button **where retrying could plausibly work**. A
refusal gets no retry button, because retrying a refusal is just a slower
refusal.

Developer-side diagnosis — logs, stale clients, ports, hot reload — is in
[DEV.md](DEV.md) and [frontend/README.md](frontend/README.md).
