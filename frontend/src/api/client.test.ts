/**
 * Client tests.
 *
 * The CSRF assertions are the point of using MSW here: they inspect the
 * outgoing request, which a stubbed `fetch` could not do convincingly. Django
 * rejects an unsafe request without the header, so "did we send it" is a
 * security behaviour, not a detail.
 */

import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

import { API, failJson, makeIngredient, okJson, server } from "@/test/server";

import { client, readCookie, resolve, resolvePage } from "./client";
import { ApiError, ErrorCode } from "./errors";

function setCookie(value: string): void {
  Object.defineProperty(document, "cookie", {
    writable: true,
    configurable: true,
    value,
  });
}

afterEach(() => {
  setCookie("");
});

describe("readCookie", () => {
  it("reads a value from a cookie string", () => {
    expect(readCookie("csrftoken", "csrftoken=abc123")).toBe("abc123");
  });

  it("picks the right cookie among several", () => {
    const jar = "sessionid=xyz; csrftoken=abc123; other=1";

    expect(readCookie("csrftoken", jar)).toBe("abc123");
    expect(readCookie("sessionid", jar)).toBe("xyz");
  });

  it("returns undefined when absent", () => {
    expect(readCookie("csrftoken", "sessionid=xyz")).toBeUndefined();
  });

  it("decodes a percent-encoded value", () => {
    expect(readCookie("k", "k=a%20b")).toBe("a b");
  });

  it("tolerates a value containing an equals sign", () => {
    expect(readCookie("k", "k=a=b")).toBe("a=b");
  });

  it("reads from document.cookie when no string is given", () => {
    setCookie("csrftoken=from-document");

    expect(readCookie("csrftoken")).toBe("from-document");
  });
});

describe("CSRF", () => {
  it("sends the token on a POST", async () => {
    setCookie("csrftoken=test-csrf-token");
    let header: string | null = null;

    server.use(
      http.post(API.ingredients, ({ request }) => {
        header = request.headers.get("X-CSRFToken");
        return okJson(makeIngredient());
      }),
    );

    await resolve(
      client.POST("/api/v1/ingredients/", {
        body: { name: "Queso", base_unit: "g" },
      }),
    );

    expect(header).toBe("test-csrf-token");
  });

  it("does not send the token on a GET", async () => {
    setCookie("csrftoken=test-csrf-token");
    let header: string | null = "unset";

    server.use(
      http.get(API.ingredients, ({ request }) => {
        header = request.headers.get("X-CSRFToken");
        return okJson([], { total: 0, pages: 1 });
      }),
    );

    await resolvePage(client.GET("/api/v1/ingredients/", {}));

    expect(header).toBeNull();
  });

  it("omits the header when no cookie is present", async () => {
    setCookie("");
    let header: string | null = "unset";

    server.use(
      http.post(API.ingredients, ({ request }) => {
        header = request.headers.get("X-CSRFToken");
        return okJson(makeIngredient());
      }),
    );

    await resolve(client.POST("/api/v1/ingredients/", { body: { name: "X", base_unit: "g" } }));

    expect(header).toBeNull();
  });
});

describe("resolve", () => {
  it("returns the unwrapped payload", async () => {
    server.use(http.get(API.ingredient, () => okJson(makeIngredient({ id: 7 }))));

    const result = await resolve<{ id: number }>(
      client.GET("/api/v1/ingredients/{id}/", { params: { path: { id: 7 } } }),
    );

    expect(result.id).toBe(7);
  });

  it("throws ApiError carrying the code and correlation id", async () => {
    server.use(
      http.get(API.ingredient, () => failJson(404, "not_found", "No existe.", {}, "trace-404")),
    );

    await expect(
      resolve(client.GET("/api/v1/ingredients/{id}/", { params: { path: { id: 99 } } })),
    ).rejects.toMatchObject({
      code: ErrorCode.notFound,
      status: 404,
      correlationId: "trace-404",
    });
  });

  it("reports a transport failure with status 0", async () => {
    server.use(http.get(API.ingredient, () => HttpResponse.error()));

    try {
      await resolve(client.GET("/api/v1/ingredients/{id}/", { params: { path: { id: 1 } } }));
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(0);
      expect((error as ApiError).message).toMatch(/No se pudo conectar/);
    }
  });
});

describe("resolvePage", () => {
  it("returns rows and page meta together", async () => {
    server.use(
      http.get(API.ingredients, () =>
        okJson([makeIngredient(), makeIngredient({ id: 2 })], {
          total: 2,
          page: 1,
          pages: 1,
          page_size: 50,
        }),
      ),
    );

    const { rows, meta } = await resolvePage<{ id: number }>(
      client.GET("/api/v1/ingredients/", {}),
    );

    expect(rows).toHaveLength(2);
    expect(meta.total).toBe(2);
    expect(meta.page_size).toBe(50);
    expect(meta.correlation_id).toBe("test-correlation");
  });

  it("throws on an error envelope rather than returning empty rows", async () => {
    server.use(http.get(API.ingredients, () => failJson(403, "permission_denied", "Sin acceso.")));

    await expect(resolvePage(client.GET("/api/v1/ingredients/", {}))).rejects.toMatchObject({
      code: ErrorCode.permissionDenied,
    });
  });

  it("keeps decimal quantities as strings", async () => {
    server.use(
      http.get(API.ingredients, () =>
        okJson([makeIngredient({ par_qty_base: "50000.000" })], { total: 1, pages: 1 }),
      ),
    );

    const { rows } = await resolvePage<{ par_qty_base: string }>(
      client.GET("/api/v1/ingredients/", {}),
    );

    expect(rows[0]?.par_qty_base).toBe("50000.000");
    expect(typeof rows[0]?.par_qty_base).toBe("string");
  });
});
