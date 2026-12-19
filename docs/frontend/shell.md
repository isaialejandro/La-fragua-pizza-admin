# The shell

**Owns:** the frame every signed-in page renders inside.
**Source:** `src/shell/`

```
AppShell.tsx       skip link, header, nav, <main> outlet, sign-out sequence
Brand.tsx          the forge mark and wordmark
LanguageSwitch.tsx Español / English
ThemeToggle.tsx    light / dark
UserMenu.tsx       who you are, your roles, the way out
```

## Structure

```
<a class="skip-link">          first in the tab order
<header>  (sticky)
  Brand   <nav aria-label>…</nav>        LanguageSwitch  ThemeToggle  UserMenu
<main id="main">
  <Outlet />
```

Semantic landmarks rather than a stack of divs, so a screen reader can jump
between regions. The skip link comes before everything so a keyboard user is
not made to tab through the navigation on every page; it is invisible until
focused, then slides into the top-left.

## Navigation

```ts
const NAV: readonly NavItem[] = [
  { to: "/catalog/ingredients", labelKey: "nav.ingredients", permission: "catalog.view_catalog" },
];
```

Every item declares the dotted permission it needs, and the list is filtered
by `can()` before rendering. A link to a list the user may not read would be
a link to a 403.

The server is still the authority — typing the URL lands on the same refusal.
Filtering the nav is about not offering an action that will fail.

The active link is whatever the router matched (`activeProps`), not state the
shell tracks, and it carries `aria-current="page"` as well as a colour. Each
link clears the 44px touch floor.

**Adding an item:** append to `NAV` with its permission and a `MessageKey`
that exists in both languages. Nothing else.

## The three header controls

| | Stored | Rationale |
|---|---|---|
| `LanguageSwitch` | the **user row** (and `localStorage` before sign-in) | A shared tablet; the preference belongs to the person |
| `ThemeToggle` | **this browser** (`lafragua.color-scheme`) | A property of the screen — bright kitchen, dark counter at night |
| `UserMenu` | — | Shows the full name where there is one; an email is not legible at arm's length |

`ThemeToggle` is labelled with the **action**, not the state — "Cambiar a tema
oscuro", never "Oscuro". A toggle labelled with its own state is ambiguous to
anyone who cannot see which way it is pointing. It follows the OS until
clicked (`defaultColorScheme="auto"`), and `"auto"` is treated as light for
the purpose of deciding the first click's direction.

`UserMenu` shows roles as a label — role names are fine for *display*;
they are never used for *decisions*, which go through `can()`.

## Sign-out

Three steps, in this order, and each one matters:

1. `logout()` and **wait**. If it fails, the session is still live, so the UI
   must not claim otherwise. A failure leaves the menu where it was.
2. `queryClient.clear()`. Every cached answer was fetched with a session that
   no longer exists; a half-rendered page of the previous user's data on a
   shared tablet is a privacy problem and a confusing one.
3. `navigate({ to: "/login", replace: true })`. Back must not walk into a page
   that needs the session just ended.

## Brand

A struck-anvil glyph — a `clipPath` polygon in `--action`, no image file, no
webfont — and the wordmark, with the subtitle hidden below the `sm`
breakpoint. The glyph is `aria-hidden`: it carries no information the
wordmark does not.

## Known gaps

- **No mobile navigation.** One nav item fits anywhere; a burger or drawer
  becomes necessary somewhere around the fourth or fifth.
- **No breadcrumbs and no page-title management.** The document title does not
  change between routes.
- **No settings entry point.** `nav.settings` exists as a message key with
  nothing behind it.
- **No global notification surface.** A mutation's success is invisible except
  by the data changing; the `.row-settle` animation in `tokens.css` is there
  for it but nothing uses it yet.
