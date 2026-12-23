/**
 * Writes: create, update and delete for the catalogue.
 *
 * Nine small hooks rather than one generic factory. A factory over
 * openapi-fetch's path types costs more in type gymnastics than the ~40 lines
 * it would save, and the thing every caller actually shares -- which cached
 * lists a write invalidates -- is one function, `useCatalogInvalidation`.
 *
 * None of these guards itself on a permission. The server refuses an
 * unauthorised write with 403 `permission_denied`, and a second check here
 * would be a second place to get it wrong. The UI hides the *buttons* with
 * `can()`, which is courtesy, not a control (ADR-0007).
 */

import { useMutation, useQueryClient, type UseMutationResult } from "@tanstack/react-query";

import { client, resolve } from "./client";
import type { ApiError } from "./errors";
import {
  queryKeys,
  type Brand,
  type Category,
  type Ingredient,
  type PurchasePackage,
} from "./queries";
import type { components } from "./schema";

export type IngredientInput = components["schemas"]["IngredientRequest"];
export type IngredientPatch = components["schemas"]["PatchedIngredientRequest"];
export type CategoryInput = components["schemas"]["CategoryRequest"];
export type CategoryPatch = components["schemas"]["PatchedCategoryRequest"];
export type BrandInput = components["schemas"]["BrandRequest"];
export type BrandPatch = components["schemas"]["PatchedBrandRequest"];
export type PackageInput = components["schemas"]["PurchasePackageWriteRequest"];
export type PackagePatch = components["schemas"]["PatchedPurchasePackageWriteRequest"];

/** An edit carries the id separately from the fields being changed. */
export interface Edit<Patch> {
  id: number;
  patch: Patch;
}

/**
 * What a catalogue write invalidates.
 *
 * Broad on purpose: the lists are keyed by their filter parameters, so there
 * is no way to know which cached pages a new or renamed row belongs to. One
 * prefix invalidation is cheaper than being clever and wrong, and TanStack
 * only refetches the queries currently mounted.
 *
 * Categories invalidate ingredients too, because an ingredient row renders its
 * category's name: renaming "Lacteos" with a stale ingredient list on screen
 * would otherwise leave the old name sitting there until something else moved.
 */
function useCatalogInvalidation(): () => Promise<void> {
  const queryClient = useQueryClient();

  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ingredients"] }),
      queryClient.invalidateQueries({ queryKey: ["categories"] }),
      queryClient.invalidateQueries({ queryKey: ["brands"] }),
      queryClient.invalidateQueries({ queryKey: ["purchase-packages"] }),
    ]);
  };
}

export function useCreateIngredient(): UseMutationResult<Ingredient, ApiError, IngredientInput> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: (body: IngredientInput) =>
      resolve<Ingredient>(client.POST("/api/v1/ingredients/", { body })),
    onSuccess: invalidate,
  });
}

export function useUpdateIngredient(): UseMutationResult<
  Ingredient,
  ApiError,
  Edit<IngredientPatch>
> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: ({ id, patch }: Edit<IngredientPatch>) =>
      resolve<Ingredient>(
        client.PATCH("/api/v1/ingredients/{id}/", { params: { path: { id } }, body: patch }),
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteIngredient(): UseMutationResult<void, ApiError, number> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: async (id: number) => {
      // 204: no body to unwrap, so `resolve` would have nothing to read.
      await resolve<void>(client.DELETE("/api/v1/ingredients/{id}/", { params: { path: { id } } }));
    },
    onSuccess: invalidate,
  });
}

export function useCreateCategory(): UseMutationResult<Category, ApiError, CategoryInput> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: (body: CategoryInput) =>
      resolve<Category>(client.POST("/api/v1/categories/", { body })),
    onSuccess: invalidate,
  });
}

export function useUpdateCategory(): UseMutationResult<Category, ApiError, Edit<CategoryPatch>> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: ({ id, patch }: Edit<CategoryPatch>) =>
      resolve<Category>(
        client.PATCH("/api/v1/categories/{id}/", { params: { path: { id } }, body: patch }),
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteCategory(): UseMutationResult<void, ApiError, number> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: async (id: number) => {
      await resolve<void>(client.DELETE("/api/v1/categories/{id}/", { params: { path: { id } } }));
    },
    onSuccess: invalidate,
  });
}

export function useCreateBrand(): UseMutationResult<Brand, ApiError, BrandInput> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: (body: BrandInput) => resolve<Brand>(client.POST("/api/v1/brands/", { body })),
    onSuccess: invalidate,
  });
}

export function useUpdateBrand(): UseMutationResult<Brand, ApiError, Edit<BrandPatch>> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: ({ id, patch }: Edit<BrandPatch>) =>
      resolve<Brand>(
        client.PATCH("/api/v1/brands/{id}/", { params: { path: { id } }, body: patch }),
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteBrand(): UseMutationResult<void, ApiError, number> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: async (id: number) => {
      await resolve<void>(client.DELETE("/api/v1/brands/{id}/", { params: { path: { id } } }));
    },
    onSuccess: invalidate,
  });
}

export function useCreatePackage(): UseMutationResult<PurchasePackage, ApiError, PackageInput> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: (body: PackageInput) =>
      resolve<PurchasePackage>(client.POST("/api/v1/purchase-packages/", { body })),
    onSuccess: invalidate,
  });
}

export function useUpdatePackage(): UseMutationResult<
  PurchasePackage,
  ApiError,
  Edit<PackagePatch>
> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: ({ id, patch }: Edit<PackagePatch>) =>
      resolve<PurchasePackage>(
        client.PATCH("/api/v1/purchase-packages/{id}/", { params: { path: { id } }, body: patch }),
      ),
    onSuccess: invalidate,
  });
}

export function useDeletePackage(): UseMutationResult<void, ApiError, number> {
  const invalidate = useCatalogInvalidation();

  return useMutation({
    mutationFn: async (id: number) => {
      await resolve<void>(
        client.DELETE("/api/v1/purchase-packages/{id}/", { params: { path: { id } } }),
      );
    },
    onSuccess: invalidate,
  });
}

export { queryKeys };

export type LotInput = components["schemas"]["StockLotCreateRequest"];

function useLotInvalidation(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["stock-lots"] });
}

export function useCreateLot(): UseMutationResult<unknown, ApiError, LotInput> {
  const invalidate = useLotInvalidation();

  return useMutation({
    mutationFn: (body: LotInput) => resolve(client.POST("/api/v1/stock-lots/", { body })),
    onSuccess: invalidate,
  });
}

/** Used up, or back in stock. A lot's quantity never changes. */
export function useSetLotActive(): UseMutationResult<
  unknown,
  ApiError,
  { id: number; active: boolean }
> {
  const invalidate = useLotInvalidation();

  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      resolve(
        client.PATCH("/api/v1/stock-lots/{id}/", { params: { path: { id } }, body: { active } }),
      ),
    onSuccess: invalidate,
  });
}

export function useDeleteLot(): UseMutationResult<void, ApiError, number> {
  const invalidate = useLotInvalidation();

  return useMutation({
    mutationFn: async (id: number) => {
      await resolve<void>(client.DELETE("/api/v1/stock-lots/{id}/", { params: { path: { id } } }));
    },
    onSuccess: invalidate,
  });
}
