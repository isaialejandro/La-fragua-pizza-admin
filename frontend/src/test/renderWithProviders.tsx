/**
 * Render helper.
 *
 * A fresh QueryClient per test, with retries off: a retrying query turns a
 * deliberate failure assertion into a timeout, and shared cache between tests
 * makes failures order-dependent.
 */

import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

import { AuthProvider } from "@/auth/AuthProvider";
import { I18nProvider } from "@/i18n/I18nProvider";
import type { Locale } from "@/i18n/messages";
import { retryPolicy } from "@/api/queries";
import { theme } from "@/theme";

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // The app's own retry policy, not `retry: false`: whether a given
      // failure is retried is part of what the tests check. The backoff delay
      // is zeroed instead, so the policy is exercised without seconds of
      // wall-clock per retryable failure.
      queries: { retry: retryPolicy, retryDelay: 0, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function renderWithProviders(
  ui: ReactElement,
  options?: Omit<RenderOptions, "wrapper"> & { queryClient?: QueryClient; locale?: Locale },
): RenderResult & { queryClient: QueryClient } {
  const queryClient = options?.queryClient ?? createTestQueryClient();

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MantineProvider theme={theme} defaultColorScheme="light">
        <QueryClientProvider client={queryClient}>
          <I18nProvider initialLocale={options?.locale ?? "es"}>
            <AuthProvider>{children}</AuthProvider>
          </I18nProvider>
        </QueryClientProvider>
      </MantineProvider>
    );
  }

  return { ...render(ui, { wrapper: Wrapper, ...options }), queryClient };
}

/** Build a fetch Response carrying the project's success envelope. */
export function envelopeResponse(
  data: unknown,
  init?: { status?: number; meta?: Record<string, unknown>; correlationId?: string },
): Response {
  const body = {
    success: true,
    data,
    error: null,
    meta: { correlation_id: init?.correlationId ?? "test-correlation", ...init?.meta },
  };

  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: {
      "Content-Type": "application/json",
      "x-correlation-id": init?.correlationId ?? "test-correlation",
    },
  });
}

/** Build a fetch Response carrying the project's error envelope. */
export function errorResponse(
  code: string,
  message: string,
  init?: { status?: number; details?: Record<string, string[]>; correlationId?: string },
): Response {
  const body = {
    success: false,
    data: null,
    error: { code, message, details: init?.details ?? {} },
    meta: { correlation_id: init?.correlationId ?? "test-correlation" },
  };

  return new Response(JSON.stringify(body), {
    status: init?.status ?? 400,
    headers: {
      "Content-Type": "application/json",
      "x-correlation-id": init?.correlationId ?? "test-correlation",
    },
  });
}
