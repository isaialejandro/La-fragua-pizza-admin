# Design system

**Owns:** the palette, the type scale, spacing, motion, and the shared state
components.
**Source:** `src/styles/tokens.css`, `src/theme.ts`, `src/components/`

## Two rules

1. **A component never holds a raw hex.** It reads a semantic token —
   `--surface`, `--text`, `--action`, `--state-*`. That is what makes the dark
   theme a token file rather than an audit.
2. **The three state colours pass as fills and fail as text.** Chips, bars,
   dots and badges use `--state-*`; coloured words use `--state-*-text`,
   separate darker variants that clear 4.5:1.

Every value in `tokens.css` was measured against WCAG 2.2 AA and the ratio is
written next to it in the file, because a contrast claim nobody can check is
a contrast claim nobody maintains.

## Tokens

### Surfaces and ink

| Token | Light | Dark |
|---|---|---|
| `--canvas` | `#f5f7f6` cool travertine | `#141918` |
| `--surface` | `#e8ecea` | `#1e2424` |
| `--surface-raised` | `#ffffff` | `#27302f` |
| `--surface-sunken` | `#dfe4e2` | `#0f1413` |
| `--text` | `#1e2424` basalt — 14.6 on canvas | `#e8ecea` — 14.9 |
| `--text-muted` | `#606b6b` — 5.1 | `#7f8d8d` — 5.2 |

The dark surface **is** the light theme's ink, and the dark text **is** its
card colour. Reusing the hues across the boundary is what makes the two
themes read as one system rather than two palettes.

### Action, state, lines

| Token | Light | Dark | Use |
|---|---|---|---|
| `--action` | `#2f6f73` mineral teal — 5.4 | `#40979c` — 5.2 | Interactive |
| `--action-hover` / `--action-contrast` / `--action-wash` | | | |
| `--state-ok` / `-warn` / `-err` | olive / olive-oil / Calabrian chili | | **Fills only** |
| `--state-ok-text` / `-warn-text` / `-err-text` | 4.64 / 4.69 / 4.67 | same as fills | **Words** |
| `--border-interactive` | `#687472` — 4.07 / 3.25 | | Anything whose boundary carries meaning |
| `--border` | `#dde3e1` | `#2e3836` | Decorative only; WCAG-exempt, quiet on purpose |

In dark, the state fills already clear 4.5:1, so the `-text` variants are the
same colours — kept as distinct tokens so components need no branching.

### Type

`--text-micro` `.6875rem` · `--text-small` `.8125rem` · `--text-body`
`.9375rem` · `--text-lead` `1.0625rem` · `--text-title` and `--text-display`
(both `clamp()`-fluid).

**No webfont is loaded.** The shop runs on a tablet with unreliable
connectivity and the app must work offline from Slice 5, so a font that may
not arrive is a liability. Hierarchy comes from scale, weight and
letter-spacing (`--tracking-tight`, `--tracking-wide`).

> The typography spec is still open in the plan. `--font-sans` is the system
> stack and `--font-numeric` a monospace stack; both are placeholders a real
> spec would replace.

**Numeric columns are tabular everywhere.** The `.numeric` class sets
`font-variant-numeric: tabular-nums`. A column of quantities read by scanning
is unreadable with proportional figures.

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

## The Mantine theme

`theme.ts` mirrors `tokens.css` rather than replacing it. CSS owns the palette;
the theme hands Mantine the parts it needs so its components inherit the
system instead of looking like stock Mantine.

- Two colour tuples: `mineral` (the action colour) and `basalt` (surfaces and
  ink as one ramp). **Index 6 is the light action value and index 5 the dark**
  — exactly the measured values; the rest are steps around them. Hence
  `primaryShade: { light: 6, dark: 5 }`.
- `fontFamily` and headings point at the CSS variables.
- `spacing` maps Mantine's `xs…xl` onto `--space-*`.
- **Component defaults enforce the touch floor.** Mantine's default `sm`
  control is 36px, which fails WCAG 2.2 target size on a tablet in a kitchen;
  `md` is the floor for `Button`, `TextInput`, `PasswordInput`, `Select`,
  `NumberInput` and `Pagination`, and `lg` for `ActionIcon`.

Adding a new tappable Mantine component? Add its default here too, or it
arrives at 36px.

Note that only `mineral` and `basalt` exist as custom colours. Mantine's
built-in names (`red`, etc.) still resolve; any other string does not. Passing
a colour that is neither is silently wrong — it happened once, with `iron` and
`ember` left behind after the palette changed.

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

## Checklist for a new component

- [ ] Semantic tokens only — no hex, no Mantine colour that is not `mineral`,
      `basalt` or a built-in
- [ ] Tappable targets ≥ `--touch-min`
- [ ] State colours as fills; `--state-*-text` for words
- [ ] Focus visible; reachable by keyboard in a sensible order
- [ ] Information never carried by colour alone
- [ ] Strings through `t()` — see [i18n.md](i18n.md)
- [ ] Loading, error and empty all rendered
- [ ] Works in both themes — check, do not assume
- [ ] Covered by a test, and by `axe` if it is a whole screen
