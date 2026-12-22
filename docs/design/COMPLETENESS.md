# Completeness checklist: forms and details per screen

Every item is either drawn in the mockup, or marked **deferred** with a reason.
Nothing is left implicit.

## Register (Caja)

| Item | Kind | Status |
|---|---|---|
| Order type: Mesa / Para llevar / A domicilio | segmented control | in mockup |
| Table number (required when Mesa) | select, with validation message | in mockup |
| Customer name and phone (optional) | form fields | in mockup |
| Delivery address (required when A domicilio) | textarea | in mockup |
| Order notes (free text) | textarea | in mockup |
| Product options: size, extras, line note | dialog form | in mockup |
| Line quantity, merged per identical configuration | stepper | in mockup |
| Discount percentage, with a cap message | number field | in mockup |
| Tax line showing its rate | display | in mockup |
| Tip: presets and custom | chips and field | in mockup |
| Payment method: cash, card, transfer | toggle group | in mockup |
| Cash tendered, change, shortfall | field and display | in mockup |
| Print ticket option | checkbox | in mockup |
| Void or clear ticket, with confirmation | button and confirm | in mockup |
| Sold-out product | disabled tile | in mockup |
| Shift and cash drawer status | header detail | deferred: needs cash-drawer data |
| Split bill | dialog | deferred: needs a design decision |

## Dashboard (Resumen)

| Item | Kind | Status |
|---|---|---|
| Day figures with comparison to last week | stat tiles | in mockup |
| Hourly sales chart with accessible table | chart | in mockup (chart labels); table in app |
| Open tickets | table | in mockup |
| Stock alerts | list | deferred: stock is not in this mockup set |
| Date selector | control | deferred: needs a date-range decision |

## Kitchen (Cocina)

| Item | Kind | Status |
|---|---|---|
| Three stages with counts | columns | in mockup |
| Elapsed time, late threshold | text and outline | in mockup |
| Item notes and modifiers | list | in mockup |
| Mark stage advanced | button per ticket | deferred: interaction to design in app |

## Global

| Item | Kind | Status |
|---|---|---|
| Preview marker on every screen | badge | in mockup |
| Theme toggle | button | in mockup |
| Keyboard escape from dialogs | behaviour | in mockup |
| Empty, error and loading states | copy | partly: empty in register; the rest in app |
