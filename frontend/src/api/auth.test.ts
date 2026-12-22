/**
 * The auth calls, exercised through MSW so the request really travels: the
 * CSRF cookie is read, the header is attached, and the response is parsed the
 * way the browser would parse it.
 */

import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { ApiError } from "./errors";
import { bootstrapCsrf, login, logout } from "./auth";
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

    await expect(login({ email: "ana@lafragua.mx", password: "right" })).resolves.toBeUndefined();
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

    await login({ email: "ana@lafragua.mx", password: "right" });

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

    await login({ email: "ana@lafragua.mx", password: "right" });

    expect(csrfCalled).toBe(true);
  });

  it("reports the same message whichever half was wrong", async () => {
    // Different wording for "no such account" tells whoever is guessing which
    // email addresses are real.
    setCsrfCookie();
    server.use(
      http.post(API.login, () =>
        HttpResponse.json(
          { status: 401, errors: [{ code: "account_not_found", message: "No such user" }] },
          { status: 401 },
        ),
      ),
    );

    await expect(login({ email: "nobody@example.com", password: "x" })).rejects.toThrowError(
      "Correo o contraseña incorrectos.",
    );
  });

  it("treats an existing session as success, not as a failure", async () => {
    // 409: another tab already signed in, or Back landed on /login.
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 409 }, { status: 409 })));

    await expect(login({ email: "ana@lafragua.mx", password: "x" })).resolves.toBeUndefined();
  });

  it("keeps per-field errors the server named", async () => {
    setCsrfCookie();
    server.use(
      http.post(API.login, () =>
        HttpResponse.json(
          { status: 400, errors: [{ param: "email", message: "Enter a valid email." }] },
          { status: 400 },
        ),
      ),
    );

    const error = await login({ email: "bad", password: "x" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).fieldError("email")).toBe("Enter a valid email.");
  });

  it("says the connection failed rather than blaming the password", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.error()));

    await expect(login({ email: "ana@lafragua.mx", password: "x" })).rejects.toThrowError(
      /conexión/,
    );
  });

  it("reports a rate-limit lockout as throttled, not as a wrong password", async () => {
    // Telling someone their password is wrong when they are locked out sends
    // them back to retype a password that was right, extending the lockout.
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 429 }, { status: 429 })));

    const error = await login({ email: "ana@lafragua.mx", password: "x" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("throttled");
    expect((error as ApiError).message).not.toMatch(/incorrectos/);
  });

  it("reports a server fault as a server fault", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 500 }, { status: 500 })));

    const error = await login({ email: "ana@lafragua.mx", password: "x" }).catch((e: unknown) => e);

    expect((error as ApiError).code).toBe("internal_error");
    expect((error as ApiError).message).toMatch(/servidor/);
  });

  it("still gives one generic message for every rejected credential", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => HttpResponse.json({ status: 401 }, { status: 401 })));

    const error = await login({ email: "nobody@example.com", password: "x" }).catch(
      (e: unknown) => e,
    );

    expect((error as ApiError).code).toBe("not_authenticated");
    expect((error as ApiError).message).toBe("Correo o contraseña incorrectos.");
  });

  it("survives an unparseable error body", async () => {
    setCsrfCookie();
    server.use(http.post(API.login, () => new HttpResponse("<html>502</html>", { status: 502 })));

    await expect(login({ email: "ana@lafragua.mx", password: "x" })).rejects.toBeInstanceOf(
      ApiError,
    );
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
