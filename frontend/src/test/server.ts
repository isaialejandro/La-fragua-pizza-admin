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

import type { Category, Ingredient, Me, PurchasePackage } from "@/api/queries";
import type { Menu, Order } from "@/api/sales";

export const API = {
  me: "/api/v1/me/",
  csrf: "/api/v1/csrf/",
  login: "/_allauth/browser/v1/auth/login",
  session: "/_allauth/browser/v1/auth/session",
  passwordRequest: "/_allauth/browser/v1/auth/password/request",
  passwordReset: "/_allauth/browser/v1/auth/password/reset",
  ingredients: "/api/v1/ingredients/",
  ingredient: "/api/v1/ingredients/:id/",
  brands: "/api/v1/brands/",
  categories: "/api/v1/categories/",
  category: "/api/v1/categories/:id/",
  stockLots: "/api/v1/stock-lots/",
  stockLot: "/api/v1/stock-lots/:id/",
  purchasePackages: "/api/v1/purchase-packages/",
  purchasePackage: "/api/v1/purchase-packages/:id/",
  menu: "/api/v1/menu/",
  orders: "/api/v1/orders/",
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
    category: null,
    brand: null,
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

export function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 3,
    name: "Lacteos",
    slug: "lacteos",
    sort_order: 100,
    active: true,
    ...overrides,
  };
}

export function makePackage(overrides: Partial<PurchasePackage> = {}): PurchasePackage {
  return {
    id: 7,
    ingredient: 1,
    label: "Costal 25 kg",
    qty_in_base: "25000.000",
    last_price: "700.0000",
    supplier_name: "Costco",
    active: true,
    unit_cost_base: "0.0280",
    ...overrides,
  };
}

/** A signed-in user, shaped exactly as the contract declares it. */
export function makeMe(overrides: Partial<Me> = {}): Me {
  return {
    id: 1,
    username: "ana",
    email: "ana@lafragua.mx",
    full_name: "Ana Ruiz",
    language: "es",
    is_superuser: false,
    roles: ["Gerente de Inventario"],
    admin_url: null,
    permissions: ["catalog.view_catalog"],
    ...overrides,
  };
}

export function makeMenu(overrides: Partial<Menu> = {}): Menu {
  return {
    iva_percent: "16.00",
    products: [
      { id: 1, name: "Margherita", category: "pizza", price: "149.00", available: true },
      { id: 2, name: "Diavola", category: "pizza", price: "189.00", available: true },
      { id: 3, name: "Vegetariana", category: "pizza", price: "169.00", available: false },
      { id: 4, name: "Agua mineral", category: "drink", price: "30.00", available: true },
    ],
    options: [
      { id: 1, category: "pizza", kind: "size", name: "Chica", price: "0.00" },
      { id: 2, category: "pizza", kind: "size", name: "Grande", price: "60.00" },
      { id: 3, category: "pizza", kind: "extra", name: "Queso extra", price: "25.00" },
    ],
    ...overrides,
  };
}

export function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "5b0c6a0e-2f6b-4c39-9a53-0a1b2c3d4e5f",
    folio: "T1-00012",
    business_date: "2026-12-24",
    occurred_at: "2026-12-24T20:00:00Z",
    order_type: "table",
    table: "7",
    customer_name: "",
    address: "",
    kitchen_note: "",
    payment_method: "cash",
    iva_percent: "16.00",
    discount_percent: 0,
    tip_percent: 0,
    subtotal: "169.00",
    discount: "0.00",
    tax: "23.31",
    tip: "0.00",
    total: "169.00",
    lines: [
      {
        id: "7c1d7b1f-3a7c-4d4a-8b64-1b2c3d4e5f60",
        name: "Margherita",
        options: [],
        note: "",
        unit_price: "169.00",
        quantity: 1,
      },
    ],
    void: null,
    ...overrides,
  };
}

/** The refusal the API returns to an anonymous caller. */
export function notAuthenticated() {
  return failJson(403, "not_authenticated", "Las credenciales de autenticación no se proveyeron.");
}

/** Defaults. Individual tests override with `server.use(...)`. */
export const handlers = [
  // Signed in by default. A test that wants the anonymous case says so, which
  // keeps the common path short and the exceptional one explicit.
  http.get(API.me, () => okJson(makeMe())),
  http.patch(API.me, async ({ request }) => {
    const patch = (await request.json()) as Partial<Me>;
    return okJson(makeMe(patch));
  }),
  http.get(API.csrf, () => new HttpResponse(null, { status: 204 })),
  http.post(API.login, () => HttpResponse.json({ status: 200 })),
  http.delete(API.session, () => HttpResponse.json({ status: 401 }, { status: 401 })),
  http.get(API.ingredients, () =>
    okJson([makeIngredient()], { total: 1, page: 1, pages: 1, page_size: 50 }),
  ),
  http.get(API.categories, () => okJson([], { total: 0, page: 1, pages: 1 })),
  http.get(API.brands, () => okJson([], { total: 0, page: 1, pages: 1 })),
  http.get(API.stockLots, () => okJson([], { total: 0, page: 1, pages: 1 })),
  http.get(API.purchasePackages, () => okJson([], { total: 0, page: 1, pages: 1 })),
  http.get(API.menu, () => okJson(makeMenu())),
];

export const server = setupServer(...handlers);
