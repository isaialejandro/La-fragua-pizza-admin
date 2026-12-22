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
<header>  (sticky, 64px)
  Burger (below lg)  Brand   GlobalSearch   NotificationsMenu  LanguageSwitch  ThemeToggle  UserMenu
<nav aria-label="Navegación principal">   (260px, a drawer below lg)
  Sidebar: grouped links
<main id="main">
  Breadcrumbs
  <Outlet />
```

Mantine's `AppShell`, with `breakpoint: "lg"`: at 1200px and up the sidebar is
a column, below it collapses behind the burger and opens as a drawer that
closes itself on any pathname change. A till is a fixed landscape screen, but
the same app has to survive a manager's phone.

Semantic landmarks rather than a stack of divs, so a screen reader can jump
between regions. The skip link comes before everything so a keyboard user is
not made to tab through the navigation on every page; it is invisible until
focused, then slides into the top-left.

`AppShell.Navbar` is rendered with `component="div"`. Mantine makes it a `<nav>`
by default, and the `Sidebar` inside it is already one: two nested navigation
landmarks make "jump to navigation" ambiguous and leave the outer one unnamed.
The breadcrumb trail is the second navigation landmark, named separately, which
is what a trail is supposed to be.

**Breadcrumbs are drawn once, by the shell, not by each page.** They describe
the location rather than the page — and a page that renders its own trail
cannot be rendered in a test without a router, which is a cost every page test
would pay for a detail none of them care about.

## Navigation

The items come from `ROUTES` in `src/app/routeMeta.ts`, grouped by their
`section` (`operate`, `catalog`, `insight`) — see [routing.md](routing.md). The
shell keeps no list of its own.

Every item may declare the dotted permission it needs, and the list is filtered
by `can()` before rendering. A link to a list the user may not read would be
a link to a 403. A screen whose endpoints do not exist yet declares no
permission at all, and wears a *Demo* tag instead; inventing a codename the
server does not check would look like access control and be none.

The server is still the authority — typing the URL lands on the same refusal.
Filtering the nav is about not offering an action that will fail.

The active link is whatever the router matched (`activeProps`), not state the
shell tracks, and it carries `aria-current="page"` as well as a colour. Each
link clears the 44px touch floor.

**Adding an item:** add a `RouteMeta` entry in `src/app/routeMeta.ts`, with a
`titleKey` that exists in both languages. Nothing else.

## The header controls

| | Stored | Rationale |
|---|---|---|
| `GlobalSearch` | — | A real `role="search"` form that navigates to `/catalog/ingredients?search=…`. Absent entirely without `catalog.view_catalog`: a box that refuses on submit is worse than no box |
| `NotificationsMenu` | — | Example alerts, labelled a preview. Nothing in it is actionable, because there is no alert system behind it |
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
