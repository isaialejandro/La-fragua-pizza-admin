/**
 * Categories and brands are the same thing to a screen: a short named list that
 * ingredients point at. What differs is stated here, once per kind, and
 * `GroupsPage` and `GroupForm` are written against it.
 */

import {
  useCreateBrand,
  useCreateCategory,
  useDeleteBrand,
  useDeleteCategory,
  useUpdateBrand,
  useUpdateCategory,
} from "@/api/mutations";
import { useBrands, useCategories } from "@/api/queries";

export const CATEGORY = {
  permission: "catalog.manage_categories",
  keys: {
    title: "catalog.categories.title",
    create: "catalog.categories.new",
    edit: "catalog.categories.edit",
    countOne: "catalog.categories.count.one",
    countOther: "catalog.categories.count.other",
    emptyTitle: "catalog.categories.empty.title",
    emptyHint: "catalog.categories.empty.hint",
    pagination: "catalog.categories.pagination",
  },
  useList: useCategories,
  useCreate: useCreateCategory,
  useUpdate: useUpdateCategory,
  useDelete: useDeleteCategory,
} as const;

export const BRAND = {
  permission: "catalog.manage_brands",
  keys: {
    title: "catalog.brands.title",
    create: "catalog.brands.new",
    edit: "catalog.brands.edit",
    countOne: "catalog.brands.count.one",
    countOther: "catalog.brands.count.other",
    emptyTitle: "catalog.brands.empty.title",
    emptyHint: "catalog.brands.empty.hint",
    pagination: "catalog.brands.pagination",
  },
  useList: useBrands,
  useCreate: useCreateBrand,
  useUpdate: useUpdateBrand,
  useDelete: useDeleteBrand,
} as const;

export type GroupKind = typeof CATEGORY | typeof BRAND;
