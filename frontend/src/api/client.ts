/**
 * The typed API client.
 *
 * `paths` comes from `schema.d.ts`, which is generated from the backend's
 * OpenAPI contract by `npm run api:generate`. Nothing in this file describes
 * the API by hand, so the client cannot drift from the server: CI regenerates
 * the contract and fails on a diff.
 *
 * Auth is a Django session cookie, not a token. There is no token in
 * localStorage to steal, and revocation is immediate. The cost is CSRF, which
 * Django handles with a cookie the SPA must echo back as a header -- done once,
 * in middleware, below.
 */

import createClient, { type Middleware } from "openapi-fetch";

import { readStoredLocale } from "@/i18n/context";
import { messages } from "@/i18n/messages";

import { ApiError, ErrorCode, unwrap } from "./errors";
import type { paths } from "./schema";

/**
 * In development Vite proxies /api to Django so the cookie stays same-origin.
 * In production the SPA is served from the same origin as the API, so a
 * relative base is right in both cases.
 */
const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

const CSRF_COOKIE = "csrftoken";
const CSRF_HEADER = "X-CSRFToken";
const CORRELATION_HEADER = "x-correlation-id";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Read a cookie by name. Returns undefined when absent. */
export function readCookie(name: string, cookieString?: string): string | undefined {
  const source = cookieString ?? (typeof document === "undefined" ? "" : document.cookie);
  for (const part of source.split(";")) {
    const [rawKey, ...rawValue] = part.split("=");
    if (rawKey?.trim() === name) {
      return decodeURIComponent(rawValue.join("=").trim());
    }
  }
  return undefined;
}

/** Attach the CSRF header to state-changing requests. */
const csrfMiddleware: Middleware = {
  onRequest({ request }) {
    if (!UNSAFE_METHODS.has(request.method.toUpperCase())) return undefined;

    const token = readCookie(CSRF_COOKIE);
    if (token) request.headers.set(CSRF_HEADER, token);
    return request;
  },
};

export const client = createClient<paths>({
  baseUrl: BASE_URL,
  // Send the session cookie. Without this the API is anonymous and every
  // request is refused.
  credentials: "same-origin",
  headers: { "Content-Type": "application/json" },
  // Resolve fetch at call time rather than letting openapi-fetch capture
  // globalThis.fetch when this module is imported. A captured reference goes
  // stale the moment anything patches fetch afterwards -- which is what a
  // service worker will do for offline support in Slice 5, and what MSW does
  // in the tests.
  fetch: (request: Request) => globalThis.fetch(request),
});

/** Server messages come back in the language the app is showing, not the browser's. */
const languageMiddleware: Middleware = {
  onRequest({ request }) {
    request.headers.set("Accept-Language", readStoredLocale() ?? "es");
    return request;
  },
};

client.use(csrfMiddleware);
client.use(languageMiddleware);

/**
 * Turn an openapi-fetch result into either the unwrapped payload or a thrown
 * {@link ApiError}.
 *
 * openapi-fetch reports failures as a value rather than throwing. TanStack
 * Query needs a rejected promise to treat something as an error, so the
 * conversion happens here, once, instead of in every hook.
 */
export type FetchResult = { data?: unknown; error?: unknown; response: Response };

/** An envelope's `meta` block for a paginated list. */
export interface PageMeta {
  correlation_id?: string;
  total?: number;
  page?: number;
  pages?: number;
  page_size?: number;
  next?: string | null;
  previous?: string | null;
}

/**
 * Await the call, turning a transport failure into an {@link ApiError}.
 *
 * Offline, DNS failure, connection reset: never reached the server. Status 0
 * distinguishes that from anything the server actually said.
 */
async function settle(promise: Promise<FetchResult>): Promise<FetchResult> {
  try {
    return await promise;
  } catch (cause) {
    throw new ApiError({
      code: ErrorCode.internalError,
      message: messages[readStoredLocale() ?? "es"]["error.offline"],
      status: 0,
      cause,
    });
  }
}

export async function resolve<T>(promise: Promise<FetchResult>): Promise<T> {
  const { data, error, response } = await settle(promise);
  const correlationId = response.headers.get(CORRELATION_HEADER) ?? undefined;

  // A non-2xx: the body is the error envelope, which unwrap turns into a throw.
  if (error !== undefined && error !== null) {
    return unwrap<T>(error, response.status, correlationId);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return unwrap<T>(data, response.status, correlationId);
}

/**
 * Like {@link resolve}, but also returns the envelope's `meta`.
 *
 * A paginated list needs the page counts as well as the rows, and `meta` is a
 * sibling of `data` rather than part of it.
 */
export async function resolvePage<T>(
  promise: Promise<FetchResult>,
): Promise<{ rows: T[]; meta: PageMeta }> {
  const settled = await settle(promise);

  const correlationId = settled.response.headers.get(CORRELATION_HEADER) ?? undefined;
  const body = settled.error ?? settled.data;
  const rows = unwrap<T[]>(body, settled.response.status, correlationId);
  const meta = (body as { meta?: PageMeta } | undefined)?.meta ?? {};

  return { rows, meta };
}
