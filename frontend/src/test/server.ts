/**
 * MSW server.
 *
 * Intercepting at the network layer rather than stubbing `fetch` means the
 * request actually travels through openapi-fetch, the CSRF middleware and
 * `unwrap` exactly as it does in the browser. That is the difference between
 * testing the client and testing a mock of it -- and it is what lets a test
 * assert on the outgoing request, such as whether the CSRF header was sent.
 */

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import type { Ingredient } from "@/api/queries";

export const API = {
  ingredients: "/api/v1/ingredients/",
  ingredient: "/api/v1/ingredients/:id/",
  categories: "/api/v1/categories/",
  purchasePackages: "/api/v1/purchase-packages/",
} as const;

export type PageMetaInit = {
  total?: number;
  page?: number;
  pages?: number;
  page_size?: number;
  correlation_id?: string;
};

/** The project's success envelope, as JSON over the wire. */
export function successBody(data: unknown, meta: PageMetaInit = {}): Record<string, unknown> {
  return {
    success: true,
    data,
    error: null,
    meta: { correlation_id: "test-correlation", ...meta },
  };
}

/** The project's error envelope, as JSON over the wire. */
export function errorBody(
  code: string,
  message: string,
  details: Record<string, string[]> = {},
  correlationId = "test-correlation",
): Record<string, unknown> {
  return {
    success: false,
    data: null,
    error: { code, message, details },
    meta: { correlation_id: correlationId },
  };
}

const JSON_HEADERS = { "x-correlation-id": "test-correlation" };

/** A handler that answers with a success envelope. */
export function okJson(data: unknown, meta?: PageMetaInit) {
  return HttpResponse.json(successBody(data, meta), { headers: JSON_HEADERS });
}

/** A handler that answers with an error envelope at the given status. */
export function failJson(
  status: number,
  code: string,
  message: string,
  details?: Record<string, string[]>,
  correlationId = "test-correlation",
) {
  return HttpResponse.json(errorBody(code, message, details, correlationId), {
    status,
    headers: { "x-correlation-id": correlationId },
  });
}

/** A row shaped exactly as the generated contract declares it. */
export function makeIngredient(overrides: Partial<Ingredient> = {}): Ingredient {
  return {
    id: 1,
    name: "Harina 000",
    name_es: "Harina 000",
    name_en: null,
    category: null,
    base_unit: "g",
    dimension: "mass",
    density_g_per_ml: null,
    catch_weight: false,
    current_unit_cost: "0.0280",
    is_tracked: true,
    is_produced: false,
    default_shelf_life_days: null,
    due_type: "best_before",
    count_frequency: "weekly",
    par_qty_base: "50000.000",
    min_on_hand_base: "10000.000",
    active: true,
    purchase_packages: [],
    ...overrides,
  };
}

/** Defaults. Individual tests override with `server.use(...)`. */
export const handlers = [
  http.get(API.ingredients, () =>
    okJson([makeIngredient()], { total: 1, page: 1, pages: 1, page_size: 50 }),
  ),
  http.get(API.categories, () => okJson([], { total: 0, page: 1, pages: 1 })),
  http.get(API.purchasePackages, () => okJson([], { total: 0, page: 1, pages: 1 })),
];

export const server = setupServer(...handlers);
