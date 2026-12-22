/**
 * The auth calls, exercised through MSW so the request really travels: the
 * CSRF cookie is read, the header is attached, and the response is parsed the
 * way the browser would parse it.
 */

import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { ApiError } from "./errors";
import {
  ResetOutcome,
  bootstrapCsrf,
  login,
  logout,
  requestPasswordReset,
  resetPassword,
} from "./auth";
import { API, server } from "@/test/server";

function setCsrfCookie(value = "test-csrf-token") {
  document.cookie = `csrftoken=${value}`;
}

function clearCookies() {
  for (const entry of document.cookie.split(";")) {
    const name = entry.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
}

describe("login", () => {
  beforeEach(clearCookies);

  it("resolves when the server accepts the credentials", async () => {
    setCsrfCookie();

    await expect(login({ username: "ana", password: "right" })).resolves.toBeUndefined();
  });

  it("sends the CSRF header, or Django refuses the POST", async () => {
    setCsrfCookie("token-abc");
    let header: string | null = null;
    server.use(
      http.post(API.login, ({ request }) => {
        header = request.headers.get("X-CSRFToken");
        return HttpResponse.json({ status: 200 });
      }),
    );

    await login({ username: "ana", password: "right" });

    expect(header).toBe("token-abc");
  });

  it("fetches a CSRF cookie first when there is none", async () => {
    let csrfCalled = false;
    server.use(
      http.get(API.csrf, () => {
        csrfCalled = true;
        return new HttpResponse(null, {
          status: 204,
          headers: { "Set-Cookie": "csrftoken=fresh; Path=/" },
        });
      }),
    );

    await login({ username: "ana", password: "right" });

    expect(csrfCalled).toBe(true);
  });

  it("reports the same message whichever half was wrong", async () => {
    // Different wording for "no such account" tells whoever is guessing which
    // usernames are real.
    setCsrfCookie();
    server.use(
      http.post(API.login, () =>
        HttpResponse.json(
          { status: 401, errors: [{ code: "account_not_found", message: "No such user" }] },
          { status: 401 },
        ),
      ),
    );

    await expect(login({ username: "nadie", password: "x" })).rejects.toThrowError(
      "Usuario o contraseña incorrectos.",
    );
  });

  it("treats an existing session as success, not as a failure", async () => {
    // 409: another tab already signed in, or Back landed on /login.
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 409 }, { status: 409 })));

    await expect(login({ username: "ana", password: "x" })).resolves.toBeUndefined();
  });

  it("keeps per-field errors the server named", async () => {
    setCsrfCookie();
    server.use(
      http.post(API.login, () =>
        HttpResponse.json(
          { status: 400, errors: [{ param: "username", message: "Enter a valid username." }] },
          { status: 400 },
        ),
      ),
    );

    const error = await login({ username: "bad name", password: "x" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).fieldError("username")).toBe("Enter a valid username.");
  });

  it("says the connection failed rather than blaming the password", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.error()));

    await expect(login({ username: "ana", password: "x" })).rejects.toThrowError(/conexión/);
  });

  it("reports a rate-limit lockout as throttled, not as a wrong password", async () => {
    // Telling someone their password is wrong when they are locked out sends
    // them back to retype a password that was right, extending the lockout.
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 429 }, { status: 429 })));

    const error = await login({ username: "ana", password: "x" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("throttled");
    expect((error as ApiError).message).not.toMatch(/incorrectos/);
  });

  it("reports a server fault as a server fault", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 500 }, { status: 500 })));

    const error = await login({ username: "ana", password: "x" }).catch((e: unknown) => e);

    expect((error as ApiError).code).toBe("internal_error");
    expect((error as ApiError).message).toMatch(/servidor/);
  });

  it("still gives one generic message for every rejected credential", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 401 }, { status: 401 })));

    const error = await login({ username: "nadie", password: "x" }).catch((e: unknown) => e);

    expect((error as ApiError).code).toBe("not_authenticated");
    expect((error as ApiError).message).toBe("Usuario o contraseña incorrectos.");
  });

  it("survives an unparseable error body", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => new HttpResponse("<html>502</html>", { status: 502 })));

    await expect(login({ username: "ana", password: "x" })).rejects.toBeInstanceOf(ApiError);
  });
});

describe("logout", () => {
  beforeEach(clearCookies);

  it("treats allauth's 401 as a successful sign-out", async () => {
    // The status describes the session that now exists, which is none.
    setCsrfCookie();

    await expect(logout()).resolves.toBeUndefined();
  });

  it("reports a transport failure rather than claiming to have signed out", async () => {
    setCsrfCookie();
    server.use(http.delete(API.session, () => HttpResponse.error()));

    await expect(logout()).rejects.toThrowError(/conexión/);
  });
});

describe("bootstrapCsrf", () => {
  it("never throws: a failure here must not blank the login screen", async () => {
    server.use(http.get(API.csrf, () => HttpResponse.error()));

    await expect(bootstrapCsrf()).resolves.toBeUndefined();
  });
});

describe("requestPasswordReset", () => {
  beforeEach(clearCookies);

  it("resolves for an address that holds an account", async () => {
    setCsrfCookie();
    server.use(http.post(API.passwordRequest, () => HttpResponse.json({ status: 200 })));

    await expect(requestPasswordReset("ana@lafragua.mx")).resolves.toBeUndefined();
  });

  it("resolves identically for an address that holds none", async () => {
    /** Reporting the difference here is reporting who works at the pizzeria. */
    setCsrfCookie();
    server.use(
      http.post(API.passwordRequest, () => HttpResponse.json({ status: 400 }, { status: 400 })),
    );

    await expect(requestPasswordReset("nobody@example.com")).resolves.toBeUndefined();
  });

  it("reports a lockout, which the person can act on", async () => {
    setCsrfCookie();
    server.use(
      http.post(API.passwordRequest, () => HttpResponse.json({ status: 429 }, { status: 429 })),
    );

    const error = await requestPasswordReset("ana@lafragua.mx").catch((e: unknown) => e);

    expect((error as ApiError).code).toBe("throttled");
  });

  it("reports a server fault rather than pretending the mail was sent", async () => {
    setCsrfCookie();
    server.use(http.post(API.passwordRequest, () => new HttpResponse(null, { status: 500 })));

    await expect(requestPasswordReset("ana@lafragua.mx")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("resetPassword", () => {
  beforeEach(clearCookies);

  it("resolves when the password is accepted", async () => {
    setCsrfCookie();
    server.use(http.post(API.passwordReset, () => HttpResponse.json({ status: 200 })));

    await expect(resetPassword("a-key", "new-pass-12345")).resolves.toBeUndefined();
  });

  it("treats allauth's 401 as the success it is", async () => {
    /** The password changed and no session was created -- which is the point. */
    setCsrfCookie();
    server.use(
      http.post(API.passwordReset, () => HttpResponse.json({ status: 401 }, { status: 401 })),
    );

    await expect(resetPassword("a-key", "new-pass-12345")).resolves.toBeUndefined();
  });

  it("marks a dead key as a dead key", async () => {
    setCsrfCookie();
    server.use(
      http.post(API.passwordReset, () =>
        HttpResponse.json(
          { status: 400, errors: [{ param: "key", message: "Invalid or expired key." }] },
          { status: 400 },
        ),
      ),
    );

    const error = await resetPassword("stale", "new-pass-12345").catch((e: unknown) => e);

    expect((error as ApiError).code).toBe(ResetOutcome.invalidKey);
  });

  it("keeps a weak password apart from a dead key", async () => {
    /** Opposite actions: fix the field here, or go and ask for a new link. */
    setCsrfCookie();
    server.use(
      http.post(API.passwordReset, () =>
        HttpResponse.json(
          { status: 400, errors: [{ param: "password", message: "This password is too short." }] },
          { status: 400 },
        ),
      ),
    );

    const error = await resetPassword("a-key", "short").catch((e: unknown) => e);

    expect((error as ApiError).code).toBe(ResetOutcome.weakPassword);
    expect((error as ApiError).fieldError("password")).toBe("This password is too short.");
  });

  it("reports a lockout as a lockout", async () => {
    setCsrfCookie();
    server.use(
      http.post(API.passwordReset, () => HttpResponse.json({ status: 429 }, { status: 429 })),
    );

    const error = await resetPassword("a-key", "new-pass-12345").catch((e: unknown) => e);

    expect((error as ApiError).code).toBe("throttled");
  });
});
