/**
 * Stock, purchases, waste and counts.
 *
 * Every posting sends an Idempotency-Key, and every write refreshes every
 * inventory list: one movement changes stock, lots, history and costs at once.
 */

import { toListParams, type ListView } from "@/lib/listState";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from "@tanstack/react-query";
import { useState } from "react";

import { client, resolve, resolvePage } from "./client";
import type { ApiError } from "./errors";
import { newIdempotencyKey } from "./mutations";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type Stock = Schemas["Stock"];
export type Movement = Schemas["StockMovement"];
export type Receipt = Schemas["Receipt"];
export type WasteSummary = Schemas["WasteSummary"];
export type ReceiptInput = Schemas["ReceiptRequest"];
export type Waste = Schemas["Waste"];
export type WasteInput = Schemas["WasteRequest"];
export type StockCount = Schemas["StockCount"];
export type CountLineInput = Schemas["CountLineRequest"];

const PAGE_SIZE = 25;
export type StockSummary = Record<Stock["status"], number>;

// shortcut: the picker shows one page; phase 5 replaces it with EntityPicker.
const ALL = 200;

export function useStock(view: ListView) {
  const query = toListParams(view);
  return useQuery({
    queryKey: ["stock", "list", query],
    queryFn: () => resolvePage<Stock>(client.GET("/api/v1/stock/", { params: { query } })),
    placeholderData: keepPreviousData,
  });
}

export function useStockSummary() {
  return useQuery({
    queryKey: ["stock", "summary"],
    queryFn: () => resolve<StockSummary>(client.GET("/api/v1/stock/summary/", {})),
  });
}

/** The picker's matches: the first page, narrowed by name on the server. */
export function useStockSearch(search: string) {
  return useQuery({
    queryKey: ["stock", "search", search],
    queryFn: () =>
      resolvePage<Stock>(
        client.GET("/api/v1/stock/", {
          params: { query: { page_size: ALL, ...(search ? { search } : {}) } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

/** One row by id: a chosen ingredient need not be among the current matches. */
export function useStockRow(id: string) {
  return useQuery({
    queryKey: ["stock", "row", id],
    queryFn: () =>
      resolve<Stock>(client.GET("/api/v1/stock/{id}/", { params: { path: { id: Number(id) } } })),
    enabled: id !== "",
  });
}

export function useMovements(ingredient: number) {
  return useQuery({
    queryKey: ["movements", ingredient],
    queryFn: () =>
      resolvePage<Movement>(
        client.GET("/api/v1/stock-movements/", {
          params: { query: { ingredient, page_size: ALL, ordering: "-occurred_at" } },
        }),
      ),
  });
}

export function useReceipts(page: number) {
  return useQuery({
    queryKey: ["receipts", page],
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolvePage<Receipt>(
        client.GET("/api/v1/receipts/", { params: { query: { page, page_size: PAGE_SIZE } } }),
      ),
  });
}

export function useWaste(page: number, hideVoided: boolean) {
  return useQuery({
    queryKey: ["waste", page, hideVoided],
    placeholderData: keepPreviousData,
    queryFn: () =>
      resolvePage<Waste>(
        client.GET("/api/v1/waste/", {
          params: {
            query: { page, page_size: PAGE_SIZE, ...(hideVoided ? { voided: false } : {}) },
          },
        }),
      ),
  });
}

export function useWasteSummary() {
  return useQuery({
    // Under "waste", so every posting refreshes it.
    queryKey: ["waste", "summary"],
    queryFn: () => resolve<WasteSummary>(client.GET("/api/v1/waste/summary/")),
  });
}

export function useVoidWaste() {
  return useWrite(({ id, key, note }: Target & { note: string }) =>
    resolve(
      client.POST("/api/v1/waste/{id}/void/", {
        params: { path: { id }, header: header(key) },
        body: { note },
      }),
    ),
  );
}

export function useCounts() {
  return useQuery({
    queryKey: ["counts"],
    queryFn: () => resolvePage<StockCount>(client.GET("/api/v1/stock-counts/")),
  });
}

const TOUCHED = ["stock", "movements", "stock-lots", "receipts", "waste", "counts", "ingredients"];

function useWrite<V, R>(run: (input: V) => Promise<R>): UseMutationResult<R, ApiError, V> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    // Also after a refusal: it usually means this screen is out of date.
    onSettled: () =>
      Promise.all(TOUCHED.map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  });
}

const header = (key: string) => ({ "Idempotency-Key": key });

/** For a form: one key per opened form, so a retry cannot post twice. */
export function useCreateReceipt() {
  const [key] = useState(newIdempotencyKey);
  return useWrite((body: ReceiptInput) =>
    resolve(client.POST("/api/v1/receipts/", { params: { header: header(key) }, body })),
  );
}

export function useCreateWaste() {
  const [key] = useState(newIdempotencyKey);
  return useWrite((body: WasteInput) =>
    resolve(client.POST("/api/v1/waste/", { params: { header: header(key) }, body })),
  );
}

/** For a row action: the caller makes the key when it asks for confirmation. */
export interface Target {
  id: number;
  key: string;
}

export function useVoidReceipt() {
  return useWrite(({ id, key, note }: Target & { note: string }) =>
    resolve(
      client.POST("/api/v1/receipts/{id}/void/", {
        params: { path: { id }, header: header(key) },
        body: { note },
      }),
    ),
  );
}

export function useReverseMovement() {
  return useWrite(({ id, key, note }: Target & { note: string }) =>
    resolve(
      client.POST("/api/v1/stock-movements/{id}/reverse/", {
        params: { path: { id }, header: header(key) },
        body: { note },
      }),
    ),
  );
}

export function useCreateCount() {
  return useWrite((body: { name: string }) =>
    resolve<StockCount>(client.POST("/api/v1/stock-counts/", { body })),
  );
}

export function useSaveCount() {
  return useWrite(({ id, lines }: { id: number; lines: CountLineInput[] }) =>
    resolve<StockCount>(
      client.PATCH("/api/v1/stock-counts/{id}/", { params: { path: { id } }, body: { lines } }),
    ),
  );
}

export function useAddMissingLines() {
  return useWrite((id: number) =>
    resolve<StockCount>(
      client.POST("/api/v1/stock-counts/{id}/add-missing/", { params: { path: { id } } }),
    ),
  );
}

export function useSubmitCount() {
  return useWrite((id: number) =>
    resolve<StockCount>(
      client.POST("/api/v1/stock-counts/{id}/submit/", { params: { path: { id } } }),
    ),
  );
}

export function useApproveCount() {
  return useWrite(({ id, key }: Target) =>
    resolve<StockCount>(
      client.POST("/api/v1/stock-counts/{id}/approve/", {
        params: { path: { id }, header: header(key) },
      }),
    ),
  );
}

export function useDiscardCount() {
  return useWrite((id: number) =>
    resolve<void>(client.DELETE("/api/v1/stock-counts/{id}/", { params: { path: { id } } })),
  );
}
