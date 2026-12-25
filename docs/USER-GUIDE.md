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

Everything behind the login lives in one shell: a sidebar down the left, a
sticky header above the content, and the screen itself under a breadcrumb
trail.

On a screen narrower than 1200px the sidebar collapses behind the burger button
at the top left and opens as a drawer, which closes itself as soon as you pick
a destination. A till is usually a fixed landscape screen, but the same app has
to work on the phone in a manager's pocket.

| Control | What it does | Where the choice is kept |
|---|---|---|
| **Sidebar** | One link per screen you may see, in three groups: **Operación** (the till and the floor), **Catálogo** (what you sell and what it is made of) and **Análisis** (what happened). | — |
| **Breadcrumbs** | Where you are, with every level above you as a link. | — |
| **Search** | Jumps to the ingredient list filtered by what you typed. Not drawn at all without catalogue permission. | — |
| **Avisos** (bell) | Example alerts. Labelled a preview, because there is no alert system behind it. | — |
| **Language** (Español / English) | Switches the interface at once, no reload. Messages from the server follow it too. | On your **user record**, so it follows you to another device |
| **Theme** (☀ / ☾) | Light or dark. | In **this browser**, because it belongs to the screen you are looking at |
| **Your name** | Your roles underneath, the **Django admin** link if your account may open it, and **Sign out**. | — |

The two preferences are stored differently on purpose: a kitchen tablet is
shared between people, so the language belongs to the person, while the
brightness that suits a bright kitchen belongs to the tablet. The theme follows
your operating system until you touch the toggle, and remembers your override
after that. Each language option is written in its own language — somebody
looking for English should not have to read Spanish to find it.

**A screen still on example data says so.** Anything marked *Vista previa* —
badged on the page and tagged *Demo* in the sidebar — draws invented figures.
Nothing on those screens reaches the server, nothing you do there is saved, and
the totals are not your restaurant's. They exist so the shape of the app can be
judged before the backend behind them is written.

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
| `/` | **Resumen** — the day at a glance: takings, ticket count, average ticket, open tickets, sales by hour, how people paid. *Preview*, except **Costo de mermas** (last 30 days, by reason), which is real and shown to whoever may see costs |
| `/pos` | **Punto de venta** — the register: products with a published price, a running ticket with IVA included, and a payment dialog that works out the change. **Real** |
| `/orders` | **Comandas** — registered tickets, each one openable and voidable. Works as in [Lists](#lists). **Real** |
| `/kitchen` | **Cocina** — the rail: waiting, in the oven, ready, with anything past 15 minutes marked late. *Preview* |
| `/tables` | **Mesas** — the floor plan, each table free, seated, waiting to pay or needing cleaning. *Preview* |
| `/catalog/ingredients` | Ingredients: list, search, filter, sort, and the forms. See below. **Real** |
| `/catalog/categories` | The groups ingredients belong to. Same controls, fewer columns. **Real** |
| `/catalog/brands` | Ingredient brands. Same screen as categories. **Real** |
| `/costing` | **Costeo y precios** — what each product costs, and the price it sells for. See [Costing](#costing-and-prices). **Real** |
| `/inventory/stock` | **Existencias** — what is on the shelves against minimum and par, with each ingredient's history. Works as in [Lists](#lists). **Real** |
| `/inventory/receipts` | **Compras y facturas** — supplier bills that bring stock in. **Real** |
| `/inventory/waste` | **Mermas** — what was thrown away and why. **Real** |
| `/inventory/counts` | **Conteo físico** — count, submit, approve. **Real** |
| `/customers` | **Clientes** — who orders, how often, and what they spend. *Preview* |
| `/reports` | **Reportes** — takings by day for a chosen period (**Periodo** button), the best sellers and the payment split for the full week. *Preview* |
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
| **Name** | The ingredient, with its brand underneath when it has one |
| **Category** | Its group, or *Sin categoría* when it has none |
| **Base unit** | `g`, `ml` or `each` — the unit everything is *stored* in |
| **Par** | The level you want to keep on hand, in kg, L or pieces |
| **Min** | The level that should trigger a purchase |
| **Unit cost** | The current cost of one kg, litre or piece |
| **Status** | Active, or retired from new use without losing its history |
| **Packages** | Opens that ingredient's purchase presentations |

**The list controls live in the address.** The page number, the search box, the
category and status filters and the sort column are all part of the URL — a link
copied from the browser bar reopens exactly the view you were looking at, for
whoever you send it to, and survives a reload. Clearing a filter takes it back
out of the address rather than leaving it there set to "all".

**On a phone** each row becomes a card, and a *Sort* list replaces the column
headings.

**The identifier follows the name** of a category or brand, when you create it
and when you rename it. Type in the identifier to keep your own.

**Forms check as you save.** A missing or badly written field is marked and
nothing is sent: names and slugs are required, amounts cannot be negative, and
each number allows as many decimals as the database keeps (unit cost 4, par and
minimum 3, density 5). Anything only the server can know, such as a slug already
in use, comes back on that same field.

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

**Category and brand from inside the form.** The **+** beside each creates one
without leaving the ingredient you are typing, and selects it. It appears only if
your role may manage that list.

**What cannot be removed.** An ingredient with packages, and a category or brand
that any ingredient uses, cannot be deleted: deactivate it instead. A deactivated
one stays where it is already used but cannot be newly chosen. An ingredient's
base unit is locked once it has packages.

### Catalogue → Brands

Whose product each ingredient is. Same fields and controls as categories.

**Entering amounts.** *Enter amounts in* chooses kg or g (L or ml). Cost, target
and minimum are all in that unit, and the line under each shows what it equals.
For 1 kg bags of flour at $120, wanting 5 bags on hand and buying more below 1:
cost `120` per kg, target `5`, minimum `1`. **Density** is grams per millilitre,
not the package size: leave it empty for dry goods.

The bag itself (1 kg, $120) is a *package*, added from the ingredient's row.
The bags you actually receive are *lots*.

### Costing and prices

Only roles that may see costs have this screen.

1. **Calculation base table.** IVA, wage, hours, rates, markup and rounding. Each
   has a default, a custom value, or neither (**Falta**). Nothing is computed
   until all have a value. Edit one to set a custom value from today or a later
   day; save it blank to go back to the default. Earlier values stay in its history.
2. **Sale products.** Give the batch (pieces, minutes, kWh, litres) and its costs:
   an ingredient and its quantity, an amount in pesos, or another expense such as
   gas. The breakdown updates as you type.
3. **Publish.** The menu keeps its price until you press **Publicar**. If wages or
   IVA change, you see the new computed price next to the published one.
4. **Sizes and extras.** What each one adds to the price and to the cost.

At the register, prices include IVA. If a price changes while a ticket is open,
the charge is refused and the ticket shows the new total. A registered ticket
keeps its price, IVA and costs for good. Only roles that may see costs can open
its breakdown.

### Lots and expiry dates

**Lots** on an ingredient's row records each delivery with its own expiry date,
which is required. A case of 12 cartons of milk today and 3 loose cartons next
week are two lots of one ingredient: choose the package and how many, or a loose
quantity and its unit. The list shows what is **left** of each lot. A lot cannot
be edited or deleted: stock changes are kept as history. A mistaken lot is
reversed from **Existencias → Historial**.
Retired ingredients and ingredients that do not hold stock take no new lots.

The **bell** shows every lot in stock that expires within 7 days, or already
has, while something is left of it.

### Inventory

- **Existencias** marks each ingredient out of stock, below minimum, below par
  or enough. **Historial** lists every movement; **Revertir** adds the opposite
  movement and asks why. Nothing is erased. A movement that came from a bill,
  a waste entry or a count has no **Revertir**: void the bill or the waste
  entry, or count again.
- **Compras y facturas**: type the bill as printed. The lines plus tax must add
  up to the total. Each line of a tracked ingredient needs its expiry date and
  becomes a lot; what you pay becomes the ingredient's current cost. **Anular**
  takes the whole bill back, only while none of it has been used.
  If part of a line arrived unusable, tick **Llegó dañado** and give how much and
  why: it is recorded as bought, paid and wasted in the same save. It needs the
  permission to register waste. To void such a bill, void that waste entry first.
- **Mermas**: type at least 3 letters to find an ingredient (any part of the
  name, accents optional). Then choose the lot the item came from, even a new one (dropped, poor
  condition). Left on automatic, only the reason **Caducado** takes expired stock
  first; every other reason takes unexpired stock first. In **Lotes**, an expired
  lot has **Registrar como merma**, which fills the form for you to confirm. Waste
  refuses more than is in stock. If the shelf disagrees, count it. The date
  may be in the past, never in the future, and never before the lot arrived.
  **Costo** shows what the thrown-away stock was bought for. **Anular** takes back a whole entry
  and asks why; it stays listed as void unless you tick **Ocultar anuladas**.
- **Conteo físico**: one draft at a time. Leave blank what you did not count;
  zero means there is none. You are compared with the stock at the moment you
  type each figure. **Enviar** closes the count, and only **Aprobar** moves
  stock. If an item was corrected after you counted it, count it again. To
  record a new count that gives the same number, clear the field and save first.
  **Agregar faltantes** adds ingredients created after the count was opened.
- The **+** beside an ingredient or presentation field creates it without
  leaving the form. It appears only if you may manage the catalogue.

### One name per brand

The same name with a different brand is a different ingredient. The same name
and brand twice is refused: add a lot to the existing one. Names get a capital
first letter as you type.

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

### Dates and field errors

A date field opens a calendar; nothing can be typed or pasted into it. With the
keyboard: Enter opens it, arrows move by day and week, Page Up and Page Down by
month, Enter picks and Escape closes.

A form checks a field when you change it and leave it, and checks every field
when you save.

### Lists

**Existencias**, **Ingredientes**, **Comandas** and the products in **Costeo y
precios** share the same controls:

- **Buscar** finds part of a name from 3 letters, ignoring accents and capitals.
  In **Comandas** it looks at the folio and the customer.
- **Agregar filtro** picks a field, a condition and a value. Each filter becomes
  a label: press it to change it, or × to remove it. Several filters must all
  match; several values in one filter match any of them. Amounts are typed in
  kg, L or pieces.
- **Columnas** hides, shows and reorders columns. The name always stays.
- Press a heading to sort; on a phone, use **Ordenar**.
- 25 to 200 rows per page.

The address keeps all of it, so a bookmark or a shared link opens the same list.
Saving a view under a name is not there yet.

## 5. What the app does not do yet

The platform was built before the features. As of today:

- **Only the catalogue, inventory, costing and orders are real.** They have their forms,
  and they talk to the server. Everything else
  is a **preview**: the dashboard, kitchen, tables, customers and
  reports draw invented data, save nothing, and sit on no backend. They are
  there to settle how the app should look and move before that backend is
  built, and each one says so on its own face.
- **A preview screen gates on nothing.** That is deliberate rather than an
  oversight: a client-side permission check against a codename no endpoint
  enforces would look like access control and be none. When those screens get
  a server, they get their permissions with it, and not before.
- **A registered ticket cannot be edited**, only voided, and selling does not take
  ingredients out of stock. The table numbers at the register are fixed.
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
| **Gerente de Ventas** | Costing, prices, orders, customers, financials |
| **Comprador** | Log a purchase and submit a receipt — *cannot* adjust stock, approve its own receipt, or see margins |
| **Pizzero** | Recipes, batches, waste, counts |
| **Cajero** | Take orders, reprint tickets |

Two habits run through every module as it ships
([ADR-0007](adr/0007-deny-by-default-permissions.md)):

- **Submitting is not approving.** Whoever submits a count or a receipt is not
  whoever confirms it.
- **Seeing a cost is a separate permission from editing the thing.** A buyer can
  log a Costco run without seeing what the pizzeria makes on a slice.
  Without it, ingredient costs and package prices come back blank, cannot be
  sorted by and cannot be changed: the kitchen reads the catalogue, not prices.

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
