/**
 * Sign in and sign out, against django-allauth's headless browser API.
 *
 * Not through the generated client, because allauth's endpoints are not in
 * our OpenAPI contract -- they belong to a library, not to this project's
 * schema. That is also why the request and response shapes here are the one
 * place in the app where field names are written by hand. They are pinned by
 * tests rather than by types, and the upgrade note is: when allauth's major
 * version changes, these three functions are what to re-check.
 *
 * Session cookies, not tokens (ADR: see the plan's §2). There is nothing in
 * localStorage to steal and revocation is immediate; the cost is CSRF, which
 * is why `bootstrapCsrf` exists.
 */

import { readCookie } from "./client";
import { ApiError, ErrorCode } from "./errors";

/** allauth's headless API for browser clients -- session cookies, not tokens. */
const ALLAUTH = "/_allauth/browser/v1";

/** Mirrors the `csrf` endpoint in `apps.accounts.views`. */
const CSRF_ENDPOINT = "/api/v1/csrf/";

const CSRF_COOKIE = "csrftoken";
const CSRF_HEADER = "X-CSRFToken";

/** One entry of allauth's error array. */
interface AllauthError {
  message?: string;
  code?: string;
  param?: string;
}

interface AllauthBody {
  status?: number;
  errors?: AllauthError[];
}

/**
 * Ask the server for a CSRF cookie.
 *
 * A SPA served as static files never renders a Django template, so nothing
 * sets `csrftoken` and the login POST would be refused before it was read.
 * Called once at startup, and again before a login that finds no cookie --
 * a cookie can expire while the tab sits open on the login screen.
 */
export async function bootstrapCsrf(): Promise<void> {
  try {
    await fetch(CSRF_ENDPOINT, { credentials: "same-origin" });
  } catch {
    // Offline. The login attempt that follows will report the failure with a
    // message a person can act on; throwing here would blank the screen
    // before they have typed anything.
  }
}

async function post(path: string, method: "POST" | "DELETE", body?: unknown): Promise<Response> {
  if (!readCookie(CSRF_COOKIE)) await bootstrapCsrf();

  const token = readCookie(CSRF_COOKIE);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers[CSRF_HEADER] = token;

  return fetch(`${ALLAUTH}${path}`, {
    method,
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function readBody(response: Response): Promise<AllauthBody> {
  try {
    return (await response.json()) as AllauthBody;
  } catch {
    return {};
  }
}

export interface Credentials {
  email: string;
  password: string;
}

/**
 * What to tell the operator about a refused login.
 *
 * Every *rejected credential* reports the same thing whatever allauth says,
 * because a different message for "no such account" tells whoever is guessing
 * which email addresses exist.
 *
 * A lockout and a broken server are not rejected credentials, though, and
 * calling them one is actively harmful: someone who has just been rate-limited
 * is told their password is wrong, retypes the password that was right, and
 * extends the lockout. So those two get their own code, and the login screen
 * picks the wording from it.
 */
function loginFailure(status: number): { code: string; message: string } {
  if (status === 429) {
    return {
      code: ErrorCode.throttled,
      message: "Demasiados intentos. Espera unos minutos antes de volver a probar.",
    };
  }
  if (status >= 500) {
    return {
      code: ErrorCode.internalError,
      message: "El servidor no pudo procesar el inicio de sesión. Inténtalo de nuevo.",
    };
  }
  return { code: ErrorCode.notAuthenticated, message: "Correo o contraseña incorrectos." };
}

/**
 * Sign in. Resolves when the session cookie is set; throws an
 * {@link ApiError} otherwise.
 */
export async function login(credentials: Credentials): Promise<void> {
  let response: Response;

  try {
    response = await post("/auth/login", "POST", credentials);
  } catch (cause) {
    throw new ApiError({
      code: ErrorCode.internalError,
      message: "No se pudo conectar con el servidor. Revisa la conexión.",
      status: 0,
      cause,
    });
  }

  if (response.ok) return;

  const body = await readBody(response);

  // 409 means a session already exists -- a second tab signed in, or the user
  // went back to /login with a live session. Not a failure.
  if (response.status === 409) return;

  const { code, message } = loginFailure(response.status);

  throw new ApiError({
    code,
    message,
    status: response.status,
    details: Object.fromEntries(
      (body.errors ?? [])
        .filter((entry): entry is AllauthError & { param: string } => Boolean(entry.param))
        .map((entry) => [entry.param, [entry.message ?? ""]]),
    ),
  });
}

/**
 * Sign out.
 *
 * allauth answers a successful logout with 401 -- the status describes the
 * session that now exists, which is none. Treating that as a failure would
 * leave a user staring at an error after a logout that worked, so anything
 * except a transport failure counts as done.
 */
export async function logout(): Promise<void> {
  try {
    await post("/auth/session", "DELETE");
  } catch (cause) {
    throw new ApiError({
      code: ErrorCode.internalError,
      message: "No se pudo cerrar la sesión. Revisa la conexión.",
      status: 0,
      cause,
    });
  }
}
