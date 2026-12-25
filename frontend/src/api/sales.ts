/**
 * The menu, orders and costing.
 *
 * Costs come only from the `costing/` and `orders/{id}/costs/` endpoints, which the
 * server refuses to anyone without `sales.view_costing`.
 */

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";

import { toListParams, type ListView } from "@/lib/listState";

import { client, resolve, resolvePage } from "./client";
import type { ApiError } from "./errors";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type Menu = Schemas["Menu"];
export type MenuProduct = Schemas["MenuProduct"];
export type MenuCategory = Schemas["CategoryEnum"];
export type Order = Schemas["Order"];
export type OrderInput = Schemas["OrderCreateRequest"];
export type OrderCosts = Schemas["OrderCosts"];
export type Breakdown = Schemas["Breakdown"];
export type SaleProduct = Schemas["SaleProduct"];
export type SaleProductInput = Schemas["SaleProductRequest"];
export type CostLine = Schemas["CostLine"];
export type CostLineInput = Schemas["CostLineRequest"];
export type ExpenseType = Schemas["ExpenseType"];
export type MenuOption = Schemas["MenuOption"];
export type MenuOptionInput = Schemas["MenuOptionRequest"];
export type Parameter = Schemas["Parameter"];
export type ParameterValue = Schemas["ParameterValue"];
export type ParameterInput = Schemas["ParameterValueRequest"];

export const CATEGORIES: readonly MenuCategory[] = [
  "pizza",
  "starter",
  "pasta",
  "drink",
  "dessert",
];

// shortcut: one page of the server's maximum, for the short lists of options and expense types.
const ALL = 200;

export function useMenu() {
  return useQuery({
    queryKey: ["menu"],
    queryFn: () => resolve<Menu>(client.GET("/api/v1/menu/")),
  });
}

export function useOrders(view: ListView) {
  const query = toListParams(view);
  return useQuery({
    queryKey: ["orders", "list", query],
    placeholderData: keepPreviousData,
    queryFn: () => resolvePage<Order>(client.GET("/api/v1/orders/", { params: { query } })),
  });
}

export function useOrderCosts(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["orders", "costs", id],
    enabled,
    queryFn: () =>
      resolve<OrderCosts>(client.GET("/api/v1/orders/{id}/costs/", { params: { path: { id } } })),
  });
}

export function useSaleProducts(view: ListView) {
  const query = toListParams(view);
  return useQuery({
    queryKey: ["costing", "products", query],
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolvePage<SaleProduct>(client.GET("/api/v1/costing/products/", { params: { query } })),
  });
}

export function useExpenseTypes() {
  return useQuery({
    queryKey: ["costing", "expense-types"],
    queryFn: () =>
      resolvePage<ExpenseType>(
        client.GET("/api/v1/costing/expense-types/", { params: { query: { page_size: ALL } } }),
      ),
  });
}

export function useMenuOptions() {
  return useQuery({
    queryKey: ["costing", "options"],
    queryFn: () =>
      resolvePage<MenuOption>(
        client.GET("/api/v1/costing/options/", { params: { query: { page_size: ALL } } }),
      ),
  });
}

export function useParameters() {
  return useQuery({
    queryKey: ["costing", "parameters"],
    queryFn: () => resolvePage<Parameter>(client.GET("/api/v1/costing/parameters/")),
  });
}

export function useParameterHistory(key: Parameter["key"]) {
  return useQuery({
    queryKey: ["costing", "parameters", "history", key],
    queryFn: () =>
      resolvePage<ParameterValue>(
        client.GET("/api/v1/costing/parameters/history/", { params: { query: { key } } }),
      ),
  });
}

/** What the server makes of a product being typed; null while there is nothing to ask. */
export function usePreview(body: Schemas["PreviewRequest"] | null) {
  return useQuery({
    queryKey: ["costing", "preview", body],
    enabled: body !== null,
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolve<Schemas["PreviewResult"]>(
        client.POST("/api/v1/costing/products/preview/", { body: body ?? {} }),
      ),
  });
}

function useWrite<V, R>(run: (input: V) => Promise<R>): UseMutationResult<R, ApiError, V> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    // Also after a refusal: it usually means this screen is out of date.
    onSettled: () =>
      Promise.all(
        ["costing", "menu", "orders"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      ),
  });
}

/** The order's own id is the key, so sending it again cannot sell it twice. */
export function useCreateOrder() {
  return useWrite((body: OrderInput) =>
    resolve<Order>(
      client.POST("/api/v1/orders/", { params: { header: { "Idempotency-Key": body.id } }, body }),
    ),
  );
}

export function useVoidOrder() {
  return useWrite(({ id, key, note }: { id: string; key: string; note: string }) =>
    resolve<Order>(
      client.POST("/api/v1/orders/{id}/void/", {
        params: { path: { id }, header: { "Idempotency-Key": key } },
        body: { note },
      }),
    ),
  );
}

/** Create without an id, edit with one. */
interface Save<Body> {
  id: number | undefined;
  body: Body;
}

export function useSaveSaleProduct() {
  return useWrite(({ id, body }: Save<SaleProductInput>) =>
    resolve<SaleProduct>(
      id === undefined
        ? client.POST("/api/v1/costing/products/", { body })
        : client.PATCH("/api/v1/costing/products/{id}/", { params: { path: { id } }, body }),
    ),
  );
}

export function useSaveMenuOption() {
  return useWrite(({ id, body }: Save<MenuOptionInput>) =>
    resolve<MenuOption>(
      id === undefined
        ? client.POST("/api/v1/costing/options/", { body })
        : client.PATCH("/api/v1/costing/options/{id}/", { params: { path: { id } }, body }),
    ),
  );
}

export function useCreateExpenseType() {
  return useWrite((name: string) =>
    resolve<ExpenseType>(client.POST("/api/v1/costing/expense-types/", { body: { name } })),
  );
}

export function useAddParameter() {
  return useWrite((body: ParameterInput) =>
    resolve<ParameterValue>(client.POST("/api/v1/costing/parameters/", { body })),
  );
}

export function usePublishPrice() {
  return useWrite(({ id, price }: { id: number; price: string }) =>
    resolve<SaleProduct>(
      client.POST("/api/v1/costing/products/{id}/publish/", {
        params: { path: { id } },
        body: { price },
      }),
    ),
  );
}
