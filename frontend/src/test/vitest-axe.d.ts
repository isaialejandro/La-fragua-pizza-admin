/**
 * Matcher types for vitest-axe.
 *
 * vitest-axe 0.1.0 registers `toHaveNoViolations` at runtime but ships no type
 * augmentation for vitest 5, so without this the matcher is a type error at
 * every call site.
 */

import "vitest";

declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface Assertion<T = unknown> {
    toHaveNoViolations(): void;
  }

  interface AsymmetricMatchersContaining {
    toHaveNoViolations(): void;
  }
}
