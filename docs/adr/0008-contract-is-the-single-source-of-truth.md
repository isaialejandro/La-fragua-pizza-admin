# ADR-0008: The OpenAPI contract is the single source of truth for the client

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0
- **Amends:** the plan's TypeScript pin (§2 of `docs/plan/la-fragua-plan-v2.md`)

## Context

The SPA needs types for every API response. There are three ways to get them,
and only one of them cannot drift:

1. **Hand-written interfaces** in the frontend. Drifts silently the first time
   the backend adds a field.
2. **Hand-written Zod schemas**, which the project's TypeScript rules would
   normally call for at a boundary. Gives runtime validation, but is still a
   second description of the API maintained by hand.
3. **Generated from the server's own OpenAPI contract.** One description, and a
   regeneration step that can be enforced.

This is not hypothetical. While wiring the client up, the generated types
revealed that the committed contract was **wrong**: `EnvelopeMixin` wraps every
response in `{success, data, error, meta}` at runtime, but drf-spectacular's
default `AutoSchema` described the *unwrapped* body. So the contract claimed
`ingredients_retrieve` returned an `Ingredient` when it actually returned an
envelope around one.

Nothing caught it. The backend tests asserted the runtime shape and passed. The
schema generated cleanly under `--fail-on-warn`. It surfaced only because
generating a client forces the contract to be read as a specification rather
than as documentation. Fixing that then exposed a second bug: paginated
responses were being wrapped twice, burying the array at `data.data`.

## Decision

**`backend/schema.yml` is the contract, it is committed, and it is generated —
never edited.** `frontend/src/api/schema.d.ts` is generated from it and also
committed. CI regenerates both and fails on any diff, so a stale client is a
red build rather than a runtime surprise.

`make api-client` regenerates the pair in one step.

**drf-spectacular is taught the envelope** in `apps/core/api/schema.py`, as an
`AutoSchema` subclass applied globally, rather than with a per-view
`@extend_schema(responses=...)`. A per-view declaration is something a future
endpoint can forget, and forgetting it produces a contract that lies instead of
a build that fails. Paginated responses are detected and left alone so they are
not enveloped twice.

**Contract tests compare the generated schema against live responses**
(`apps/core/tests/test_schema_contract.py`), including a sweep asserting every
200 response is enveloped. That is the assertion that would have caught the
original bug, and it is the one that was missing.

**No hand-written Zod schemas for API responses.** This is a deliberate
departure from the project's TypeScript rules, and the reason is this ADR's
whole subject: a second hand-maintained description is the thing that drifts.
Generated types cannot check at runtime, so the runtime check lives in one
place — `unwrap` in `src/api/errors.ts` verifies the envelope's own shape and
refuses anything else. Zod returns the moment a boundary is genuinely untyped,
such as a Telegram webhook payload in Slice 6.

### TypeScript version

Pinned to **5.9.3**, which is neither the latest nor the version the plan named:

- typescript-eslint 8.75.0 peer-requires `typescript >=4.8.4 <6.1.0`, so
  TypeScript 7 would cost type-aware linting. The plan recorded this and pinned
  6.0.3.
- openapi-typescript 7.13.0 — the latest, with no 8.x — peer-requires
  `typescript ^5.x`. So 6.0.3 is unusable alongside the codegen tool this whole
  ADR depends on.

5.9.3 is the only version satisfying both. The codegen tool is the binding
constraint, and that is the right thing to bind on.

## Consequences

**Good.** A backend field rename becomes a frontend compile error. Decimal
fields arrive typed as `string`, so the precision the backend protects is not
quietly lost to a float in the client. The error envelope is typed, so
`error.code` is branchable.

**Bad.** Two generated files are committed, which makes some diffs noisy, and a
backend API change is not complete until `make api-client` has been run. CI
enforcing the diff is what makes that a reliable annoyance rather than an
occasional one.

**Also.** The contract tests prove only that the *shape* agrees. They do not
prove semantics, and nothing here replaces reading the response.

## Alternatives rejected

- **Hand-written types or Zod schemas.** See above; drift is the failure mode
  this ADR exists to prevent.
- **Generating the client at build time instead of committing it.** Removes the
  diff noise and removes the review signal with it: a contract change becomes
  invisible in the pull request.
- **A heavier generator** (openapi-generator, Orval) producing hooks as well as
  types. More machinery than three endpoints justify, and the hand-written
  TanStack hooks are where the retry and envelope decisions live anyway.

## Implemented by

- `backend/apps/core/api/schema.py` — `EnvelopeAutoSchema`
- `backend/apps/core/api/envelope.py` — the shared OpenAPI fragments
- `backend/apps/core/tests/test_schema_contract.py`
- `frontend/src/api/{schema.d.ts,client.ts,errors.ts,queries.ts}`
- `.github/workflows/ci.yml` — the `contract` and `frontend` jobs
- `Makefile` — `make api-client`
