import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The Django container. Proxying rather than pointing the browser straight at
// :8000 keeps the session cookie same-origin in development, which is what
// makes cookie auth and CSRF behave the same locally as in production.
//
// Running in Docker this is http://web:8000 -- the compose service name, since
// inside the container "localhost" is the container itself. Running on the
// host it is the published port. Compose sets the variable; the default keeps
// `npm run dev` working outside Docker.
const BACKEND = process.env.VITE_BACKEND_ORIGIN ?? "http://localhost:8000";

// macOS does not forward filesystem events into a Linux container, so a
// watcher on a bind mount sees nothing and hot reload silently stops working.
// Polling fixes it and costs CPU, so compose opts in rather than it being on
// for everyone.
const USE_POLLING = process.env.VITE_USE_POLLING === "true";

export default defineConfig({
  plugins: [react()],

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },

  server: {
    port: 5173,
    // Reachable from a tablet on the same network, which is half the point --
    // and required in a container, where binding to localhost would make the
    // published port unreachable.
    host: true,
    watch: USE_POLLING ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      "/api": { target: BACKEND, changeOrigin: false },
      "/_allauth": { target: BACKEND, changeOrigin: false },
      "/admin": { target: BACKEND, changeOrigin: false },
      "/static": { target: BACKEND, changeOrigin: false },
    },
  },

  build: {
    // "hidden" emits source maps but omits the //# sourceMappingURL comment,
    // so they can be uploaded to an error tracker without being publicly
    // discoverable. A public source map leaks internal logic and file layout.
    sourcemap: "hidden",
    // The whole app should stay small enough to load over a phone connection
    // in the shop.
    chunkSizeWarningLimit: 600,
  },

  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    restoreMocks: true,
    // Node's fetch refuses a relative URL, and the client's base is empty by
    // design (same-origin in dev and prod). So tests get an explicit origin,
    // matching jsdom's, which keeps requests same-origin as in the browser.
    environmentOptions: { jsdom: { url: "http://localhost:5173/" } },
    env: { VITE_API_BASE_URL: "http://localhost:5173" },
    // 15s, not the 5s default.
    //
    // These are integration tests: a render mounts Mantine, the router and the
    // query client, and several assert with axe, which walks the whole tree.
    // Under V8 coverage instrumentation that lands at 5-7s a test on this
    // machine, so the default turns a passing suite into a flaky one -- the
    // bare `vitest run` was green while `make fe-check` failed nine tests.
    // The timeout is a ceiling for a hung test, not a performance target.
    testTimeout: 15_000,
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/test/**",
        "src/api/schema.d.ts",
        "src/main.tsx",
        "src/vite-env.d.ts",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
