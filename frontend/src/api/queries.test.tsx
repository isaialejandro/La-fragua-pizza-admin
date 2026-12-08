import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http } from "msw";
import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";

import { createTestQueryClient } from "@/test/renderWithProviders";
import { API, failJson, makeIngredient, okJson, server } from "@/test/server";

import { queryKeys, useCategories, useIngredient } from "./queries";

function withClient() {
  const queryClient = createTestQueryClient();

  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("queryKeys", () => {
  it("varies by list parameters so pages cache separately", () => {
    expect(queryKeys.ingredients({ page: 1 })).not.toEqual(queryKeys.ingredients({ page: 2 }));
  });

  it("is stable for the same parameters", () => {
    expect(queryKeys.ingredients({ page: 3 })).toEqual(queryKeys.ingredients({ page: 3 }));
  });

  it("treats no parameters as an empty object rather than undefined", () => {
    expect(queryKeys.ingredients()).toEqual(["ingredients", {}]);
  });

  it("keys a single ingredient by id", () => {
    expect(queryKeys.ingredient(7)).toEqual(["ingredients", 7]);
  });
});

describe("useIngredient", () => {
  it("returns a single row unwrapped from the envelope", async () => {
    server.use(http.get(API.ingredient, () => okJson(makeIngredient({ id: 7, name: "Orégano" }))));

    const { result } = renderHook(() => useIngredient(7), { wrapper: withClient() });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.name).toBe("Orégano");
    expect(result.current.data?.par_qty_base).toBe("50000.000");
  });

  it("surfaces a 404 as an ApiError with the stable code", async () => {
    server.use(http.get(API.ingredient, () => failJson(404, "not_found", "No existe.")));

    const { result } = renderHook(() => useIngredient(999), { wrapper: withClient() });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.code).toBe("not_found");
  });

  it("does not retry a 404", async () => {
    let calls = 0;
    server.use(
      http.get(API.ingredient, () => {
        calls += 1;
        return failJson(404, "not_found", "No existe.");
      }),
    );

    const { result } = renderHook(() => useIngredient(999), { wrapper: withClient() });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(calls).toBe(1);
  });
});

describe("useCategories", () => {
  it("returns rows and page meta", async () => {
    server.use(
      http.get(API.categories, () =>
        okJson([{ id: 1, name: "Lácteos", slug: "lacteos", sort_order: 100, active: true }], {
          total: 1,
          page: 1,
          pages: 1,
        }),
      ),
    );

    const { result } = renderHook(() => useCategories(), { wrapper: withClient() });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.rows).toHaveLength(1);
    expect(result.current.data?.meta.total).toBe(1);
  });
});
