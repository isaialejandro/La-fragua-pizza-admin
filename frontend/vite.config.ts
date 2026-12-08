import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The Django container. Proxying rather than pointing the browser straight at
// :8000 keeps the session cookie same-origin in development, which is what
// makes cookie auth and CSRF behave the same locally as in production.
const BACKEND = process.env.VITE_BACKEND_ORIGIN ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react()],

  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },

  server: {
    port: 5173,
    // Reachable from a tablet on the same network, which is half the point.
    host: true,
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
