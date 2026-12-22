# 0011. Validation: the server decides; the client mirrors the same rules

Status: accepted, 2026-12-22.

## Context

Forms in the app had two validation styles. The catalogue forms left every
check to the server and showed its field errors. The sign-in and reset forms
checked a few things in the browser. Neither was wrong, but they disagreed about
where a rule lives, and the design mockups had started drawing validation
messages that the app did not produce.

## Decision

1. **The server is the authority.** Every rule that protects data lives in the
   backend serializers and models, and a request that breaks one is refused with
   a field error in the API envelope (ADR-0008). Nothing the browser does can
   weaken that.
2. **The client mirrors the same format and range rules** in
   `frontend/src/lib/validate.ts`, so the operator sees "Escribe un teléfono de
   10 dígitos" before submitting, not after a round trip.
3. **The rules are written once.** `validate.ts` is tested, and the design
   mockups compile the same file (`docs/design/mockups/build.py`), so the browser
   checks in the mockups and the app cannot drift.
4. **Rules state codes, not sentences.** The screen maps a code to its message
   in the operator's language.
5. **A client rule that the server does not enforce is a bug**, not a shortcut.
   The mirror is allowed to be stricter only where the server is stricter too.

## Consequences

- Catalogue forms gain immediate feedback. Their server field errors still take
  precedence when they come back.
- A rule change is made in two places at most: `validate.ts`, and the server
  serializer it mirrors. The test suite on each side is the check that they agree.
- Checks that need the database (uniqueness, existence, "a registered RFC") stay
  on the server only. The client never claims to know them.

## Alternatives rejected

- **Server only.** Correct, but every typo costs a round trip, and a tablet on
  shop wifi pays for it on every form.
- **Client only.** Never acceptable: the browser is outside our control.
- **A schema library (zod, yup) in the client.** A dependency for about a dozen
  small functions. The rules are short enough to read in one sitting.
