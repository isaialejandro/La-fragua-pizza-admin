# Spec: [Feature / Slice Name]

- **Status:** Draft | Approved | Implemented
- **Slice / Roadmap Ref:** [e.g., Slice 0 Debt / Slice 1 Inventory]
- **Branch:** `feature/<scope>` | `refactor/<scope>`
- **Related ADRs:** [e.g., ADR-0007, ADR-0008, ADR-0011]

---

## 1. Problem & Goal
> 2–3 sentences describing the user/operator problem and the observable outcome once shipped.

## 2. Scope Boundaries (Critical Guardrail)
- **In Scope:**
  - [Exact screen, endpoint, or behavior being built/changed]
- **Out of Scope (Non-Goals):**
  - [Explicitly list what NOT to touch—prevents agent scope creep]
- **Must Not (Hard Invariants):**
  - No hardcoded hex colors or inline `style={{...}}`
  - No new `@mantine/*` imports
  - No `Number()` on decimal money strings (use integer cents via `frontend/src/lib/money.ts`)
  - No client-only permission gates (server is authoritative per ADR-0007)
  - No model switches without explicit owner approval

## 3. Contracts & Interfaces
- **Backend / OpenAPI Impact:** [None | List models, serializers, ViewSet actions, Group permissions, and confirm `make api-client` regeneration]
- **Frontend Routes & Components:** [Routes in `routeMeta.ts`, template components (`PageHeader`, `FormModal`, `SmokeDialog`, etc.)]
- **Validation Rules (`frontend/src/lib/validate.ts`):** [Map each form field to its `validate.ts` rule and confirm parity with server serializer]
- **i18n Keys (`frontend/src/i18n/messages.ts`):** [Confirm all new labels, errors, and aria-labels added in both `es` and `en`]
- **Data Mode:** [Real API | Preview using `frontend/src/mock/shop.ts` + `<PreviewBadge />`]

## 4. Acceptance Scenarios (Stable IDs for Tests)
| ID | Scenario (WHEN / THEN) | Verification |
|---|---|---|
| AC-01 | WHEN [user/role performs action], THEN [observable outcome]. | Automated (Vitest / Django) |
| AC-02 | WHEN [invalid input is submitted], THEN [inline i18n error shows before network call; server rejects if bypassed]. | Automated + Manual |
| AC-03 | WHEN [unauthorized role hits endpoint], THEN [server returns 403]. | Django Test |
| AC-04 | WHEN [viewed at 1440×900, 1024×768, and 390×844 in Light & Dark mode with `es` active], THEN [no overflow, ≥44px touch targets, valid WCAG contrast, zero console/network errors]. | Playwright MCP |

## 5. Open Questions / Stop Triggers
- [List any ambiguity here. The agent MUST stop and ask before guessing.]

---

## 6. Implementation Plan (Filled in `/ecc:plan` before coding)
1. **Files to Modify / Create:** [Exact paths]
2. **Test Plan:** [Backend tests (≥98% coverage), Frontend tests (≥80%, MSW, `vitest-axe`)]
3. **Docs to Update:** [`docs/USER-GUIDE.md`, `CONTEXT.md`, or new ADR]
4. **Definition of Done:**
   - [ ] `make check-all` passes green
   - [ ] Playwright MCP visual & logic walkthrough verified (screenshots inspected)
   - [ ] Diff reviewed with `/ponytail-review` and `/code-review`