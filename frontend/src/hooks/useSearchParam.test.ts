import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { usePageParam } from "./useSearchParam";

function setUrl(search: string): void {
  window.history.replaceState(null, "", `/ingredientes${search}`);
}

describe("usePageParam", () => {
  beforeEach(() => {
    setUrl("");
  });

  it("defaults to page 1 with no parameter", () => {
    const { result } = renderHook(() => usePageParam());

    expect(result.current[0]).toBe(1);
  });

  it("reads the page from the URL", () => {
    setUrl("?page=4");

    const { result } = renderHook(() => usePageParam());

    expect(result.current[0]).toBe(4);
  });

  it.each([
    ["not a number", "?page=abc"],
    ["zero", "?page=0"],
    ["negative", "?page=-3"],
    ["a fraction", "?page=1.5"],
    ["empty", "?page="],
  ])("falls back to 1 for %s rather than throwing", (_label, search) => {
    setUrl(search);

    const { result } = renderHook(() => usePageParam());

    expect(result.current[0]).toBe(1);
  });

  it("writes the page into the URL", () => {
    const { result } = renderHook(() => usePageParam());

    act(() => {
      result.current[1](3);
    });

    expect(window.location.search).toBe("?page=3");
    expect(result.current[0]).toBe(3);
  });

  it("omits the parameter for page 1 instead of writing ?page=1", () => {
    setUrl("?page=5");
    const { result } = renderHook(() => usePageParam());

    act(() => {
      result.current[1](1);
    });

    expect(window.location.search).toBe("");
    expect(result.current[0]).toBe(1);
  });

  it("preserves other search parameters", () => {
    setUrl("?categoria=lacteos");
    const { result } = renderHook(() => usePageParam());

    act(() => {
      result.current[1](2);
    });

    const params = new URLSearchParams(window.location.search);
    expect(params.get("categoria")).toBe("lacteos");
    expect(params.get("page")).toBe("2");
  });

  it("follows a browser back navigation", () => {
    const { result } = renderHook(() => usePageParam());

    act(() => {
      result.current[1](2);
    });
    expect(result.current[0]).toBe(2);

    // Simulate the back button: restore the URL, then fire popstate.
    act(() => {
      window.history.replaceState(null, "", "/ingredientes");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(result.current[0]).toBe(1);
  });

  it("supports a custom parameter name", () => {
    setUrl("?p=7");

    const { result } = renderHook(() => usePageParam("p"));

    expect(result.current[0]).toBe(7);
  });
});
