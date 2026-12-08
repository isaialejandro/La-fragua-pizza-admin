/**
 * Vitest setup.
 *
 * jsdom is missing a few browser APIs that Mantine relies on. Stubbing them
 * here rather than in each test keeps the stubs in one place and the tests
 * about behaviour.
 */

import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";

import { server } from "./server";

expect.extend(axeMatchers);

// `error` rather than `warn`: a request no handler covers is a test quietly
// talking to nothing, which is worse than a failure. (MSW 3 renamed this
// option from onUnhandledRequest.)
beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

// Mantine reads matchMedia for responsive props and colour-scheme detection.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// ResizeObserver is used by Mantine's ScrollArea and Table.ScrollContainer.
class ResizeObserverStub {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

Object.defineProperty(window, "ResizeObserver", {
  writable: true,
  value: ResizeObserverStub,
});
