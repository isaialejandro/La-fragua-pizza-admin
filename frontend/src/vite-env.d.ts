/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Base URL for the API. Empty in development (Vite proxies /api to Django,
   * keeping the session cookie same-origin) and in production (the SPA is
   * served from the same origin as the API).
   *
   * Anything prefixed VITE_ is compiled into the public bundle. Never put a
   * secret here.
   */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
