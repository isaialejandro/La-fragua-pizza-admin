/**
 * TanStack Query hooks over the typed client.
 *
 * Every type here is derived from the generated contract. There is not one
 * hand-written field name in a response type, which is the whole point: when
 * the backend adds a column, `npm run api:generate` surfaces it, and a wrong
 * field name becomes a build failure rather than `undefined` at runtime.
 */

import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";

import { client, resolve, resolvePage, type PageMeta } from "./client";
import { ApiError } from "./errors";
import type { components, operations } from "./schema";

/**
 * Every query and mutation in this app rejects with an {@link ApiError} -- the
 * client converts transport failures into one too. Registering it here means
 * `query.error` is typed everywhere without parameterising each hook, so a
 * caller can read `error.code` directly.
 */
declare module "@tanstack/query-core" {
  // Augments the declaring package, not @tanstack/react-query, which only
  // re-exports Register -- augmenting the re-export has no effect.
  interface Register {
    defaultError: ApiError;
  }
}

/** Row types, straight from the contract. */
export type Me = components["schemas"]["Me"];
export type MePatch = components["schemas"]["PatchedMeRequest"];
export type Ingredient = components["schemas"]["Ingredient"];
export type Category = components["schemas"]["Category"];
export type PurchasePackage = components["schemas"]["PurchasePackage"];
export type Brand = components["schemas"]["Brand"];
export type StockLot = components["schemas"]["StockLot"];
export type LotListParams = NonNullable<operations["stock_lots_list"]["parameters"]["query"]>;
export type BaseUnit = components["schemas"]["BaseUnitEnum"];

/** Query parameters, also from the contract. */
export type IngredientListParams = NonNullable<
  operations["ingredients_list"]["parameters"]["query"]
>;
export type CategoryListParams = NonNullable<operations["categories_list"]["parameters"]["query"]>;
export type BrandListParams = NonNullable<operations["brands_list"]["parameters"]["query"]>;
export type PackageListParams = NonNullable<
  operations["purchase_packages_list"]["parameters"]["query"]
>;

export interface Page<T> {
  rows: T[];
  meta: PageMeta;
}

export const queryKeys = {
  me: () => ["me"] as const,
  lots: (params?: LotListParams) => ["stock-lots", params ?? {}] as const,
  ingredients: (params?: IngredientListParams) => ["ingredients", params ?? {}] as const,
  ingredient: (id: number) => ["ingredients", id] as const,
  brands: (params?: BrandListParams) => ["brands", params ?? {}] as const,
  categories: (params?: CategoryListParams) => ["categories", params ?? {}] as const,
  packages: (params?: PackageListParams) => ["purchase-packages", params ?? {}] as const,
} as const;

/**
 * Retry server faults and conflicts; never retry a refusal.
 *
 * The `error` parameter is typed `ApiError` rather than `unknown` on purpose:
 * TanStack infers a query's error type partly from this callback, so a looser
 * signature here would widen `query.error` back to `unknown` at every call
 * site. The `instanceof` guard still runs, because a thrown non-ApiError is
 * possible at runtime even though the type says otherwise.
 */
export function retryPolicy(failureCount: number, error: ApiError): boolean {
  if (error instanceof ApiError && !error.isRetryable) return false;
  return failureCount < 2;
}

export function useIngredients(
  params?: IngredientListParams,
): UseQueryResult<Page<Ingredient>, ApiError> {
  return useQuery({
    queryKey: queryKeys.ingredients(params),
    // A new filter keeps the old rows on screen until the new ones arrive.
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolvePage<Ingredient>(
        client.GET("/api/v1/ingredients/", { params: { query: params ?? {} } }),
      ),
  });
}

const ingredientById = (id: number) => ({
  queryKey: queryKeys.ingredient(id),
  queryFn: () =>
    resolve<Ingredient>(client.GET("/api/v1/ingredients/{id}/", { params: { path: { id } } })),
});

export function useIngredient(id: number): UseQueryResult<Ingredient, ApiError> {
  return useQuery(ingredientById(id));
}

/** Chosen records, read by id: none of them need be among a picker's matches. */
export function useIngredientsById(ids: readonly number[]): readonly Ingredient[] {
  return useQueries({ queries: ids.map(ingredientById) }).flatMap((result) =>
    result.data ? [result.data] : [],
  );
}

export function useCategories(
  params?: CategoryListParams,
  { enabled = true } = {},
): UseQueryResult<Page<Category>, ApiError> {
  return useQuery({
    enabled,
    queryKey: queryKeys.categories(params),
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolvePage<Category>(client.GET("/api/v1/categories/", { params: { query: params ?? {} } })),
    // Categories are a short, slow-moving list that every ingredient form
    // needs for its picker. Keeping it fresh for a minute stops a modal from
    // refetching it on every open.
    staleTime: 60_000,
  });
}

export function useBrands(
  params?: BrandListParams,
  { enabled = true } = {},
): UseQueryResult<Page<Brand>, ApiError> {
  return useQuery({
    enabled,
    queryKey: queryKeys.brands(params),
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolvePage<Brand>(client.GET("/api/v1/brands/", { params: { query: params ?? {} } })),
    staleTime: 60_000,
  });
}

/**
 * The packages of one ingredient.
 *
 * `enabled` rather than a conditional hook: the packages drawer mounts before
 * an ingredient is chosen, and calling the endpoint with no filter would fetch
 * every package in the catalogue to show one ingredient's three.
 */
export function usePackages(
  ingredientId?: number,
): UseQueryResult<Page<PurchasePackage>, ApiError> {
  const params = { ingredient: ingredientId } as PackageListParams;

  return useQuery({
    queryKey: queryKeys.packages(params),
    queryFn: () =>
      resolvePage<PurchasePackage>(
        client.GET("/api/v1/purchase-packages/", { params: { query: params } }),
      ),
    enabled: ingredientId !== undefined,
  });
}

/**
 * Who is signed in, and what they may do.
 *
 * Never retried: the answer to "am I signed in" is either yes or no, and
 * retrying a 403 three times only delays the login screen. `staleTime` is
 * Infinity because permissions do not change mid-session -- when they do, the
 * server refuses the request and the error path handles it, which is the only
 * trustworthy signal anyway.
 */
export function useMe(): UseQueryResult<Me, ApiError> {
  return useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => resolve<Me>(client.GET("/api/v1/me/", {})),
    retry: false,
    staleTime: Infinity,
  });
}

/** Update your own profile: language and full name, nothing else. */
export function useUpdateMe(): UseMutationResult<Me, ApiError, MePatch> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (patch: MePatch) => resolve<Me>(client.PATCH("/api/v1/me/", { body: patch })),
    // Write the server's answer straight into the cache rather than
    // invalidating: the response IS the new state, so a refetch would be a
    // second round trip to learn what we were just told.
    onSuccess: (updated) => queryClient.setQueryData(queryKeys.me(), updated),
  });
}

/** Bell and lot list: looked at again on its own, since expiry moves with the day. */
const LOTS_REFRESH_MS = 15 * 60_000;

export function useStockLots(
  params: LotListParams,
  enabled = true,
): UseQueryResult<Page<StockLot>, ApiError> {
  return useQuery({
    queryKey: queryKeys.lots(params),
    queryFn: () =>
      resolvePage<StockLot>(client.GET("/api/v1/stock-lots/", { params: { query: params } })),
    enabled,
    refetchInterval: LOTS_REFRESH_MS,
  });
}
