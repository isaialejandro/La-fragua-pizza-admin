/**
 * Entry point.
 *
 * Token stylesheet first, then Mantine's, so component defaults can be
 * overridden by our own variables rather than fighting import order.
 */

import "./styles/tokens.css";
import "@mantine/core/styles.css";

import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { ApiError } from "./api/errors";
import { theme } from "./theme";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The shop's data changes on human timescales, not machine ones.
      staleTime: 30_000,
      // A refetch on every window focus is noise on a tablet that is
      // constantly being picked up and put down.
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && !error.isRetryable) return false;
        return failureCount < 2;
      },
    },
  },
});

const container = document.getElementById("root");

if (!container) {
  throw new Error("No se encontró el elemento #root. Revisa index.html.");
}

createRoot(container).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
