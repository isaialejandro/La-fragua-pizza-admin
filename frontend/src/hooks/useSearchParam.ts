/**
 * Read and write a single URL search parameter.
 *
 * The URL is an external store, so it is subscribed to with
 * `useSyncExternalStore` rather than mirrored into component state. Mirroring
 * would desynchronise the moment the operator used the back button.
 *
 * There is no router yet: Slice 0 has one screen. This hook is the seam -- when
 * a real router arrives it replaces this, and nothing else has to change.
 */

import { useCallback, useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function readSearch(): string {
  return window.location.search;
}

/** Server snapshot: there is no SSR here, but the hook requires one. */
function readSearchOnServer(): string {
  return "";
}

/**
 * A positive integer search parameter, defaulting to 1.
 *
 * Anything unparseable or out of range falls back to the default rather than
 * throwing: a hand-edited URL should not crash the screen.
 */
export function usePageParam(key = "page"): [number, (next: number) => void] {
  const search = useSyncExternalStore(subscribe, readSearch, readSearchOnServer);

  const raw = new URLSearchParams(search).get(key);
  const parsed = raw === null ? Number.NaN : Number.parseInt(raw, 10);
  const page = Number.isInteger(parsed) && parsed > 0 ? parsed : 1;

  const setPage = useCallback(
    (next: number) => {
      const params = new URLSearchParams(window.location.search);

      if (next <= 1) {
        params.delete(key);
      } else {
        params.set(key, String(next));
      }

      const query = params.toString();
      const url = `${window.location.pathname}${query ? `?${query}` : ""}`;

      // pushState so the back button steps through pages, then dispatch
      // popstate because pushState alone does not notify listeners.
      window.history.pushState(null, "", url);
      window.dispatchEvent(new PopStateEvent("popstate"));
    },
    [key],
  );

  return [page, setPage];
}
