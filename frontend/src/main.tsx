/**
 * Entry point.
 *
 * Token stylesheet first, then Mantine's, so component defaults can be
 * overridden by our own variables rather than fighting import order.
 */

/* The two faces, self-hosted from npm (both SIL OFL): nothing is fetched from
 * a third party at runtime, which matters for a till on shop wifi and for the
 * offline mode in Slice 5. Weight axis only, latin subset only -- 66 kB for
 * the pair. Imported before the tokens so `--font-display` resolves to a face
 * that is already being loaded. */
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "./styles/tokens.css";
import "@mantine/core/styles.css";
// After Mantine: our overrides must win on equal specificity.
import "./styles/components.css";

import { ColorSchemeScript, MantineProvider, localStorageColorSchemeManager } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { bootstrapCsrf } from "./api/auth";
import { retryPolicy } from "./api/queries";
import { theme } from "./theme";

// The colour scheme is remembered per browser rather than per user: it is a
// property of the screen you are looking at -- a tablet in a bright kitchen,
// a phone at night -- not of who is holding it. The language is the opposite,
// and lives on the user row.
const colorSchemeManager = localStorageColorSchemeManager({ key: "lafragua.color-scheme" });

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The shop's data changes on human timescales, not machine ones.
      staleTime: 30_000,
      // A refetch on every window focus is noise on a tablet that is
      // constantly being picked up and put down.
      refetchOnWindowFocus: false,
      retry: retryPolicy,
    },
  },
});

const container = document.getElementById("root");

if (!container) {
  throw new Error("No se encontró el elemento #root. Revisa index.html.");
}

// Ask for the CSRF cookie before anyone can reach the login form. Nothing
// waits on it: the login call asks again if it is still missing.
void bootstrapCsrf();

createRoot(container).render(
  <StrictMode>
    <ColorSchemeScript defaultColorScheme="auto" />
    <MantineProvider
      theme={theme}
      defaultColorScheme="auto"
      colorSchemeManager={colorSchemeManager}
    >
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
