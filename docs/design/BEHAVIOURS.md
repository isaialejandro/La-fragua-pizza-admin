# Reusable behaviours

Everything here is part of the template. Each item says what it does, how to
turn it on from HTML, and what proves it still works.

Source files: `frontend/src/styles/components.css` (look),
`docs/design/mockups/src/app.js` (behaviour), `frontend/src/lib/validate.ts`
(rules).

## Dialogs with the smoke transition

- **Use:** `<button data-open="#id">` opens the dialog `#id`. A `.scrim` with a
  `.dialog` inside is a dialog. `[data-close]` closes it.
- **Behaviour:** the dialog rises out of a haze on open and dissolves on close.
  It is only hidden when the exit has finished. Escape closes the top dialog. A
  click on the backdrop closes it. Reduced motion gets a short fade.
- **From script:** `openScrim("#id")` and `closeScrim(element)`.
- **Check:** open a dialog; `class` reads `scrim is-opening` for about 400 ms,
  then `scrim`. Close it; `scrim is-closing`, then `hidden`.

## Form validation

- **Use:** `data-rules="required phone"` on a field. Rules: `required`, `email`,
  `phone`, `rfc`, `integer`, `decimal`, `money`, `time`, `date`, `percent`,
  `range`, `dateOrder`. Limits: `data-min`, `data-max`, and `data-before="#id"`
  for a start date that must not follow another.
- **Behaviour:** a confirm button in a dialog (`footer .btn.primary[data-close]`)
  closes the dialog only when every field in it is valid. Invalid fields get
  `aria-invalid`, a message under them, and focus moves to the first one. A field
  re-checks as you leave it and as you type.
- **Messages:** keyed by error code in `MSG` (app.js) and `MESSAGES`
  (validate.ts). Both are Spanish; the app uses its own i18n keys.
- **Check:** `docs` lists each screen's rules in
  `docs/validation.md`. In the browser, submit an empty dialog; it stays open and
  names the required fields.
- **Tests:** `frontend/src/lib/validate.test.ts` (19 tests).

## Calendar picker

- **Use:** any `<input type="date">` or `<input type="datetime-local">`. The
  build converts them in place; the HTML does not change.
- **Behaviour:**
  - Calendar only. Typing and pasting are blocked; a value comes from the calendar.
  - Opens on click, Enter, Space or the down arrow. Arrow keys move through days,
    Page Up and Page Down move by month, Enter picks, Escape closes.
  - The field shows the date as "24 dic 2026" (and "24 dic 2026 · 18:30" for
    datetime). The stored value stays ISO (`2026-12-24`, `2026-12-24T18:30`), so
    checks and date order read the same value.
  - Datetime fields add hour and minute choices; the popover stays open until a
    day is picked or it is closed.
  - The popover is placed on the page, above or below the field, so a dialog
    cannot clip it.
  - An error message is placed after the picker box, so the calendar icon does not move.
  - Fields in a row start their content at the top, so a taller neighbour cannot
    shift them (`.field { align-content: start }`).
- **Check:** pick a day; the field shows the formatted date, the popover closes
  (date) or stays open (datetime). Type a letter; nothing appears.
- **Limit:** the popover itself is drawn in the palette, but the browser's own
  time input is still native.

## Searchable lists

- **Use:** `<select data-combo data-placeholder="Buscar …">`. Give the select a
  `data-rules` attribute if it is required.
- **Behaviour:** the select becomes a text field that filters its options as you
  type, accent-insensitive. Arrow keys move, Enter chooses, Escape closes, and a
  message says when nothing matches. The chosen value stays in the hidden select,
  so the form reads it as before. Typed text that matches no option is cleared on
  leaving the field.
- **Check:** type part of a name; the list narrows; Enter selects it; type nonsense;
  "Ningún resultado" appears.

## File picker

- **Use:** a `<label class="file-pick">` containing a `<span class="btn-file">`,
  a `<span class="file-name" data-file-for="id">` and `<input id="id" type="file">`.
- **Behaviour:** a Spanish button, the chosen file name beside it, and the native
  input stays focusable. The name shows "Ningún archivo seleccionado" until a file is chosen.
- **Check:** choose a file; its name replaces the placeholder text.

## Search boxes

- **Use:** `<label class="search">` with an icon and `<input type="search">`, and
  `data-filter="#list" data-count="#counter"` on the input to filter a list of
  `[data-search]` rows live.
- **Behaviour:** same height, border, surface and text as every other input.
- **Check:** type; rows outside the match hide; the counter updates.

## Tables on phones

- **Use:** `<table class="tbl">` with a `data-label` on every cell. Cells with no
  label use `class="noLabel"`.
- **Behaviour:** under 768px the header disappears and each row becomes a card.
  Each cell is a label on the left and its value, right-aligned, on the right;
  a two-line value stays together.
- **Check:** resize below 768px; a client card shows its name on the right.

## Theme

- **Use:** a button with `data-theme-toggle`.
- **Behaviour:** follows the operating system until the person chooses; then the
  page remembers the choice for the visit. The button is labelled with its action.
- **Check:** toggle; every surface, text and state colour changes, and nothing is
  left light on dark or dark on light.

## Verification checklist

Run these before a release:

1. `cd frontend && npx vitest run src/lib/validate.test.ts src/styles/tokens.contrast.test.ts` passes.
2. `cd docs/design/mockups && python3 build.py` rebuilds every page without errors.
3. Each dialog opens and closes with the smoke transition.
4. Each date field: calendar only, formatted display, icon stays put on an error.
5. Each long list: searchable, Enter selects, nonsense shows the empty message.
6. Each file field: Spanish label, file name shown.
7. Each form: an empty submit is refused, and the first invalid field is focused.
8. Phone width (375px): tables become cards and the cards read correctly.
9. Light and dark themes: no undefined colour and no mismatched surface.
