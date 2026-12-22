# Design system

**Owns:** the palette, the type scale, spacing, motion, and the shared state
components.
**Source:** `src/styles/tokens.css`, `src/theme.tsx`, `src/components/`

## Two rules

1. **A component never holds a raw hex.** It reads a semantic token —
   `--surface`, `--text`, `--action`, `--state-*`. That is what makes the dark
   theme a token file rather than an audit.
2. **Each state colour is three tokens, not one.** `--state-X` is the fill,
   `--state-X-ink` is what may be written *on* that fill, and `--state-X-text`
   is the colour for a coloured word on the page. One value used three ways is
   how contrast bugs ship: `--state-warn-ink` is dark on purpose, because white
   on honey is 1.8:1.

Every value in `tokens.css` was computed against WCAG 2.2 AA and the ratio is
written next to it in the file — and `tokens.contrast.test.ts` re-computes all
49 pairs from the stylesheet on every run, because a contrast claim nobody can
check is a contrast claim nobody maintains. That test also asserts that every
`var(--x)` used anywhere is declared, which caught `--space-5`, a token that
never existed.

## Tokens

The direction is **terracotta editorial**: baked clay, paper and olive. A
pizzeria is a warm room with a fire in it, and the till should not look like a
cloud console. Light-first, because the room it runs in is lit.

### Surfaces and ink

| Token | Light | Dark |
|---|---|---|
| `--canvas` | `#fbf7f2` warm paper | `#161412` |
| `--surface` | `#efeae3` linen | `#1f1c19` |
| `--surface-raised` | `#ffffff` | `#27231f` |
| `--surface-sunken` | `#e9decf` kraft | `#0f0e0c` |
| `--text` | `#1f1c19` roasted wood — 15.98 on canvas | `#efeae3` — 15.84 |
| `--text-muted` | `#6b5546` — 6.53 | `#a59c92` — 6.40 |

The dark surface **is** the light theme's ink, and the dark text **is** its
linen. Reusing the hues across the boundary is what makes the two themes read
as one room under two lights rather than two palettes — and a test asserts it,
so it cannot be refactored away by accident.

### Action, state, lines

| Token | Light | Dark | Use |
|---|---|---|---|
| `--action` | `#a8402a` terracotta — 5.74 | `#d98762` ember — 6.32 | Interactive |
| `--action-hover` / `--action-contrast` / `--action-wash` | `#8e3522` / `#fff8f2` (5.82) / `#f7e4dc` | | |
| `--accent` | `#5f7239` olive — 4.98 | `#a8bd7e` — 8.08 | The second voice |
| `--state-ok` / `-warn` / `-err` | `#5f7239` / `#b9801f` / `#c0392b` — 4.98 / 3.19 / 5.10 | | **Fills** |
| `--state-*-ink` | canvas / **dark ink** / canvas | all canvas | **Written on the fill** |
| `--state-*-text` | 5.75 / 5.33 / 5.74 | same as fills | **Words on the page** |
| `--border-interactive` | `#8a7260` — 4.23 / 3.82 / 4.51 | `#8f867c` — 5.31 | Anything whose boundary carries meaning |
| `--border` | `#e4d8c8` | `#332e29` | Decorative only; WCAG-exempt, quiet on purpose |
| `--rule` | `#c9b7a1` | `#4a433c` | The editorial hairline under a heading |

Action warms from clay to ember across the boundary, because clay darkens and
fire does not. In dark, every state fill is light, so all three inks are the
canvas.

Mantine gets five ramps, not three: `terracotta`, `olive`, `clay`, `chili`
(destructive) and `honey` (warning). A stock Mantine `color="red"` is
off-palette, and `color="orange"` is the single clearest tell that a screen was
assembled rather than designed.

### Type

`--text-micro` `.6875rem` · `--text-small` `.8125rem` · `--text-body`
`.9375rem` · `--text-lead` `1.0625rem` · `--text-subhead` `1.25rem` ·
`--text-title`, `--text-display` and `--text-figure` (all `clamp()`-fluid).

The scale is deliberately wide. Editorial hierarchy comes from the *jump*
between sizes, not from making everything a slightly different grey.

**Two faces, self-hosted from npm, both SIL OFL** — so nothing is fetched from
a third party at runtime, which is what the offline requirement in Slice 5
actually demands. A font served from the origin alongside the bundle is not the
liability a Google Fonts link would be.

| | Face | Served | Used for |
|---|---|---|---|
| `--font-display` | **Fraunces** (weight axis) | 36 kB latin | `h1`–`h3`, the wordmark, large figures |
| `--font-sans` | **Instrument Sans** (weight axis) | 30 kB latin | everything else |
| `--font-numeric` | system monospace | 0 kB | money and quantity **columns** |

66 kB for the pair. The build also emits `latin-ext` and `vietnamese` subsets,
but `unicode-range` means a Spanish or English UI never downloads them. Spanish
accents live in `latin`.

`h1`, `h2` and `h3` take the display face globally, set once in `tokens.css`,
so no component repeats it. A heading in the body face is the single biggest
reason an interface reads as generic.

**Numeric columns are tabular everywhere.** `.numeric` is the monospace stack,
which is tabular by construction. A proportional face is only tabular if it
happens to ship `tnum`, and that is not something to leave to chance in a
column of prices — a receipt in mono is the right reference anyway.

**One large figure is a headline, not a column.** `.figure` is the display face
with `tabular-nums`, for the register total and the stat tiles. `.numeric` in
tables, `.figure` for one big number.

**`.eyebrow`** is the small spaced uppercase line above a title: the editorial
signal that says "this is a section of something" without spending a heading
level on it.

### Spacing, radius, motion

`--space-1` … `--space-12` on a 4px base. `--radius-sm|md|lg` = 3/6/10px.

`--touch-min: 2.75rem` — **44px, non-negotiable on the shop tablet.**

Motion enters unhurried and leaves quickly: `--duration-enter` 200ms with
`--ease-out`, `--duration-exit` 140ms with `--ease-in`. `prefers-reduced-motion`
is honoured globally. The one exception is `.row-settle`, the 600ms highlight
on a row that was just created or edited — it is information, not decoration.

### Utilities

`.skip-link` · `.visually-hidden` · `.numeric` · `.row-settle`, plus a
`:focus-visible` ring on everything. Keyboard users are not an edge case.

### `.press`

The pressable-surface class: product tiles, and anything else a finger lands
on. Hover lifts 1px with a terracotta edge, active settles back into the action
wash, disabled dims and loses its shadow.

A class and **not** a style prop, because inline styles cannot express
`:hover` or `:active` — and an interface where pressing does nothing feels like
a picture of an interface. The lift is dropped under `prefers-reduced-motion`;
the colour change stays, because that is the actual feedback.

Use it only on something genuinely pressable. A hover state on a card that does
nothing is a lie.

## The Mantine theme

`theme.tsx` mirrors `tokens.css` rather than replacing it. CSS owns the palette;
the theme hands Mantine the parts it needs so its components inherit the
system instead of looking like stock Mantine.

- Five colour tuples: `terracotta` (the action colour), `olive` (the accent),
  `clay` (surfaces and ink as one ramp), `chili` (destructive) and `honey`
  (warning). **Index 6 is the light value and index 5 the dark** — exactly the
  measured values; the rest are steps around them. Hence
  `primaryShade: { light: 6, dark: 5 }`.
- `fontFamily`, `fontFamilyMonospace` and **`headings.fontFamily`** point at
  the CSS variables, so every Mantine `Title` gets the display face without a
  prop.
- `spacing` maps Mantine's `xs…xl` onto `--space-*`.
- **Component defaults enforce the touch floor.** Mantine's default `sm`
  control is 36px, which fails WCAG 2.2 target size on a tablet in a kitchen;
  `md` is the floor for `Button`, `TextInput`, `PasswordInput`, `Select`,
  `NumberInput` and `Pagination`, and `lg` for `ActionIcon`.

Adding a new tappable Mantine component? Add its default here too, or it
arrives at 36px.

Note that only those five exist as custom colours. Mantine's built-in names
(`red`, `orange`, `gray`) still resolve, which is the trap: they are
off-palette and `color="orange"` is the single clearest tell that a screen was
assembled rather than designed. Use `chili` for destructive and `honey` for
warning.

**Passing a colour that is neither built-in nor ours is silently wrong.** It
has happened twice: `iron` and `ember` left behind after one palette change,
and `basalt` left dangling after this one when the ramp was renamed to `clay`.
A grep for `color="` after any palette change is two seconds well spent.

## State components

`src/components/StateMessage.tsx` holds the three states every data view has
to render honestly. They are one module because they share layout, and
because splitting them encourages skipping one. **An error state that silently
renders nothing is the failure mode this guards against.**

| Component | Notes |
|---|---|
| `TableSkeleton` | `aria-busy`, `aria-live="polite"`, 44px rows so the layout does not jump |
| `ErrorState` | Operator-facing message, the **correlation id**, and a retry button *only* where retrying could work — a refusal gets none. `role="alert"` |
| `EmptyState` | Title, a hint that says what to do next, optional action |

Surfacing the correlation id is the whole point of `ErrorState`: it is the
one string that ties what the operator saw to the server log line, and
without it a report is "it broke".

## Layout and display components

| Component | Notes |
|---|---|
| `PageHeader` | Eyebrow, `h1`, caption, actions, preview badge. Renders a `div`, not a `<header>`: the site banner is the only banner landmark. Does **not** draw breadcrumbs — the shell does |
| `SectionCard` | A titled panel. `order` sets the heading level so a page keeps one `h1`; `flush` removes padding for a table |
| `StatTile` | A figure with a label and an optional trend. The trend is an arrow **and** a signed number, never a colour alone; `upIsBad` flips the tone for a figure where rising is worse |
| `StatusBadge` | A state as a fill plus a dot, `Tone = "ok" \| "warn" \| "err" \| "neutral"` |
| `PreviewBadge` | Marks a screen that runs on example data |
| `Icon` | 26 hand-drawn icons on a 24 grid, in `src/components/icons/Icon.tsx`. `aria-hidden` unless given a `title`. No icon dependency: 26 paths cost less than a package |

## Charts

`BarChart` and `DonutChart` in `src/components/charts/` are plain SVG — no
charting library, because two shapes do not earn one. The picture is
`aria-hidden` and the same numbers appear in a `visually-hidden` table beside
it, so the figures are available to a screen reader rather than locked inside a
graphic.

Neither reassigns anything during render: `DonutChart` precomputes each slice's
start as a fraction of the ring before drawing.

## Tables

Every action column needs a header cell with a `visually-hidden` label. An
empty `<th>` is an axe violation (`empty-table-header`) and a screen reader
announces the column with nothing at all.

## Checklist for a new component

- [ ] Semantic tokens only — no hex, and no Mantine colour outside
      `terracotta`, `olive`, `clay`, `chili`, `honey`
- [ ] Tappable targets ≥ `--touch-min`
- [ ] State colours: fill, `-ink` and `-text` are three different tokens
- [ ] Hover, focus and press states that were designed, not defaulted
- [ ] Headings in the display face; columns of figures in `.numeric`
- [ ] Focus visible; reachable by keyboard in a sensible order
- [ ] Information never carried by colour alone
- [ ] Strings through `t()` — see [i18n.md](i18n.md)
- [ ] Loading, error and empty all rendered
- [ ] Works in both themes — check, do not assume
- [ ] Covered by a test, and by `axe` if it is a whole screen
